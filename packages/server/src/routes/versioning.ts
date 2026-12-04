import type { FastifyInstance } from "fastify";
import * as fs from "node:fs";
import * as path from "node:path";

/**
 * 版本管理路由
 * 支持工作流版本快照、回滚、对比
 * 对标：Git versioning
 */
export async function registerVersioningRoutes(
  fastify: FastifyInstance,
  store: any,
): Promise<void> {
  const VERSIONS_DIR = process.env.VERSIONS_DIR ?? path.join(process.cwd(), "data", "versions");

  // 确保版本目录存在
  if (!fs.existsSync(VERSIONS_DIR)) {
    fs.mkdirSync(VERSIONS_DIR, { recursive: true });
  }

  // 获取工作流版本历史
  fastify.get<{ Params: { id: string } }>(
    "/api/workflows/:id/versions",
    async (req, reply) => {
      const versionsDir = path.join(VERSIONS_DIR, req.params.id);
      if (!fs.existsSync(versionsDir)) {
        return { versions: [] };
      }

      const files = fs.readdirSync(versionsDir).sort().reverse();
      const versions = files.map(file => {
        const stats = fs.statSync(path.join(versionsDir, file));
        return {
          version: parseInt(file.replace(".json", ""), 10),
          timestamp: stats.mtimeMs,
          size: stats.size,
        };
      });

      return { versions, total: versions.length };
    },
  );

  // 创建版本快照
  fastify.post<{ Params: { id: string }; Body: { message?: string } }>(
    "/api/workflows/:id/versions",
    async (req, reply) => {
      const workflow = store.load(req.params.id);
      if (!workflow) {
        return reply.code(404).send({ error: "Workflow not found" });
      }

      const versionsDir = path.join(VERSIONS_DIR, req.params.id);
      if (!fs.existsSync(versionsDir)) {
        fs.mkdirSync(versionsDir, { recursive: true });
      }

      const existingVersions = fs.readdirSync(versionsDir)
        .map((f) => parseInt(f.replace(".json", ""), 10))
        .filter((n) => !isNaN(n));
      const nextVersion = existingVersions.length > 0 ? Math.max(...existingVersions) + 1 : 1;

      const versionPath = path.join(versionsDir, `${nextVersion}.json`);
      const versionData = {
        version: nextVersion,
        createdAt: Date.now(),
        message: req.body?.message,
        workflow: workflow,
      };

      fs.writeFileSync(versionPath, JSON.stringify(versionData, null, 2), "utf8");

      // 更新工作流 updatedAt
      store.update(req.params.id, { updatedAt: Date.now() });

      return reply.code(201).send({ version: nextVersion, path: versionPath });
    },
  );

  // 回滚到指定版本
  fastify.post<{ Params: { id: string; version: string } }>(
    "/api/workflows/:id/versions/:version/rollback",
    async (req, reply) => {
      const versionsDir = path.join(VERSIONS_DIR, req.params.id);
      const versionPath = path.join(versionsDir, `${req.params.version}.json`);

      if (!fs.existsSync(versionPath)) {
        return reply.code(404).send({ error: "Version not found" });
      }

      const versionData = JSON.parse(fs.readFileSync(versionPath, "utf8"));
      store.update(req.params.id, versionData.workflow);

      return { success: true, rolledBackTo: Number(req.params.version) };
    },
  );

  // 对比两个版本（查询参数方式）
  fastify.get<{ Params: { id: string } }>(
    "/api/workflows/:id/versions/compare",
    async (req, reply) => {
      const query = req.query as Record<string, string>;
      const v1 = Number(query.v1);
      const v2 = Number(query.v2);
      const versionsDir = path.join(VERSIONS_DIR, req.params.id);

      const v1Path = path.join(versionsDir, `${v1}.json`);
      const v2Path = path.join(versionsDir, `${v2}.json`);

      if (!fs.existsSync(v1Path) || !fs.existsSync(v2Path)) {
        return reply.code(404).send({ error: "Version not found" });
      }

      const v1Data = JSON.parse(fs.readFileSync(v1Path, "utf8"));
      const v2Data = JSON.parse(fs.readFileSync(v2Path, "utf8"));

      const diff = {
        nodes: { added: [] as Array<{ nodeId: string; label?: string }>, removed: [] as Array<{ nodeId: string; label?: string }>, modified: [] as Array<{ nodeId: string; old: unknown; new: unknown }> },
        connections: { added: [] as Array<{ id: string }>, removed: [] as Array<{ id: string }> },
      };

      const v1Nodes: any[] = (v1Data.workflow?.nodes ?? []);
      const v2Nodes: any[] = (v2Data.workflow?.nodes ?? []);
      const v1NodeMap = new Map(v1Nodes.map((n: any) => [n.nodeId, n]));
      const v2NodeMap = new Map(v2Nodes.map((n: any) => [n.nodeId, n]));

      for (const [id, n2] of v2NodeMap) {
        const n1 = v1NodeMap.get(id);
        if (!n1) diff.nodes.added.push({ nodeId: id, label: n2.nodeType });
        else if (JSON.stringify(n1) !== JSON.stringify(n2)) diff.nodes.modified.push({ nodeId: id, old: n1, new: n2 });
      }
      for (const [id, n1] of v1NodeMap) {
        if (!v2NodeMap.has(id)) diff.nodes.removed.push({ nodeId: id, label: n1.nodeType });
      }

      return { version1: v1, version2: v2, diff };
    },
  );
}
