import { DatabaseSync } from "node:sqlite";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Asset, AssetUploadRequest, AssetUploadResponse, IAssetStorage } from "pinxiang-core";

/**
 * SqliteAssetStorage — SQLite 持久化资产存储
 *
 * 表结构：
 *   assets (
 *     id TEXT PRIMARY KEY,
 *     name TEXT NOT NULL,
 *     mime_type TEXT NOT NULL,
 *     size INTEGER NOT NULL,
 *     url TEXT NOT NULL,
 *     type TEXT NOT NULL,
 *     file_path TEXT NOT NULL,
 *     metadata TEXT,
 *     created_at INTEGER NOT NULL
 *   );
 */
export class SqliteAssetStorage implements IAssetStorage {
  private db: DatabaseSync;
  private storageDir: string;
  private fileAssets: Map<string, Asset> = new Map();

  constructor(db: DatabaseSync, storageDir: string = "./data/assets-sqlite") {
    this.db = db;
    this.storageDir = storageDir;
    this._ensureDir();
    this._initTable();
    this._loadFromFilesystem();
  }

  // ========== IAssetStorage 实现 ==========

  upload(req: AssetUploadRequest): AssetUploadResponse {
    const assetId = crypto.randomUUID();
    const now = Date.now();
    const mimeType = req.mimeType ?? this._detectMime(req.name ?? "file", req.type ?? "file");
    const type = req.type ?? this._inferType(mimeType);
    const ext = this._extFromMime(mimeType);
    const baseName = (req.name ?? "upload").replace(/[^a-zA-Z0-9._-]/g, "_");
    const safeName = baseName.replace(new RegExp(path.extname(baseName) + "$"), "") + ext;

    const fileDir = path.join(this.storageDir, type + "s");
    if (!fs.existsSync(fileDir)) fs.mkdirSync(fileDir, { recursive: true });
    const filePath = path.join(fileDir, `${assetId}${ext}`);

    if (req.buffer) {
      fs.writeFileSync(filePath, req.buffer);
    } else if (req.data) {
      const b64 = req.data.replace(/^data:[^;]+;base64,/, "");
      fs.writeFileSync(filePath, Buffer.from(b64, "base64"));
    } else {
      throw new Error("AssetUploadRequest requires either buffer or data");
    }

    const size = fs.statSync(filePath).size;
    // bug1 修复：url 指向 /file 端点（返回真实文件内容），而非元数据端点
    const url = `/api/assets/${assetId}/file`;
    const asset: Asset = {
      id: assetId, name: safeName, mimeType, size, url, type,
      createdAt: now, metadata: (req as any).metadata,
    };

    // 存入内存缓存
    this.fileAssets.set(assetId, asset);

    // 同步到 SQLite
    try {
      this.db
        .prepare(
          "INSERT OR REPLACE INTO assets (id, name, mime_type, size, url, type, file_path, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          assetId, safeName, mimeType, size, url, type,
          path.relative(this.storageDir, filePath).split(path.sep).join("/"),
          (req as any).metadata ? JSON.stringify((req as any).metadata) : null,
          now,
        );
    } catch {
      // SQLite not available, stay in-memory only
    }

    return { assetId, url, type, name: safeName, size, mimeType, createdAt: now };
  }

  get(assetId: string): Asset | null {
    // 先查内存缓存
    const cached = this.fileAssets.get(assetId);
    if (cached) return cached;
    // 再查 SQLite
    try {
      const row = this.db.prepare("SELECT * FROM assets WHERE id = ?").get(assetId) as Record<string, unknown> | undefined;
      if (!row) return null;
      const asset: Asset = {
        id: String(row.id),
        name: String(row.name),
        mimeType: String(row.mime_type),
        size: Number(row.size),
        url: String(row.url),
        type: String(row.type) as Asset["type"],
        createdAt: Number(row.created_at),
        metadata: row.metadata ? JSON.parse(String(row.metadata)) : undefined,
      };
      this.fileAssets.set(assetId, asset);
      return asset;
    } catch {
      return null;
    }
  }

  list(): Asset[] {
    const results = [...this.fileAssets.values()];
    try {
      const rows = (this.db.prepare("SELECT * FROM assets ORDER BY created_at DESC").all() as Record<string, unknown>[]);
      for (const row of rows) {
        const id = String(row.id);
        if (!this.fileAssets.has(id)) {
          const asset: Asset = {
            id,
            name: String(row.name),
            mimeType: String(row.mime_type),
            size: Number(row.size),
            url: String(row.url),
            type: String(row.type) as Asset["type"],
            createdAt: Number(row.created_at),
            metadata: row.metadata ? JSON.parse(String(row.metadata)) : undefined,
          };
          this.fileAssets.set(id, asset);
          results.push(asset);
        }
      }
    } catch {
      // SQLite not available
    }
    return results.sort((a, b) => b.createdAt - a.createdAt);
  }

  listByType(type: string): Asset[] {
    const all = this.list();
    return all.filter((a) => a.type === type);
  }

