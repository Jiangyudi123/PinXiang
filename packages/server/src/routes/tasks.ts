import type { FastifyInstance } from "fastify";
import {
  NodeRegistry,
  WorkflowEngine,
  ExecutionStatus,
  EventBus as CoreEventBus,
  ProviderRegistry,
  ModelRegistry,
  ApiExecuteNode,
  HumanInputNode,
  LLMNode,
  PlannerNode,
  MaterialInputNode,
  WorkflowTemplateManager,
  type Workflow,
  type MaterialEntry,
} from "pinxiang-core";
import { ExecutionStore } from "../storage/ExecutionStore.ts";
import { EventBus } from "../websocket/EventBus.ts";
import type { IAssetStorage } from "pinxiang-core";
import { ensureProvidersRegistered, registerAllNodeTypes } from "./node-registration.ts";
import { localizeBatchImages } from "../storage/GeneratedImageCache.ts";

// P5: 出图后把远程生成图本地化（缓存到 /generated），让结果墙 <img> 走本地回环
// （Agnes 云端 CDN 实测国内 7~17s/张，前端一张张加载极慢；本地缓存后秒开）
async function _localizeImageResults(result: any): Promise<void> {
  try {
    const nr = result?.nodeResults;
    if (!nr) return;
    const entries: Array<[string, any]> = nr instanceof Map ? Array.from(nr.entries()) : Object.entries(nr ?? {});
    for (const [, nodeResults] of entries) {
      const ports: Array<Record<string, any>> = nodeResults instanceof Map
        ? Array.from(nodeResults.values()) as any
        : Object.values(nodeResults ?? {});
      for (const pr of ports) {
        const images = pr?.value?.images;
        if (Array.isArray(images) && images.length > 0) {
          await localizeBatchImages(images as Array<Record<string, unknown>>);
        }
      }
    }
  } catch (e: unknown) {
    console.warn("[TaskRoutes] 图片本地化失败（不影响出图主流程）:", e instanceof Error ? e.message : e);
  }
}

// P1-4: 异步任务等待队列（用于取消时清理）
const pendingTasks: Map<string, { cancel: () => void }> = new Map();

/**
 * Task API 路由
 * 
 * POST   /api/tasks              — 创建并执行任务
 * GET    /api/tasks/:id          — 查询任务执行状态（含素材和结果）
 * POST   /api/tasks/:id/cancel   — 取消任务
 * GET    /api/templates          — 列出所有可用模板
 * GET    /api/templates/:id      — 获取模板详情
 */
