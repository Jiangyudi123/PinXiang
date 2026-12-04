import type { Asset, AssetUploadRequest, AssetUploadResponse } from "./asset-types.ts";

/**
 * IAssetStorage — 资产存储抽象接口
 * 
 * 职责：
 * - 上传文件/图片/视频资产
 * - 查询资产元数据
 * - 列出资产列表
 * - 删除资产
 * 
 * 实现方：
 * - JsonAssetStorage: JSON 文件持久化（开发/测试）
 * - SqlAssetStorage:  SQLite 持久化（生产，未来）
 * - S3AssetStorage:   对象存储（生产，未来）
 */
export interface IAssetStorage {
  /** 上传资产 */
  upload(req: AssetUploadRequest): AssetUploadResponse;
  /** 获取资产 */
  get(assetId: string): Asset | null;
  /** 列出所有资产 */
  list(): Asset[];
  /** 按类型过滤 */
  listByType(type: string): Asset[];
  /** 删除资产 */
  delete(assetId: string): boolean;
  /** 获取资产文件路径 */
  getFilePath(assetId: string): string | null;
}

