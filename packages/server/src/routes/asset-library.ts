import type { FastifyInstance } from "fastify";
import * as fs from "node:fs";
import * as path from "node:path";

/**
 * 资产库路由
 * 管理角色图、场景图、风格图等素材
 */
export async function registerAssetLibraryRoutes(
  fastify: FastifyInstance,
): Promise<void> {
  const ASSETS_DIR = process.env.ASSETS_DIR ?? path.join(process.cwd(), "data", "assets");
  const LIBRARY_DIR = path.join(ASSETS_DIR, "library");

  if (!fs.existsSync(LIBRARY_DIR)) {
    fs.mkdirSync(LIBRARY_DIR, { recursive: true });
  }

  const categories = ["character", "scene", "style", "sfx", "template"];
  const library: Record<string, Array<{ id: string; name: string; path: string; tags: string[]; createdAt: number }>> = {};

  // 初始化分类目录
  for (const cat of categories) {
    const catDir = path.join(LIBRARY_DIR, cat);
    if (!fs.existsSync(catDir)) {
      fs.mkdirSync(catDir, { recursive: true });
    }
    library[cat] = [];
  }

  // 列出所有素材
  fastify.get("/api/library", async (request, reply) => {
    const query = request.query as { category?: string; tag?: string };
    let result: Array<{ category: string; items: Array<{ id: string; name: string; path: string; tags: string[]; createdAt: number }> }> = [];

    const targetCat = query.category || Object.keys(library)[0];
    const catDir = path.join(LIBRARY_DIR, targetCat);

    if (fs.existsSync(catDir)) {
      const files = fs.readdirSync(catDir).filter(f => !f.startsWith("."));
      const items = files.map(name => ({
        id: name.replace(/\.[^/.]+$/, ""),
        name,
        path: path.join(catDir, name),
        tags: [],
        createdAt: fs.statSync(path.join(catDir, name)).mtimeMs,
      }));
      result = [{ category: targetCat, items }];
    }

    return { categories, result };
  });

  // 上传素材
  fastify.post<{ Body: { category: string; name: string; data: string; tags?: string[] } }>(
    "/api/library",
    async (req, reply) => {
      const { category, name, data, tags = [] } = req.body;
      if (!category || !name || !data) {
        return reply.code(400).send({ error: "category, name, and data are required" });
      }

      const catDir = path.join(LIBRARY_DIR, category);
      if (!fs.existsSync(catDir)) {
        fs.mkdirSync(catDir, { recursive: true });
      }

      // 解码 base64 数据
      const ext = path.extname(name) || ".bin";
      const fileName = `${crypto.randomUUID()}${ext}`;
      const filePath = path.join(catDir, fileName);
      fs.writeFileSync(filePath, Buffer.from(data, "base64"));

      library[category]?.push({
        id: fileName.replace(/\.[^/.]+$/, ""),
        name: fileName,
        path: filePath,
        tags,
        createdAt: Date.now(),
      });

      return reply.code(201).send({ id: fileName, path: filePath });
    },
  );

  // 删除素材
  fastify.delete<{ Params: { category: string; id: string } }>(
    "/api/library/:category/:id",
    async (req, reply) => {
      const catDir = path.join(LIBRARY_DIR, req.params.category);
      const filePath = path.join(catDir, `${req.params.id}.jpg`);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      return { success: true };
    },
  );
}
