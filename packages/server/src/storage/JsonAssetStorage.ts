import * as fs from "node:fs";
import * as path from "node:path";
import type { Asset, AssetUploadRequest, AssetUploadResponse, IAssetStorage } from "pinxiang-core";

/**
 * JsonAssetStorage — 纯 JSON 文件实现的资产存储
 * 
 * 不依赖任何外部服务，适合开发环境和测试。
 * 所有资产元数据和文件内容存储在 JSON 文件中。
 */
export class JsonAssetStorage implements IAssetStorage {
  private manifestPath: string;
  private dataDir: string;

  constructor(dataDir = "./data/assets-json") {
    this.dataDir = dataDir;
    this.manifestPath = path.join(dataDir, "manifest.json");
    this._ensureDir();
    this._loadManifest();
  }

  private _ensureDir(): void {
    if (!fs.existsSync(this.dataDir)) fs.mkdirSync(this.dataDir, { recursive: true });
  }

  private _assets: Map<string, Asset> = new Map();

  private _loadManifest(): void {
    if (!fs.existsSync(this.manifestPath)) return;
    try {
      const data = JSON.parse(fs.readFileSync(this.manifestPath, "utf-8")) as { assets: Asset[] };
      for (const asset of data.assets) this._assets.set(asset.id, asset);
    } catch { /* ignore */ }
  }

  private _saveManifest(): void {
    fs.writeFileSync(this.manifestPath, JSON.stringify({ assets: Array.from(this._assets.values()) }, null, 2));
  }

  upload(req: AssetUploadRequest): AssetUploadResponse {
    const assetId = crypto.randomUUID();
    const now = Date.now();
    const mimeType = req.mimeType ?? "application/octet-stream";
    const type = req.type ?? this._inferType(mimeType);
    const ext = path.extname(req.name ?? "file") || "." + type;
    const safeName = (req.name ?? "upload").replace(/[^a-zA-Z0-9._-]/g, "_") + ext;

    const fileDir = path.join(this.dataDir, type + "s");
    if (!fs.existsSync(fileDir)) fs.mkdirSync(fileDir, { recursive: true });
    const filePath = path.join(fileDir, `${assetId}${ext}`);

    if (req.buffer) {
      fs.writeFileSync(filePath, req.buffer);
    } else if (req.data) {
      const base64Data = req.data.replace(/^data:[^;]+;base64,/, "");
      fs.writeFileSync(filePath, Buffer.from(base64Data, "base64"));
    } else {
      throw new Error("JsonAssetStorage: requires buffer or data");
    }

    const size = fs.statSync(filePath).size;
    const url = `/api/assets/${assetId}`;

    const asset: Asset = { id: assetId, name: safeName, mimeType, size, url, type, createdAt: now, metadata: (req as any).metadata };
    this._assets.set(assetId, asset);
    this._saveManifest();

    return { assetId, url, type, name: safeName, size, mimeType, createdAt: now };
  }

  get(assetId: string): Asset | null { return this._assets.get(assetId) ?? null; }
  list(): Asset[] { return Array.from(this._assets.values()).sort((a, b) => b.createdAt - a.createdAt); }
  listByType(type: string): Asset[] { return this.list().filter((a) => a.type === type); }
  delete(assetId: string): boolean {
    const asset = this._assets.get(assetId);
    if (!asset) return false;
    try {
      const ext = path.extname(asset.name);
      const filePath = path.join(this.dataDir, asset.type + "s", `${assetId}${ext}`);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch { /* ignore */ }
    this._assets.delete(assetId);
    this._saveManifest();
    return true;
  }
  getFilePath(assetId: string): string | null {
    const asset = this._assets.get(assetId);
    if (!asset) return null;
    const ext = path.extname(asset.name);
    return path.join(this.dataDir, asset.type + "s", `${assetId}${ext}`);
  }

  private _inferType(mimeType: string): "image" | "video" | "audio" | "file" {
    if (mimeType.startsWith("image/")) return "image";
    if (mimeType.startsWith("video/")) return "video";
    if (mimeType.startsWith("audio/")) return "audio";
    return "file";
  }
}

