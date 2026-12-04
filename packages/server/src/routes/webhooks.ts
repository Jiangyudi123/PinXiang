import type { FastifyInstance } from "fastify";
import { NodeRegistry, WorkflowEngine, ExecutionStatus } from "pinxiang-core";
import { registerAllNodeTypes, ensureProvidersRegistered } from "./node-registration.ts";

/**
 * Webhook 触发器路由
 * POST /api/webhooks/:hookId
 * 外部系统可通过此端点触发工作流执行
 */
export async function registerWebhookRoutes(
  fastify: FastifyInstance,
  store: any,
  execStore: any,
  wsEventBus: any,
  atm?: any,
): Promise<void> {
  // 存储 webhook 配置（内存中，可持久化到数据库）
  const webhooks = new Map<string, {
    id: string;
    name: string;
    workflowId: string;
    secret?: string;
    createdAt: number;
  }>();

  // 列出所有 webhook
  fastify.get("/api/webhooks", async (request, reply) => {
    const list = Array.from(webhooks.values());
    return { webhooks: list };
  });

  // 创建 webhook
  fastify.post<{ Body: { name: string; workflowId: string; secret?: string } }>(
    "/api/webhooks",
    async (req, reply) => {
      const { name, workflowId, secret } = req.body;
      if (!name || !workflowId) {
        return reply.code(400).send({ error: "name and workflowId are required" });
      }

      // 验证工作流存在
      const workflow = store.load(workflowId);
      if (!workflow) {
        return reply.code(404).send({ error: "Workflow not found" });
      }

      const hookId = crypto.randomUUID();
      webhooks.set(hookId, {
        id: hookId,
        name,
        workflowId,
        secret,
        createdAt: Date.now(),
      });

      reply.code(201).send({
        id: hookId,
        name,
        workflowId,
        webhookUrl: `/api/webhooks/${hookId}`,
        secret: secret ? "(configured)" : undefined,
        createdAt: Date.now(),
      });
    },
  );

  // 删除 webhook
  fastify.delete<{ Params: { id: string } }>(
    "/api/webhooks/:id",
    async (req, reply) => {
      const deleted = webhooks.delete(req.params.id);
      if (!deleted) {
        return reply.code(404).send({ error: "Webhook not found" });
      }
      return { success: true };
    },
  );

  // ===== Webhook 执行端点 =====
  fastify.post<{ Params: { id: string }; Body: unknown }>(
    "/api/webhooks/:id",
    async (req, reply) => {
      const hook = webhooks.get(req.params.id);
      if (!hook) {
        return reply.code(404).send({ error: "Webhook not found" });
      }

      // 验证 secret（如果配置了）
      if (hook.secret) {
        const authHeader = req.headers.authorization;
        if (!authHeader || authHeader !== `Bearer ${hook.secret}`) {
          return reply.code(401).send({ error: "Unauthorized" });
        }
      }

      const workflow = store.load(hook.workflowId);
      if (!workflow) {
        return reply.code(404).send({ error: "Workflow not found" });
      }

      // 执行工作流
      registerAllNodeTypes();
      ensureProvidersRegistered();

      const taskId = crypto.randomUUID();
      const execRecord = execStore.create(workflow.id, taskId);
      
      const coreEventBus = new (require("pinxiang-core").EventBus)();
      bridgeEvents(coreEventBus, wsEventBus, workflow.id, taskId);

      runWorkflowAsync(workflow, execRecord, execStore, coreEventBus, req.body as any, atm);

      return reply.code(202).send({
        executionId: execRecord.executionId,
        webhookId: hook.id,
        taskId,
        status: ExecutionStatus.PENDING,
      });
    },
  );
}

function bridgeEvents(coreBus: any, wsBus: any, workflowId: string, taskId: string): void {
  coreBus.on("WORKFLOW_STARTED", () => {
    wsBus.emit("workflow:" + workflowId + ":execution:started", { workflowId, taskId });
  });
  coreBus.on("NODE_COMPLETED", () => {
    wsBus.emit("workflow:" + workflowId + ":execution:node_completed", { workflowId, taskId });
  });
  coreBus.on("WORKFLOW_FINISHED", () => {
    wsBus.emit("workflow:" + workflowId + ":execution:finished", { workflowId, taskId });
  });
  coreBus.on("WORKFLOW_PAUSED", () => {
    wsBus.emit("workflow:" + workflowId + ":execution:paused", { workflowId, taskId });
  });
}

async function runWorkflowAsync(
  workflow: any,
  execRecord: any,
  execStore: any,
  coreEventBus: any,
  overrides?: Record<string, Record<string, unknown>>,
  atm?: any,
): Promise<void> {
  registerAllNodeTypes();
  const engine = new WorkflowEngine(NodeRegistry.getInstance(), coreEventBus);
  if (atm) engine.setAsyncTaskManager(atm);

  try {
    const result = await engine.execute(workflow, overrides);
    execStore.update(execRecord.executionId, (record: any) => {
      record.status = result.workflowState.status;
      record.completedAt = result.workflowState.completedAt;
      record.durationMs = result.workflowState.completedAt
        ? result.workflowState.completedAt - record.startedAt
        : undefined;
      record.errors = result.errors;
    });
  } catch (err) {
    execStore.update(execRecord.executionId, (record: any) => {
      record.status = ExecutionStatus.ERROR;
      record.error = err instanceof Error ? err.message : String(err);
      record.completedAt = Date.now();
    });
  }
}
