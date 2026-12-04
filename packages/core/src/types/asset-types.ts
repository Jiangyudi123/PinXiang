/**
 * 上传资产 — 文件/图片/视频等资源
 */
export interface Asset {
  /** 资产唯一 ID */
  id: string;
  /** 原始文件名 */
  name: string;
  /** MIME 类型 */
  mimeType: string;
  /** 文件大小（字节） */
  size: number;
  /** 存储路径或 URL */
  url: string;
  /** 类型分类 */
  type: "image" | "video" | "audio" | "file";
  /** 创建时间戳 */
  createdAt: number;
  /** 额外元数据 */
  metadata?: Record<string, unknown>;
}

/**
 * 资产上传请求体
 */
export interface AssetUploadRequest {
  /** 文件 Base64 数据（前端上传用） */
  data?: string;
  /** 文件名 */
  name?: string;
  /** MIME 类型 */
  mimeType?: string;
  /** 资产类型（image/video/audio/file） */
  type?: "image" | "video" | "audio" | "file";
  /** 原始二进制 Buffer（服务器内部使用） */
  buffer?: Buffer;
  /** 额外元数据 */
  metadata?: Record<string, unknown>;
}

/**
 * 资产上传响应
 */
export interface AssetUploadResponse {
  assetId: string;
  url: string;
  type: string;
  name: string;
  size: number;
  mimeType: string;
  createdAt: number;
}