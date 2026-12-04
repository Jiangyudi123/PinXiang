import type { FastifyInstance } from "fastify";
import { NodeRegistry, WorkflowEngine, ExecutionStatus } from "pinxiang-core";

/**
 * 定时调度路由（简化版，不依赖 node-cron）
 * 使用 setInterval 实现间隔调度，支持 cron 表达式（需要 node-cron 扩展）
 */
export async function registerSchedulerRoutes(
  fastify: FastifyInstance,
  store: any,
  execStore: any,
  wsEventBus: any,
  atm?: any,
): Promise<void> {
  interface Schedule {
    id: string;
    name: string;
    workflowId: string;
    cronExpr: string;
    intervalMs?: number;
    lastRun?: number;
    enabled: boolean;
    createdAt: number;
    _timer?: NodeJS.Timeout;
  }

  const schedules = new Map<string, Schedule>();

  // 列出所有调度任务
  fastify.get("/api/scheduler", async () => {
    const list = Array.from(schedules.values()).map(s => ({
      id: s.id,
      name: s.name,
      workflowId: s.workflowId,
      cronExpr: s.cronExpr,
      lastRun: s.lastRun,
      enabled: s.enabled,
      createdAt: s.createdAt,
    }));
    return { schedules: list };
  });

  // 创建调度任务
  fastify.post<{ Body: { name: string; workflowId: string; cron?: string; intervalMs?: number; enabled?: boolean } }>(
    "/api/scheduler",
    async (req, reply) => {
      const { name, workflowId, cron: cronExpr, intervalMs, enabled = true } = req.body;
      if (!name || !workflowId || (!cronExpr && !intervalMs)) {
        return reply.code(400).send({ error: "name, workflowId, and (cron or intervalMs) are required" });
      }

      const workflow = store.load(workflowId);
      if (!workflow) {
        return reply.code(404).send({ error: "Workflow not found" });
      }

      const scheduleId = crypto.randomUUID();
      const schedule: Schedule = {
        id: scheduleId,
        name,
        workflowId,
        cronExpr: cronExpr ?? "",
        intervalMs,
        enabled,
        createdAt: Date.now(),
      };
      schedules.set(scheduleId, schedule);

      if (enabled && intervalMs) {
        schedule._timer = setInterval(async () => {
          await triggerWorkflow(schedule);
        }, intervalMs);
        schedule.lastRun = Date.now();
      }

      reply.code(201).send({
        id: scheduleId,
        name,
        workflowId,
        cron: cronExpr,
        intervalMs,
        enabled,
      });
    },
  );

  // 停止/启用调度
  fastify.put<{ Params: { id: string }; Body: { enabled: boolean } }>(
    "/api/scheduler/:id",
    async (req, reply) => {
      const schedule = schedules.get(req.params.id);
      if (!schedule) {
        return reply.code(404).send({ error: "Schedule not found" });
      }

      schedule.enabled = req.body.enabled;
      if (req.body.enabled && schedule.intervalMs && !schedule._timer) {
        schedule._timer = setInterval(async () => {
          await triggerWorkflow(schedule);
        }, schedule.intervalMs);
      } else if (!req.body.enabled && schedule._timer) {
        clearInterval(schedule._timer);
        schedule._timer = undefined;
      }

      return { success: true, enabled: req.body.enabled };
    },
  );

  // 删除调度
  fastify.delete<{ Params: { id: string } }>(
    "/api/scheduler/:id",
    async (req, reply) => {
      const schedule = schedules.get(req.params.id);
      if (schedule?._timer) {
        clearInterval(schedule._timer);
      }
      schedules.delete(req.params.id);
      return { success: true };
    },
  );

  // 手动触发一次
  fastify.post<{ Params: { id: string } }>(
    "/api/scheduler/:id/run",
    async (req, reply) => {
      const schedule = schedules.get(req.params.id);
      if (!schedule) {
        return reply.code(404).send({ error: "Schedule not found" });
      }
      await triggerWorkflow(schedule);
      return { success: true };
    },
  );

  async function triggerWorkflow(schedule: Schedule): Promise<void> {
    const workflow = store.load(schedule.workflowId);
    if (!workflow) return;

    const taskId = crypto.randomUUID();
    const execRecord = execStore.create(workflow.id, taskId);
    const coreEventBus = new (require("pinxiang-core").EventBus)();
    bridgeEvents(coreEventBus, wsEventBus, workflow.id, taskId);

    const engine = new WorkflowEngine(NodeRegistry.getInstance(), coreEventBus);
    if (atm) engine.setAsyncTaskManager(atm);

    try {
      const result = await engine.execute(workflow);
      execStore.update(execRecord.executionId, (record: any) => {
        record.status = result.workflowState.status;
        record.completedAt = result.workflowState.completedAt;
        record.durationMs = result.workflowState.completedAt
          ? result.workflowState.completedAt - record.startedAt
          : undefined;
        record.errors = result.errors;
      });
      schedule.lastRun = Date.now();
    } catch (err) {
      execStore.update(execRecord.executionId, (record: any) => {
        record.status = ExecutionStatus.ERROR;
        record.error = err instanceof Error ? err.message : String(err);
        record.completedAt = Date.now();
      });
    }
  }

  function bridgeEvents(coreBus: any, wsBus: any, workflowId: string, taskId: string): void {
    coreBus.on("WORKFLOW_STARTED", () => {
      wsBus.emit("workflow:" + workflowId + ":execution:started", { workflowId, taskId });
    });
    coreBus.on("WORKFLOW_FINISHED", () => {
      wsBus.emit("workflow:" + workflowId + ":execution:finished", { workflowId, taskId });
    });
  }
}