export async function registerTaskRoutes(
  fastify: FastifyInstance,
  execStore: ExecutionStore,
  wsEventBus: EventBus,
  sharedNodeRegistry: NodeRegistry,
  sharedWsEventBus: EventBus,
  assetStorage?: IAssetStorage,
): Promise<void> {
  const templateManager = WorkflowTemplateManager.getInstance();

  // ========== 模板路由 ==========

  fastify.get("/api/templates", async () => {
    return templateManager.list().map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      category: t.category,
      icon: t.icon,
      tags: t.tags,
    }));
  });

  fastify.get<{ Params: { id: string } }>(
    "/api/templates/:id",
    async (req, reply) => {
      const wf = templateManager.loadTemplate(req.params.id);
      if (!wf) {
        throw Object.assign(new Error("模板不存在"), { statusCode: 404 });
      }
      const t = templateManager.get(req.params.id);
      reply.send({
        id: t!.id,
        name: t!.name,
        description: t!.description,
        category: t!.category,
        icon: t!.icon,
        tags: t!.tags,
        workflow: wf,
      });
    },
  );

  // ========== 任务路由 ==========
  // P9: 任务历史搜索
  fastify.get<{ Querystring: { q?: string; workflowId?: string; status?: string; limit?: string; offset?: string } }>(
    "/api/tasks/history",
    async (req: any, reply: any) => {
      const { q, workflowId, status, limit, offset } = req.query;
      let results = execStore.list();

      // 过滤：工作流ID
      if (workflowId) {
        results = results.filter((r) => r.workflowId === workflowId);
      }
      // 过滤：状态
      if (status) {
        results = results.filter((r) => r.status === status);
      }
      // 过滤：搜索关键词（匹配工作流ID、任务ID或错误信息）
      if (q) {
        const query = q.toLowerCase();
        results = results.filter((r) =>
          r.workflowId.toLowerCase().includes(query) ||
          r.taskId.toLowerCase().includes(query) ||
          r.error?.toLowerCase().includes(query) ||
          r.logs.some((log) => log.message?.toLowerCase().includes(query))
        );
      }

      // 排序（最新的在前）
      results.sort((a, b) => b.startedAt - a.startedAt);

      // 分页
      const total = results.length;
      const limitNum = Math.min(parseInt(limit ?? "50", 10), 100);
      const offsetNum = parseInt(offset ?? "0", 10);
      results = results.slice(offsetNum, offsetNum + limitNum);

      return {
        total,
        limit: limitNum,
        offset: offsetNum,
        results: results.map((r) => ({
          executionId: r.executionId,
          workflowId: r.workflowId,
          taskId: r.taskId,
          status: r.status,
          startedAt: r.startedAt,
          completedAt: r.completedAt,
          durationMs: r.durationMs,
          error: r.error,
          progress: r.progress,
        })),
      };
    },
  );

  // 列出所有任务
  fastify.get("/api/tasks", async () => {
    const records = execStore.list();
    return records.map((r) => {
      // 提取结果摘要
      const nodeResultsObj: Record<string, Record<string, unknown>> = {};
      for (const [nid, results] of r.nodeResults) {
        nodeResultsObj[nid] = {};
        for (const [portId, result] of results) {
          nodeResultsObj[nid][portId] = result;
        }
      }
      const resultSummary = _extractResultSummary(nodeResultsObj);
      return {
        taskId: r.taskId,
        workflowId: r.workflowId,
        executionId: r.executionId,
        userId: r.userId,
        status: r.status,
        progress: r.progress,
        startedAt: r.startedAt,
        completedAt: r.completedAt,
        durationMs: r.durationMs,
        errorMessage: r.error,
        resultSummary,
      };
    });
  });

  // 任务摘要统计
  fastify.get("/api/tasks/summary", async () => {
    const records = execStore.list();
    const byStatus: Record<string, number> = {};
    let total = 0, success = 0, failed = 0, running = 0;
    let totalDurationMs = 0;
    for (const r of records) {
      total++;
      const s = r.status;
      byStatus[s] = (byStatus[s] ?? 0) + 1;
      const sStr = String(s);
      if (sStr === "success" || sStr === "completed") success++;
      if (sStr === "error" || sStr === "failed") failed++;
      if (sStr === "pending" || sStr === "running" || sStr === "executing") running++;
      totalDurationMs += r.durationMs ?? 0;
    }
    return {
      total,
      byStatus,
      success,
      failed,
      running,
      avgDurationMs: total > 0 ? Math.round(totalDurationMs / total) : 0,
      activeExecutions: execStore.activeCount,
    };
  });

  /**
   * POST /api/tasks
   * 接收自然语言任务，自动规划并启动执行
   * 
   * Body:
   *   prompt: string          — 需求描述
   *   userId?: string         — 用户 ID
   *   templateId?: string     — 指定模板 ID
   *   materialIds?: string[]  — 已上传的素材资产 ID 列表
   *   overrides?: object      — 节点参数覆盖
   */
  fastify.post<{ Body: { 
    prompt: string; 
    userId?: string; 
    templateId?: string; 
    materialIds?: string[];
    overrides?: Record<string, Record<string, unknown>>;
  } }>(
    "/api/tasks",
    async (req, reply) => {
      const { prompt, userId, templateId, materialIds, overrides } = req.body;
      if (!prompt || prompt.trim().length === 0) {
        throw Object.assign(new Error("prompt 不能为空或纯空白"), { statusCode: 400 });
      }
      const trimmedPrompt = prompt.trim();

      // 解析素材（如果有 materialIds）
      const materials: MaterialEntry[] = [];
      const missingAssetIds: string[] = [];
      if (materialIds?.length && assetStorage) {
        for (const aid of materialIds) {
          const asset = assetStorage.get(aid);
          if (asset) {
            const typeMap: Record<string, string> = { image: "image", video: "video", audio: "audio", document: "document" };
            materials.push({
              id: asset.id,
              type: (typeMap[asset.type] || "file") as any,
              name: asset.name,
              url: asset.url,
              uploadedAt: asset.createdAt,
              metadata: { sourceAssetId: asset.id },
            });
          } else {
            missingAssetIds.push(aid);
          }
        }
      }
      if (missingAssetIds.length > 0 && !materialIds?.length) {
        throw Object.assign(new Error(`素材不存在: ${missingAssetIds.join(", ")}`), { statusCode: 400 });
      }
      if (missingAssetIds.length > 0 && materialIds?.length > 0) {
        // 记录 warning，但不阻止任务
        req.log?.warn?.(`materialIds 中 ${missingAssetIds.length} 个素材未找到: ${missingAssetIds.join(", ")}`);
      }

      let workflow: Workflow;
      let workflowId: string;

      if (templateId) {
        const t = templateManager.loadTemplate(templateId);
        if (!t) {
          throw Object.assign(new Error(`模板 "${templateId}" 不存在`), { statusCode: 404 });
        }
        workflow = t;
        workflowId = workflow.id;
      } else {
        const recommended = templateManager.recommendForIntent(trimmedPrompt);
        if (recommended) {
          workflow = JSON.parse(JSON.stringify(recommended.workflow)) as Workflow;
          const matNode = workflow.nodes.find((n) => n.nodeType === "material_input");
          if (matNode) {
            matNode.params.initialPrompt = trimmedPrompt;
          }
        } else {
          workflow = _buildPlannerWorkflow(trimmedPrompt);
        }
        workflowId = crypto.randomUUID();
        workflow.id = workflowId;
        workflow.createdAt = Date.now();
        workflow.updatedAt = Date.now();
      }
      // AI 任务模式：所有 human_input 节点默认自动通过，避免工作流无限挂起
      for (const node of workflow.nodes) {
        if (node.nodeType === "human_input") {
          node.params = { ...(node.params ?? {}), autoApprove: true };
        }
      }

      // 创建执行记录
      const taskId = crypto.randomUUID();
      const execRecord = execStore.create(workflowId, taskId, userId);

      // 桥接事件（返回 unsubscribe 函数）
      const coreEventBus = new CoreEventBus();
      const unbridge = _bridgeEvents(coreEventBus, wsEventBus, workflowId, taskId);

      // 确保 Provider 已注册（P1-6: 使用统一幂等注册）
      ensureProvidersRegistered();

      // 异步执行
      _runWorkflowAsync(workflow, execRecord, execStore, coreEventBus, overrides, materials, unbridge);

      // 立即返回
      reply.code(202).send({
        taskId,
        workflowId,
        executionId: execRecord.executionId,
        status: ExecutionStatus.PENDING,
        intent: prompt,
        materialCount: materials.length,
      });
    },
  );

  // 查询任务状态（含素材和结果信息）
  fastify.get<{ Params: { id: string } }>(
    "/api/tasks/:id",
    async (req, reply) => {
      // 支持按 executionId 或 taskId 查询（兼容修复 P0-1）
      const record = execStore.getByTaskId(req.params.id) ?? execStore.get(req.params.id);
      if (!record) {
        throw Object.assign(new Error("任务不存在"), { statusCode: 404 });
      }

      // 构建节点状态对象
      const nodeIdStatesObj: Record<string, unknown> = {};
      for (const [nid, state] of record.nodeIdStates) {
        nodeIdStatesObj[nid] = { nodeId: state.nodeId, status: state.status, startedAt: state.startedAt, completedAt: state.completedAt, error: state.error };
      }

      // 构建节点结果对象
      const nodeResultsObj: Record<string, Record<string, unknown>> = {};
      for (const [nid, results] of record.nodeResults) {
        nodeResultsObj[nid] = {};
        for (const [portId, result] of results) {
          nodeResultsObj[nid][portId] = result;
        }
      }

      // 提取结果摘要
      const resultSummary = _extractResultSummary(nodeResultsObj);

      reply.send({
        taskId: record.taskId,
        workflowId: record.workflowId,
        executionId: record.executionId,
        userId: record.userId,
        status: record.status,
        progress: record.progress,
        startedAt: record.startedAt,
        completedAt: record.completedAt,
        durationMs: record.durationMs,
        logs: record.logs,
        errors: record.errors,
        errorMessage: record.error || record.errors?.[0],
        nodeIdStates: nodeIdStatesObj,
        nodeResults: nodeResultsObj,
        resultSummary,
      });
    },
  );

  // 取消任务
  fastify.post<{ Params: { id: string } }>(
    "/api/tasks/:id/cancel",
    async (req, reply) => {
      // 支持按 executionId 或 taskId 取消（兼容修复 P0-1）
      const record = execStore.getByTaskId(req.params.id) ?? execStore.get(req.params.id);
      if (!record) {
        throw Object.assign(new Error("任务不存在"), { statusCode: 404 });
      }
      if (record.status !== ExecutionStatus.PENDING && record.status !== ExecutionStatus.RUNNING) {
        throw Object.assign(new Error(`无法取消 ${record.status} 状态的任务`), { statusCode: 400 });
      }
      // P2-10: 同步清理 pendingTasks map（如果任务还在等待队列）
      const taskKey = `${record.workflowId}:${record.taskId}`;
      const pendingTask = pendingTasks.get(taskKey);
      if (pendingTask) {
        pendingTasks.delete(taskKey);
        pendingTask.cancel();
      }
      execStore.cancel(record.executionId);
      reply.send({ success: true, taskId: req.params.id, status: ExecutionStatus.CANCELLED });
    },
  );
}

