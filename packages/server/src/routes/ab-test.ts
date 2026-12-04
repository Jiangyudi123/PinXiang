import type { FastifyInstance } from "fastify";
import * as fs from "node:fs";
import * as path from "node:path";

/**
 * A/B 测试路由
 * 支持同一工作流的多个变体对比
 */
export async function registerABTestRoutes(
  fastify: FastifyInstance,
  store: any,
  execStore: any,
  wsEventBus: any,
): Promise<void> {
  const ABTESTS_DIR = process.env.ABTESTS_DIR ?? path.join(process.cwd(), "data", "ab-tests");
  if (!fs.existsSync(ABTESTS_DIR)) {
    fs.mkdirSync(ABTESTS_DIR, { recursive: true });
  }

  const abTests = new Map<string, {
    id: string;
    name: string;
    workflowId: string;
    variants: Array<{ id: string; name: string; overrides?: Record<string, unknown> }>;
    trafficSplit: number[];
    metrics: Record<string, { successes: number; failures: number; totalDuration: number }>;
    createdAt: number;
  }>();

  // 列出所有 A/B 测试
  fastify.get("/api/ab-tests", async () => {
    return { tests: Array.from(abTests.values()) };
  });

  // 创建 A/B 测试
  fastify.post<{ Body: { name: string; workflowId: string; variants: Array<{ id: string; name: string; overrides?: Record<string, unknown> }> } }>(
    "/api/ab-tests",
    async (req, reply) => {
      const { name, workflowId, variants } = req.body;
      if (!name || !workflowId || !variants?.length) {
        return reply.code(400).send({ error: "name, workflowId, and variants are required" });
      }

      const testId = crypto.randomUUID();
      const test = {
        id: testId,
        name,
        workflowId,
        variants,
        trafficSplit: variants.map(() => 100 / variants.length),
        metrics: Object.fromEntries(variants.map(v => [v.id, { successes: 0, failures: 0, totalDuration: 0 }])),
        createdAt: Date.now(),
      };
      abTests.set(testId, test);

      reply.code(201).send(test);
    },
  );

  // 运行测试变体
  fastify.post<{ Params: { id: string; variantId: string } }>(
    "/api/ab-tests/:id/variants/:variantId/run",
    async (req, reply) => {
      const test = abTests.get(req.params.id);
      if (!test) {
        return reply.code(404).send({ error: "A/B test not found" });
      }

      const variant = test.variants.find(v => v.id === req.params.variantId);
      if (!variant) {
        return reply.code(404).send({ error: "Variant not found" });
      }

      const workflow = store.load(test.workflowId);
      if (!workflow) {
        return reply.code(404).send({ error: "Workflow not found" });
      }

      // 执行变体，应用参数覆盖
      const overrides = variant.overrides ? { [workflow.nodes[0]?.nodeId || "start"]: variant.overrides } : undefined;
      const execRecord = execStore.create(workflow.id, crypto.randomUUID());
      
      return reply.send({
        executionId: execRecord.executionId,
        variantId: variant.id,
        workflowId: workflow.id,
      });
    },
  );

  // 查看测试效果
  fastify.get<{ Params: { id: string } }>(
    "/api/ab-tests/:id/results",
    async (req, reply) => {
      const test = abTests.get(req.params.id);
      if (!test) {
        return reply.code(404).send({ error: "A/B test not found" });
      }

      const results = test.variants.map(v => {
        const m = test.metrics[v.id] || { successes: 0, failures: 0, totalDuration: 0 };
        const total = m.successes + m.failures;
        return {
          variantId: v.id,
          variantName: v.name,
          totalRuns: total,
          successRate: total > 0 ? (m.successes / total * 100).toFixed(2) : "0",
          avgDuration: total > 0 ? Math.round(m.totalDuration / total) : 0,
        };
      });

      return { test: test.name, results };
    },
  );
}