  delete(assetId: string): boolean {
    const asset = this.fileAssets.get(assetId);
    if (!asset) return false;

    // 删除文件
    try {
      const filePath = path.join(this.storageDir, asset.type + "s", `${assetId}${path.extname(asset.name)}`);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch { /* ignore */ }

    this.fileAssets.delete(assetId);

    // 从 SQLite 删除
    try {
      this.db.prepare("DELETE FROM assets WHERE id = ?").run(assetId);
    } catch { /* ignore */ }

    return true;
  }

  /**
   * 查素材文件的真实位置。
   *
   * 设计：数据库里存的是【相对 storageDir 的路径】，例如 images/abc.jpg。
   * 这样整个程序目录被搬到别的盘、别的文件夹，素材依然能找到。
   * 同时兼容老数据（库里存的是绝对路径）。
   */
  getFilePath(assetId: string): string | null {
    const asset = this.fileAssets.get(assetId) ?? this.get(assetId);
    if (!asset) return null;
    return this._resolvePath(assetId, asset.type, asset.name);
  }

  // ========== 私有方法 ==========

  /** 把库里存的路径（相对或绝对）解析成本机可读的绝对路径 */
  private _resolvePath(assetId: string, type: string, name: string): string {
    const ext = path.extname(name) || ".jpg";
    const fallback = path.join(this.storageDir, type + "s", `${assetId}${ext}`);

    let stored: string | null = null;
    try {
      const row = this.db
        .prepare("SELECT file_path FROM assets WHERE id = ?")
        .get(assetId) as Record<string, unknown> | undefined;
      if (row && row.file_path != null) stored = String(row.file_path);
    } catch {
      /* 查不到就用拼路径兜底 */
    }

    if (!stored) return fallback;

    // 情况一：相对路径（新格式）
    if (!path.isAbsolute(stored)) {
      const p = path.join(this.storageDir, stored);
      if (fs.existsSync(p)) return p;
      // 兜底：历史上素材存在 STORAGE_DIR 下，迁移没跑成时仍要能读到
      const legacyDir = process.env.STORAGE_DIR;
      if (legacyDir) {
        const legacyPath = path.join(legacyDir, stored);
        if (fs.existsSync(legacyPath)) return legacyPath;
      }
      return fallback;
    }

    // 情况二：绝对路径且文件还在（老格式，仍然可用）
    if (fs.existsSync(stored)) return stored;

    // 情况三：老格式但整个目录被搬走了 —— 只认文件名，在标准目录里碰一下
    const sameName = path.join(path.dirname(fallback), path.basename(stored));
    if (fs.existsSync(sameName)) return sameName;

    return fallback;
  }

  private _ensureDir(): void {
    if (!fs.existsSync(this.storageDir)) fs.mkdirSync(this.storageDir, { recursive: true });
  }

  private _initTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS assets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size INTEGER NOT NULL,
        url TEXT NOT NULL,
        type TEXT NOT NULL,
        file_path TEXT NOT NULL,
        metadata TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_assets_type ON assets(type);
      CREATE INDEX IF NOT EXISTS idx_assets_created ON assets(created_at DESC);
    `);
  }

  /** 从文件系统加载已存在的资产到内存和 SQLite */
  private _loadFromFilesystem(): void {
    const types: Asset["type"][] = ["image", "video", "audio", "file"];
    for (const type of types) {
      const dir = path.join(this.storageDir, type + "s");
      if (!fs.existsSync(dir)) continue;
      const files = fs.readdirSync(dir);
      for (const file of files) {
        const ext = path.extname(file);
        const assetId = path.basename(file, ext);
        const filePath = path.join(dir, file);
        try {
          const stat = fs.statSync(filePath);
          const mimeType = this._detectMime(file, type);
          const asset: Asset = {
            id: assetId,
            name: file,
            mimeType,
            size: stat.size,
            // bug1 修复：url 指向 /file 端点（返回真实文件内容），而非元数据端点
            url: `/api/assets/${assetId}/file`,
            type,
            createdAt: Math.floor(stat.mtimeMs),
          };
          this.fileAssets.set(assetId, asset);
          // 同步到 SQLite（避免重复插入）
          try {
            this.db
              .prepare(
                "INSERT OR IGNORE INTO assets (id, name, mime_type, size, url, type, file_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
              )
              .run(assetId, file, mimeType, stat.size, asset.url, type, path.relative(this.storageDir, filePath), asset.createdAt);
          } catch { /* ignore */ }
        } catch { /* ignore */ }
      }
    }
  }

  private _detectMime(filename: string, defaultType: string): string {
    const ext = path.extname(filename).toLowerCase();
    const map: Record<string, string> = {
      ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
      ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml",
      ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm",
      ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg",
    };
    return map[ext] ?? `application/${defaultType}`;
  }

  private _inferType(mime: string): "image" | "video" | "audio" | "file" {
    if (mime.startsWith("image/")) return "image";
    if (mime.startsWith("video/")) return "video";
    if (mime.startsWith("audio/")) return "audio";
    return "file";
  }

  private _extFromMime(mime: string): string {
    const map: Record<string, string> = {
      "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif",
      "image/webp": ".webp", "video/mp4": ".mp4", "video/webm": ".webm",
      "audio/mpeg": ".mp3", "audio/wav": ".wav",
    };
    return map[mime] ?? ".bin";
  }
}
