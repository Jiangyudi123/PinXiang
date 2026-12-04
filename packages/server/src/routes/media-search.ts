import type { FastifyInstance } from "fastify";
import * as fs from "node:fs";
import * as path from "node:path";

/**
 * 媒体搜索路由
 * 按内容描述语义搜索已有输出
 */
export async function registerMediaSearchRoutes(
  fastify: FastifyInstance,
  execStore: any,
  assetStorage: any,
): Promise<void> {
  // 语义搜索（简化版：按标签/关键词匹配）
  fastify.post<{ Body: { query: string; type?: string; limit?: number } }>(
    "/api/media/search",
    async (req, reply) => {
      const { query, type = "all", limit = 20 } = req.body;
      if (!query) {
        return reply.code(400).send({ error: "query is required" });
      }

      const results: Array<{
        id: string;
        type: string;
        title: string;
        url: string;
        tags: string[];
        createdAt: number;
      }> = [];

      // 搜索执行记录
      const executions = execStore.list ? execStore.list() : [];
      for (const exec of executions) {
        if (type !== "all" && exec.type !== type) continue;
        
        // 简单关键词匹配
        const execStr = JSON.stringify(exec).toLowerCase();
        if (execStr.includes(query.toLowerCase())) {
          results.push({
            id: exec.executionId,
            type: "execution",
            title: `执行记录 ${new Date(exec.startedAt).toLocaleString()}`,
            url: "",
            tags: [query],
            createdAt: exec.startedAt,
          });
        }
      }

      // 搜索资产目录
      const assetsDir = process.env.ASSETS_DIR ?? path.join(process.cwd(), "data", "assets");
      if (fs.existsSync(assetsDir)) {
        const searchInDir = (dirPath: string, dirType: string) => {
          if (!fs.existsSync(dirPath)) return;
          const entries = fs.readdirSync(dirPath);
          for (const entry of entries) {
            const ext = path.extname(entry).toLowerCase();
            if (dirType === "video" && ![".mp4", ".webm", ".mov"].includes(ext)) continue;
            if (dirType === "image" && ![".jpg", ".jpeg", ".png", ".webp"].includes(ext)) continue;
            
            const fullPath = path.join(dirPath, entry);
            const stats = fs.statSync(fullPath);
            
            // 简单文件名匹配
            if (entry.toLowerCase().includes(query.toLowerCase())) {
              results.push({
                id: entry,
                type: dirType,
                title: entry,
                url: fullPath,
                tags: [entry],
                createdAt: stats.mtimeMs,
              });
            }
          }
        };

        searchInDir(path.join(assetsDir, "videos"), "video");
        searchInDir(path.join(assetsDir, "images"), "image");
      }

      results.sort((a, b) => b.createdAt - a.createdAt);
      return { results: results.slice(0, limit), total: results.length };
    },
  );
}
