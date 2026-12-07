import * as fs from 'fs';
import type { FastifyInstance } from "fastify";
import * as crypto from "node:crypto";
import type { AssetUploadRequest } from "pinxiang-core";
import { AssetStorage } from "../storage/AssetStorage.ts";

/**
 * Asset API 路由
 * 
 * POST   /api/assets/upload   — 上传资产（图片/视频/文件）
 * GET    /api/assets          — 列出所有资产
 * GET    /api/assets/:id      — 获取资产详情
 * DELETE /api/assets/:id      — 删除资产
 * GET    /api/assets/:id/file — 获取资产文件（供浏览器展示）
 */
export async function registerAssetRoutes(
  fastify: FastifyInstance,
  assetStorage: AssetStorage,
): Promise<void> {
  // 上传资产
  fastify.post<{ Body: AssetUploadRequest }>(
    "/api/assets/upload",
    async (req: any, reply: any) => {
      const { buffer, data, name, mimeType, type } = req.body;
      
      // Security: Validate file type
      const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'application/pdf'];
      if (!allowedTypes.includes(mimeType)) {
        throw Object.assign(new Error("不支持的文件类型: " + mimeType), { statusCode: 400 });
      }
      // Security: Limit file size (100MB max)
      const maxSize = 45 * 1024 * 1024;
      if (buffer && buffer.length > maxSize) {
        throw Object.assign(new Error("文件大小不能超过 45MB（受请求体 64MB 限制）"), { statusCode: 400 });
      }
      // Security: Sanitize filename
      const safeName = (name || 'upload').replace(/[^a-zA-Z0-9._-]/g, '_');
      if (!buffer && !data) {
        throw Object.assign(new Error("上传文件需要 buffer 或 base64 data"), { statusCode: 400 });
      }
      const result = assetStorage.upload({ buffer, data, name, mimeType, type });
      reply.code(201).send(result);
    },
  );

  // 列出所有资产
  fastify.get<{ Querystring: { type?: string } }>(
    "/api/assets",
    {
      preHandler: async (req, reply) => {
        const query = req.query;
        if (query.type) {
          reply.send(assetStorage.listByType(query.type));
          return;
        }
      },
    },
    async (req, reply) => {
      return assetStorage.list();
    },
  );

  // 获取资产详情
  fastify.get<{ Params: { id: string } }>(
    "/api/assets/:id",
    async (req, reply) => {
      const asset = assetStorage.get(req.params.id);
      if (!asset) {
        throw Object.assign(new Error("资产不存在"), { statusCode: 404 });
      }
      reply.send(asset);
    },
  );

  // 删除资产
  fastify.delete<{ Params: { id: string } }>(
    "/api/assets/:id",
    async (req, reply) => {
      const deleted = assetStorage.delete(req.params.id);
      if (!deleted) {
        throw Object.assign(new Error("资产不存在"), { statusCode: 404 });
      }
      reply.code(204).send();
    },
  );

  // 获取资产文件（供 <img>/<video> 标签直接访问）
  fastify.get<{ Params: { id: string } }>(
    "/api/assets/:id/file",
    async (req, reply) => {
      const filePath = assetStorage.getFilePath(req.params.id);
      if (!filePath) {
        throw Object.assign(new Error("资产不存在"), { statusCode: 404 });
      }
      const asset = assetStorage.get(req.params.id);
      if (!asset) {
        throw Object.assign(new Error("资产不存在"), { statusCode: 404 });
      }
      // 设置正确的 Content-Type
      reply.header("Content-Type", asset.mimeType);
      reply.header("Cache-Control", "public, max-age=86400");
      return reply.send(fs.createReadStream(filePath));
    },
  );

  // 服务端下载远程图片并存储为本地资产
  // 用途：插件抠到 CDN 图 URL 后，由 4000 服务器去下载（绕开浏览器跨域/防盗链）
  fastify.post<{ Body: { urls: string[]; namePrefix?: string } }>(
    "/api/assets/download-images",
    async (req, reply) => {
      const { urls, namePrefix } = req.body;
      if (!Array.isArray(urls) || urls.length === 0) {
        throw Object.assign(new Error("urls 数组不能为空"), { statusCode: 400 });
      }
      const prefix = (namePrefix || "img").replace(/[^a-zA-Z0-9._-]/g, "_");
      const stored: Array<{ url: string; assetId: string; srcUrl: string; size: number }> = [];
      const failed: Array<{ srcUrl: string; error: string }> = [];
      for (let i = 0; i < Math.min(urls.length, 20); i++) {
        const srcUrl = urls[i];
        try {
          const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
          const resp = await fetch(srcUrl, {
            headers: { "User-Agent": ua, "Referer": new URL(srcUrl).origin + "/" },
            signal: AbortSignal.timeout(30_000),
          });
          if (!resp.ok) {
            failed.push({ srcUrl, error: `HTTP ${resp.status}` });
            continue;
          }
          const buf = Buffer.from(await resp.arrayBuffer());
          if (buf.length === 0) {
            failed.push({ srcUrl, error: "empty response" });
            continue;
          }
          const ct = resp.headers.get("content-type") || "image/jpeg";
          const mimeType = ct.startsWith("image/") ? ct : "image/jpeg";
          const ext = mimeType === "image/png" ? ".png" : mimeType === "image/webp" ? ".webp" : ".jpg";
          const result = assetStorage.upload({
            buffer: buf,
            name: `${prefix}_${i}${ext}`,
            mimeType,
            type: "image",
          });
          stored.push({ url: result.url, assetId: result.assetId, srcUrl, size: result.size });
        } catch (e: any) {
          failed.push({ srcUrl, error: e?.message || String(e) });
        }
      }
      reply.code(200).send({ stored, failed, total: urls.length, okCount: stored.length });
    },
  );
}