// ========== 私有辅助函数 ==========

function _buildPlannerWorkflow(goal: string): Workflow {
  return {
    id: crypto.randomUUID(),
    name: "AI自动规划工作流",
    version: 1,
    nodes: [
      { nodeId: "start", nodeType: "start", x: 50, y: 200, params: {} },
      { nodeId: "goal-const", nodeType: "constant", x: 200, y: 200, params: { text: goal, value: goal } },
      { nodeId: "planner", nodeType: "planner", x: 400, y: 200, params: { providerId: "qwen", modelId: "qwen-plus", temperature: 0.3, maxTokens: 4000, maxRetries: 2 } },
      { nodeId: "output", nodeType: "output", x: 650, y: 200, params: { label: "规划结果" } },
    ],
    connections: [
      // constant 节点没有输入端口，goal 通过 params 传递，连接到 planner
      { id: "c1", fromNodeId: "goal-const", fromPortId: "value", toNodeId: "planner", toPortId: "goal" },
      { id: "c2", fromNodeId: "planner", fromPortId: "workflow", toNodeId: "output", toPortId: "result" },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function _bridgeEvents(coreBus: import("pinxiang-core").EventBus, wsBus: EventBus, workflowId: string, taskId: string): () => void {
  const handlers: Array<[string, (p: any) => void]> = [
    ["WORKFLOW_STARTED", (p: any) => wsBus.emit(`workflow:${workflowId}:execution:started`, { workflowId, taskId, ...p })],
    ["NODE_STARTED", (p: any) => wsBus.emit(`node:${workflowId}:started`, { workflowId, taskId, ...p })],
    ["NODE_COMPLETED", (p: any) => wsBus.emit(`node:${workflowId}:completed`, { workflowId, taskId, ...p })],
    ["NODE_ERROR", (p: any) => wsBus.emit(`node:${workflowId}:error`, { workflowId, taskId, ...p })],
    ["WORKFLOW_FINISHED", (p: any) => wsBus.emit(`workflow:${workflowId}:execution:finished`, { workflowId, taskId, ...p })],
    ["WORKFLOW_PAUSED", (p: any) => wsBus.emit(`workflow:${workflowId}:paused`, { workflowId, taskId, ...p })],
  ];
  for (const [event, handler] of handlers) {
    coreBus.on(event, handler);
  }
  // 返回 unsubscribe 函数，防止事件监听器泄漏
  return () => {
    for (const [event, handler] of handlers) {
      coreBus.off(event, handler);
    }
  };
}

async function _runWorkflowAsync(
  workflow: Workflow,
  execRecord: import("../storage/ExecutionStore.ts").ExecutionRecord,
  execStore: ExecutionStore,
  coreEventBus: import("pinxiang-core").EventBus,
  overrides?: Record<string, Record<string, unknown>>,
  materials?: MaterialEntry[],
  unbridge?: () => void,
): Promise<void> {
  // P1-7: 使用统一注册函数
  registerAllNodeTypes();
  const reg = NodeRegistry.getInstance();

  const engine = new WorkflowEngine(reg, coreEventBus);

  // P1-4: 注册到 pendingTasks 队列，支持取消
  const taskKey = `${workflow.id}:${execRecord.taskId}`;
  let cancelled = false;
  pendingTasks.set(taskKey, { cancel: () => { cancelled = true; } });

  try {
    const result = await engine.execute(workflow, overrides);
    // P5: 远程生成图本地化（缓存到 /generated，结果墙秒开；失败不阻塞）
    await _localizeImageResults(result);
    if (cancelled) {
      execStore.update(execRecord.executionId, (record) => {
        record.status = ExecutionStatus.CANCELLED;
        record.completedAt = Date.now();
        record.logs.push({ ts: Date.now(), event: "TASK_CANCELLED", message: "任务已取消" });
      });
      return;
    }
    execStore.update(execRecord.executionId, (record) => {
      record.status = result.workflowState.status as ExecutionStatus;
      record.completedAt = result.workflowState.completedAt;
      record.durationMs = result.workflowState.completedAt ? result.workflowState.completedAt - record.startedAt : undefined;
      record.errors = result.errors;

      // 存储素材
      if (materials?.length) {
        (record as any)._materials = materials;
      }

      for (const [nodeId, state] of result.workflowState.nodeIdStates) {
        record.nodeIdStates.set(nodeId, state);
      }
      for (const [nodeId, results] of result.nodeResults) {
        const resultMap = new Map();
        for (const [portId, nodeResult] of results) {
          resultMap.set(portId, { portId: nodeResult.portId, type: nodeResult.type, value: nodeResult.value, metadata: nodeResult.metadata });
        }
        // Save WorkflowContext for loop/retry support
        const ctxData = (result as any).workflowContext;
        if (ctxData) execStore.saveContext(execRecord.executionId, ctxData.serialize());
        record.nodeResults.set(nodeId, resultMap);
      }
    });
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    execStore.update(execRecord.executionId, (record) => {
      record.status = ExecutionStatus.ERROR;
      record.error = error;
      record.completedAt = Date.now();
      record.errors.push(error);
      record.logs.push({ ts: Date.now(), event: "WORKFLOW_ERROR", message: "执行失败: " + error });
    });
  } finally {
    // P1-4: 任务完成后清理 pendingTasks
    pendingTasks.delete(taskKey);
    // 修复 P2: 取消事件监听器，防止内存泄漏
    if (unbridge) unbridge();
  }
}

/** 从节点结果中提取结果摘要 */
function _extractResultSummary(nodeResults: Record<string, Record<string, unknown>>): { images?: string[]; videos?: string[]; texts?: string[]; jsons?: unknown[] } {
  const summary: { images?: string[]; videos?: string[]; texts?: string[]; jsons?: unknown[] } = {};
  for (const nodeId of Object.keys(nodeResults)) {
    for (const [portId, result] of Object.entries(nodeResults[nodeId])) {
      const type = ((result as any).type as string)?.toLowerCase();
      const value = (result as any).value;
      if (type === "image" || type === "IMAGE") {
        if (!summary.images) summary.images = [];
        if (typeof value === "string") summary.images.push(value);
        else if (value && typeof value === "object" && "url" in value) summary.images.push(String((value as any).url));
      }
      if (type === "video" || type === "VIDEO") {
        if (!summary.videos) summary.videos = [];
        if (typeof value === "string") summary.videos.push(value);
        else if (value && typeof value === "object" && "url" in value) summary.videos.push(String((value as any).url));
      }
      if (type === "text" || type === "TEXT") {
        if (!summary.texts) summary.texts = [];
        if (typeof value === "string") summary.texts.push(value);
      }
      if (type === "json" || type === "JSON" || type === "result" || type === "RESULT") {
        if (!summary.jsons) summary.jsons = [];
        summary.jsons.push(value);
      }
    }
  }
  return summary;
}

