import * as fs from "node:fs";
import * as path from "node:path";
import type { Asset, AssetUploadRequest, AssetUploadResponse, IAssetStorage } from "pinxiang-core";

export class AssetStorage implements IAssetStorage {
  private assetsDir: string;
  private assets: Map<string, Asset> = new Map();

  constructor(assetsDir = "./data/assets") {
    this.assetsDir = assetsDir;
    this._ensureDir();
    this._loadFromDisk();
  }

  private _ensureDir(): void {
    if (!fs.existsSync(this.assetsDir)) fs.mkdirSync(this.assetsDir, { recursive: true });
  }

  private _loadFromDisk(): void {
    try {
      const p = path.join(this.assetsDir, "manifest.json");
      if (!fs.existsSync(p)) return;
      const data = JSON.parse(fs.readFileSync(p, "utf-8")) as { assets: Asset[] };
      for (const a of data.assets) this.assets.set(a.id, a);
    } catch { /* ignore */ }
  }

  private _persistManifest(): void {
    try {
      const p = path.join(this.assetsDir, "manifest.json");
      fs.writeFileSync(p, JSON.stringify({ assets: Array.from(this.assets.values()) }, null, 2));
    } catch { /* ignore */ }
  }

  upload(req: AssetUploadRequest): AssetUploadResponse {
    const assetId = crypto.randomUUID();
    const now = Date.now();
    const mimeType = req.mimeType ?? this._detectMime(req.name ?? "file", req.type ?? "file");
    const type = req.type ?? this._inferType(mimeType);
    const nameExt = path.extname(req.name ?? "file");
    const ext = nameExt || this._extFromMime(mimeType);
    // Strip existing extension from base name before re-appending to avoid double-extension
    const baseName = (req.name ?? "upload").replace(/[^a-zA-Z0-9._-]/g, "_");
    const safeName = baseName.replace(new RegExp(path.extname(baseName) + "$"), "") + ext;

    const fileDir = path.join(this.assetsDir, type + "s");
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
    // URL 指向 /file 端点（返回真实文件内容），而非元数据端点
    const url = `/api/assets/${assetId}/file`;
    const asset: Asset = { id: assetId, name: safeName, mimeType, size, url, type, createdAt: now, metadata: (req as any).metadata };
    this.assets.set(assetId, asset);
    this._persistManifest();
    return { assetId, url, type, name: safeName, size, mimeType, createdAt: now };
  }

  get(assetId: string): Asset | null { return this.assets.get(assetId) ?? null; }
  list(): Asset[] { return Array.from(this.assets.values()).sort((a, b) => b.createdAt - a.createdAt); }
  listByType(type: string): Asset[] { return this.list().filter((a) => a.type === type); }
  delete(assetId: string): boolean {
    const a = this.assets.get(assetId);
    if (!a) return false;
    try {
      const fp = path.join(this.assetsDir, a.type + "s", `${assetId}${path.extname(a.name)}`);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    } catch { /* ignore */ }
    this.assets.delete(assetId);
    this._persistManifest();
    return true;
  }
  getFilePath(assetId: string): string | null {
    const a = this.assets.get(assetId);
    if (!a) return null;
    return path.join(this.assetsDir, a.type + "s", `${assetId}${path.extname(a.name)}`);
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

