import type { FastifyInstance, FastifyReply } from "fastify";
import crypto from "crypto";
import {
  NodeRegistry,
  StartNode,
  ConstantNode,
  ProcessNode,
  OutputNode,
  WorkflowSerializer,
  WorkflowEngine,
  ExecutionStatus,
  EventBus as CoreEventBus,
  ProviderRegistry,
  AgnesProvider,
  QwenProvider,
  ViduProvider,
  HailuoProvider,
  SeedanceProvider,
  FluxProvider,
  QwenImageProvider,
  MultiImageProvider,
  GPTImageProvider,
  LumaProvider,
  RunwayProvider,
  ModelRegistry,
  AGNES_MODELS,
  QWEN_IMAGE_MODELS,
  VIDU_MODELS,
  HAILUO_MODELS,
  SEEDANCE_MODELS,
  FLUX_MODELS,
  WAN_MODELS,
  GPT_IMAGE_MODELS,
  LUMA_MODELS,
  RUNWAY_MODELS,
  ApiExecuteNode,
  HumanInputNode,
  LLMNode,
  PlannerNode,
  MaterialInputNode,
  PromptNode,
  PromptGeneratorNode,
  PromptReverseNode,
  PromptReceiverNode,
  PromptExpandNode,
  ProductIdentityNode,
  ParamsNode,
  AgnesImageNode,
  AgnesVideoNode,
  TTSENode,
  ImageBgRemoveNode,
  SellPointTierNode,
  PromptAllocNode,
  BatchImageNode,
  WorkflowValidator,
} from "pinxiang-core";
import type { Workflow } from "pinxiang-core";
import type { ExecutionStore } from "../storage/ExecutionStore.ts";
import type { FileSystemStore } from "../storage/FileSystemStore.ts";
import { SqliteWorkflowStore } from "../storage/SqliteWorkflowStore.ts";
import { EventBus } from "../websocket/EventBus.ts";
import { runWorkflowAsync } from "./shared-workflow-runner.ts";

// Workflow storage interface (compatible with FileSystemStore and SqliteWorkflowStore)
export type WorkflowStore = FileSystemStore | SqliteWorkflowStore;

/**
 * 工作流 CRUD + 手动路由
 */
export async function registerWorkflowRoutes(
  fastify: FastifyInstance,
  store: WorkflowStore,
  wsEventBus: EventBus,
  execStore: ExecutionStore,
  sharedNodeRegistry: NodeRegistry,
  sharedWsEventBus: EventBus,
  atm?: any,
): Promise<void> {
  // 列表 + 搜索
  fastify.get("/api/workflows", async (req, reply) => {
    const query = req.query as { q?: string };
    if (query?.q) {
      return store.search(query.q);
    }
    return store.list();
  });

  // 创建
  fastify.post<{ Reply: { success: boolean; data: { id: string; createdAt: string; updatedAt: string } } } >(
    "/api/workflows",
    async (req, reply) => {
      const raw = req.body as any;

      // P2-12: Request body validation
      if (!raw || typeof raw !== "object") {
        throw Object.assign(new Error("Request body must be an object"), { statusCode: 400 });
      }
      if (typeof raw.name !== "string") {
        throw Object.assign(new Error("name field must be a string"), { statusCode: 400 });
      }
      // Limit payload size to 5MB
      const rawStr = JSON.stringify(raw);
      if (rawStr.length > 5 * 1024 * 1024) {
        throw Object.assign(new Error("Error"), { statusCode: 413 });
      }
      
      // Normalize input format: support edges/connections and id/nodeId fields
      const nodes = (raw.nodes || []).map((n: any) => ({
        nodeId: n.nodeId ?? n.id ?? crypto.randomUUID(),
        nodeType: n.nodeType ?? n.type ?? "start",
        x: Number(n.x) || 0,
        y: Number(n.y) ?? 0,
        params: n.params ?? n.data ?? {},
      }));
      
      const connections = (raw.edges ?? raw.connections ?? []).map((e: any) => ({
        id: e.id ?? crypto.randomUUID(),
        fromNodeId: e.from ?? e.fromNodeId ?? "",
        fromPortId: e.fromPort ?? e.fromPortId ?? "",
        toNodeId: e.to ?? e.toNodeId ?? "",
        toPortId: e.toPort ?? e.toPortId ?? "",
      }));
      
      const workflow = {
        ...raw,
        id: crypto.randomUUID(),
        version: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        nodes,
        connections,
      } as Workflow;
      const id = store.save(workflow);
      wsEventBus.emit("workflow", {});
      reply.code(201).send(workflow as any);
    },
  );

  // 详情
  fastify.get<{ Params: { id: string } }>(
    "/api/workflows/:id",
    async (req, reply) => {
      const workflow = store.load(req.params.id);
      if (!workflow) {
        throw Object.assign(new Error("Workflow not found"), { statusCode: 404 });
      }
      reply.send(workflow);
    },
  );

  // 鏇存柊
  fastify.put<{ Params: { id: string }; Body: Partial<Workflow> }>(
    "/api/workflows/:id",
    async (req, reply) => {
      const raw = req.body as any;
      
      // Normalize input format
      const updates: any = { ...raw };
      if (raw.nodes) {
        updates.nodes = raw.nodes.map((n: any) => ({
          nodeId: n.nodeId ?? n.id,
          nodeType: n.nodeType ?? n.type,
          x: Number(n.x),
          y: Number(n.y),
          params: n.params ?? n.data,
        }));
      }
      if (raw.edges || raw.connections) {
        updates.connections = (raw.edges ?? raw.connections).map((e: any) => ({
          id: e.id ?? crypto.randomUUID(),
          fromNodeId: e.fromNodeId ?? e.from,
          fromPortId: e.fromPortId ?? e.fromPort,
          toNodeId: e.toNodeId ?? e.to,
          toPortId: e.toPortId ?? e.toPort,
        }));
      }
      
      const updated = store.update(req.params.id, updates);
      if (!updated) {
        throw Object.assign(new Error("Error"), { statusCode: 404 });
      }
      wsEventBus.emit("workflow", {});
      reply.send(updated);
    },
  );

  // 鍒犻櫎
  fastify.delete<{ Params: { id: string } }>(
    "/api/workflows/:id",
    async (req, reply) => {
      const deleted = store.delete(req.params.id);
      if (!deleted) {
        throw Object.assign(new Error("Workflow not found"), { statusCode: 404 });
      }
      wsEventBus.emit("workflow:deleted", { id: req.params.id });
      reply.code(204).send();
    },
  );

  // ========== 鎵璺敱 ==========
  
  /**
   * POST /api/workflows/:id/run
   * 异步执行工作流，立即返回 executionId
   */
  fastify.post<{ Params: { id: string }; Body: { overrides?: Record<string, Record<string, unknown>>; inputs?: Record<string, unknown>; userId?: string } }>(
    "/api/workflows/:id/run",
    async (req, reply) => {
      const workflow = store.load(req.params.id);
      if (!workflow) {
        throw Object.assign(new Error("Error"), { statusCode: 404 });
      }

      // ========== 并发冲突校验：同一工作流只允许一个 pending/running 执行 ==========
      const pendingRuns = (execStore as any).listByWorkflow?.(workflow.id) ?? [];
      const busy = (Array.isArray(pendingRuns) ? pendingRuns : [])
        .filter((r: any) => r.status === ExecutionStatus.PENDING || r.status === ExecutionStatus.RUNNING);
      if (busy.length > 0) {
        return reply.code(409).send({
          error: '该工作流已有执行在进行中，请等待完成或取消后重试',
          existingExecutionId: busy[0].executionId,
        });
      }
      // ========================================================================

      // P2-12: Request body validation (body is optional — allow empty/no body)
      const body = (req.body && typeof req.body === "object") ? (req.body as any) : {};
      const rawStr = JSON.stringify(body);
      if (rawStr.length > 1 * 1024 * 1024) {
        throw Object.assign(new Error("Body too large (max 1MB)"), { statusCode: 413 });
      }

      // 5A 根治：喂料 overrides 若带 sku1.providerPayload.mainSkuImage，自动补 n1.materialUrl override，
      // 让 n1 素材节点跟随"本次喂料商品图"，下游 n2 抠图 / n3 卖点 / n4 身份锚点看到的才是当前商品，
      // 根治 identity 串台（喂胸针 title 却看 n1 旧手袋图 → 锚成"油蜡皮"的根因）。
      const ov = (body.overrides || {}) as Record<string, Record<string, unknown>>;
      const sku1PP = (ov.sku1 && ov.sku1.providerPayload) as Record<string, unknown> | undefined;
      if (sku1PP && sku1PP.mainSkuImage) {
        // 画布快照可能自带 n1（旧素材图）——用 mainSkuImage 强制覆盖 materialUrl，
        // 其余 n1 字段（materialName 等）保留；根治 n4 身份锚点串台（看旧图写旧商品）
        ov.n1 = { ...(ov.n1 || {}), materialUrl: sku1PP.mainSkuImage };
        body.overrides = ov;
        console.log(`[Run] 5A auto-sync n1.materialUrl=${String(sku1PP.mainSkuImage).slice(0, 80)} (from sku1.providerPayload, canvas n1 merged)`);
      }

      // Create task record
      const taskId = crypto.randomUUID();
      const execRecord = execStore.create(workflow.id, taskId, req.body?.userId);

      // Bridge: forward engine internal events to WebSocket bus
      const coreEventBus = new CoreEventBus();
      bridgeEvents(coreEventBus, wsEventBus, workflow.id, taskId);

      // Ensure provider registered
      ensureProvidersRegistered();

      // Run async (does not block HTTP response)
      runWorkflowAsync(workflow, execRecord, execStore, coreEventBus, req.body?.overrides);

      // Return executionId immediately
      reply.code(202).send({
        executionId: execRecord.executionId,
        workflowId: workflow.id,
        taskId,
        status: ExecutionStatus.PENDING,
      });
    },
  );

  // ========== P3: 预留检查点（不保存，不阻塞） ==========
  /**
   * POST /api/workflows/:id/preview
   * 验证工作流是否可执行，返回验证结果和节点路径信息
   */
  fastify.post<{ Params: { id: string }; Body: { overrides?: Record<string, Record<string, unknown>> } }>(
    "/api/workflows/:id/preview",
    async (req, reply) => {
      const workflow = store.load(req.params.id);
      if (!workflow) {
        throw Object.assign(new Error("Error"), { statusCode: 404 });
      }

      registerAllNodeTypes();
      const validator = new WorkflowValidator(NodeRegistry.getInstance());
      const validation = validator.validate(workflow);

      // Build node path info
      const nodeCount = workflow.nodes.length;
      const connectionCount = workflow.connections.length;
const hasStart = workflow.nodes.some(n => n.nodeType === "start");
      const hasOutput = workflow.nodes.some(n => n.nodeType === "output");

      return {
        valid: validation.valid,
        errors: validation.errors,
        warnings: validation.warnings,
        nodeCount,
        connectionCount,
        hasStart,
        hasOutput,
        canExecute: validation.valid && hasStart && hasOutput,
        preview: {
          nodeCount,
          estimatedDuration: nodeCount * 2000, // 粗略估计
          message: validation.valid
            ? "Workflow validation passed, ready to execute"
            : "Workflow has issues, please check before retrying",
        },
      };
    },
  );

  // ========== AI Planner Endpoint ==========

  /**
   * POST /api/planner
   * 接收自动请求，调用 PlannerNode 生成工作流
   */
  fastify.post<{ Body: { goal: string; context?: string } }>(
    "/api/planner",
    async (req, reply) => {
      const { goal, context } = req.body;
      if (!goal) {
        throw Object.assign(new Error("Error"), { statusCode: 400 });
      }

      // Create temporary workflow with PlannerNode
      const plannerWorkflow: Workflow = {
        id: crypto.randomUUID(),
        name: "Planner Temp Workflow",  
        version: 1,
        nodes: [
          { nodeId: "start", nodeType: "start", x: 50, y: 200, params: {} },
          { nodeId: "planner", nodeType: "planner", x: 300, y: 200, params: { providerId: "qwen", modelId: "qwen-plus" } },
          { nodeId: "output", nodeType: "output", x: 550, y: 200, params: { label: "Plan Result" } },
        ],
        connections: [
          { id: "c1", fromNodeId: "start", fromPortId: "task_id", toNodeId: "planner", toPortId: "goal" },
          { id: "c2", fromNodeId: "planner", fromPortId: "workflow", toNodeId: "output", toPortId: "result" },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      // Inject goal input into planner node context
      const constantNode = { nodeId: "goal-const", nodeType: "constant", x: 300, y: 400, params: { value: "string", text: goal } } as any;
      plannerWorkflow.nodes.push(constantNode);
      plannerWorkflow.connections.push(
          { id: "c0", fromNodeId: "start", fromPortId: "task_id", toNodeId: "goal-const", toPortId: "value" },
          { id: "c0b", fromNodeId: "goal-const", fromPortId: "text", toNodeId: "planner", toPortId: "goal" }
      );

      // Ensure provider registered
      ensureProvidersRegistered();

      // Create task record
      const taskId = crypto.randomUUID();
      const execRecord = execStore.create(plannerWorkflow.id, taskId);

      // Bridge: forward engine internal events to WebSocket bus
      const coreEventBus = new CoreEventBus();
      bridgeEvents(coreEventBus, wsEventBus, plannerWorkflow.id, taskId);

      // runWorkflowAsync(plannerWorkflow, execRecord, execStore, coreEventBus);

      // Return executionId immediately
      reply.code(202).send({
        executionId: execRecord.executionId,
        workflowId: plannerWorkflow.id,
        taskId,
        status: ExecutionStatus.PENDING,
      });
    },
  );


  // ========== Workflow Validation Endpoint ==========
  fastify.post("/api/workflows/validate", async (req, reply) => {
    const workflow = req.body as Workflow;
    // P1-7: Use unified type registration
    registerAllNodeTypes();
    const validator = new WorkflowValidator(NodeRegistry.getInstance());
    const result = validator.validate(workflow);
    return result;
  });

}

/**
 *  Bridge core engine event bus to WebSocket event bus
 */
function bridgeEvents(coreBus: CoreEventBus, wsBus: EventBus, workflowId: string, taskId: string): void {
  coreBus.on("WORKFLOW_STARTED", (payload: unknown) => {
    wsBus.emit("workflow:started", payload);
    wsBus.emit("executions:updated", { id: workflowId });
  });
  coreBus.on("NODE_STARTED", (payload: unknown) => {
    wsBus.emit("node:started", payload);
  });
  coreBus.on("NODE_COMPLETED", (payload: unknown) => {
    wsBus.emit("node:completed", payload);
  });
  coreBus.on("NODE_ERROR", (payload: unknown) => {
    wsBus.emit("node:error", payload);
  });
  coreBus.on("NODE_PROGRESS", (payload: unknown) => {
    // P3.2: 批量出图逐张进度 → WS 广播，UI 结果墙实时冒出
    wsBus.emit("node:progress", payload);
  });
  coreBus.on("WORKFLOW_FINISHED", (payload: unknown) => {
    wsBus.emit("workflow:finished", payload);
    wsBus.emit("executions:updated", { id: workflowId });
  });
}
export function ensureProvidersRegistered(): void {
  const reg = ProviderRegistry.getInstance();
  const providers: [string, any][] = [
    ["agnes", AgnesProvider],
    ["qwen", QwenProvider],
    ["qwen_image", QwenImageProvider],
      ["vidu", ViduProvider],
    ["hailuo", HailuoProvider],
    ["seedance", SeedanceProvider],
    ["flux", FluxProvider],
    ["multi_image", MultiImageProvider],
    ["openai", GPTImageProvider],
    ["luma", LumaProvider],
    ["runway", RunwayProvider],
  ];
  for (const [id, Ctor] of providers) {
    if (!reg.has(id)) reg.register(new Ctor() as any);
  }
  // 注册所有模型（幂等，重复注册不报错）
  try { ModelRegistry.getInstance().registerBuiltin(AGNES_MODELS); } catch { /* 已注册 */ }
  try { ModelRegistry.getInstance().registerBuiltin(QWEN_IMAGE_MODELS); } catch { /* 已注册 */ }
  try { ModelRegistry.getInstance().registerBuiltin(VIDU_MODELS); } catch { /* 已注册 */ }
  try { ModelRegistry.getInstance().registerBuiltin(HAILUO_MODELS); } catch { /* 已注册 */ }
  try { ModelRegistry.getInstance().registerBuiltin(SEEDANCE_MODELS); } catch { /* 已注册 */ }
  try { ModelRegistry.getInstance().registerBuiltin(FLUX_MODELS); } catch { /* 已注册 */ }
  try { ModelRegistry.getInstance().registerBuiltin(WAN_MODELS); } catch { /* 已注册 */ }
  try { ModelRegistry.getInstance().registerBuiltin(GPT_IMAGE_MODELS); } catch { /* 已注册 */ }
  try { ModelRegistry.getInstance().registerBuiltin(LUMA_MODELS); } catch { /* 已注册 */ }
  try { ModelRegistry.getInstance().registerBuiltin(RUNWAY_MODELS); } catch { /* 已注册 */ }
}

/** P1-4: 定期清理超时的 pendingExecutions 条目（每5分钟） */

  // Map to track pending executions for cleanup
  const pendingExecutions = new Map<string, { execRecord?: any }>();
function _startPendingCleanup(): void {
  // unref：清理任务不应阻止进程退出（否则测试跑完会挂住）
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, val] of pendingExecutions) {
      // Clean up entries not updated in 60 minutes
      if (val.execRecord && val.execRecord.startedAt && now - val.execRecord.startedAt > 60 * 60 * 1000) {
        console.warn(`[Workflows] Cleaning up stale pending execution: ${key} (age: ${Math.round((now - val.execRecord.startedAt) / 60000)}min)`);
        pendingExecutions.delete(key);
      }
    }
  }, 5 * 60 * 1000);
  timer.unref();
}

_startPendingCleanup();

/** P1-7: 统一的节点注册函数，避免三处分散注册 */
export function registerAllNodeTypes(): void {
  const reg = NodeRegistry.getInstance();
  const nodeDefs: [string, typeof StartNode][] = [
    ["start", StartNode],
    ["constant", ConstantNode],
    ["process", ProcessNode],
    ["output", OutputNode],
    ["human_input", HumanInputNode],
    ["material_input", MaterialInputNode],
    ["image_gen", AgnesImageNode],
    ["video_gen", AgnesVideoNode],
    ["universal_image", AgnesImageNode], // Alias for universal image node
    ["llm", LLMNode],
    ["planner", PlannerNode],
    ["prompt", PromptNode],
    ["prompt_generator", PromptGeneratorNode],
    ["prompt_reverse", PromptReverseNode],
    ["prompt_receiver", PromptReceiverNode],
    ["prompt_expand", PromptExpandNode],
    ["product_identity", ProductIdentityNode],
    ["params", ParamsNode],
    ["tts", TTSENode],
    // 电商一体化 6 节点
    ["image_bg_remove", ImageBgRemoveNode],
    ["sellpoint_tier", SellPointTierNode],
    ["prompt_alloc", PromptAllocNode],
    ["batch_image", BatchImageNode],
  ];
  for (const [type, Ctor] of nodeDefs) {
    try { reg.registerConstructor(type, Ctor); } catch { /* already registered */ }
  }
}

/** 注册模型数据路由（GET /api/models） */
export function registerModelRoutes(fastify: FastifyInstance): void {
  fastify.get('/api/models', async () => {
    const reg = ModelRegistry.getInstance();
    return reg.listAll();
  });
}

/**
 * Resume an async workflow after a human input or external trigger
 */
export async function resumeAsyncWorkflow(taskId: string, result: any): Promise<void> {
  // TODO: Implement workflow resume logic
  console.log(`[Workflows] Resume workflow for task ${taskId}`, result);
}

// ── 卖家喂入数据分享端点（方案 C 核心）────────────────────────────────
// 浏览器插件抓取完 1688 页面后，把"已渲染好的数据"（本地资产图 + SKU）
// 通过 POST /api/share 存一个短 token；卖家拿到 token 链接，粘进 5173 画布，
// 画布 GET /api/share/:token 取 payload → 组装 overrides → 调 /run 真跑。
// token 存内存（服务重启即失效，符合"一次性喂料"语义），TTL 24h。

interface SharePayload {
  token: string;
  workflowId: string;
  /** 节点 nodeId → 要覆盖的 params（注入 sku1 的 providerPayload 等） */
  overrides: Record<string, Record<string, unknown>>;
  /** 人类可读摘要，画布展示用 */
  summary: { platform?: string; title?: string; mainImageCount?: number; skuCount?: number; url?: string };
  createdAt: number;
  expiresAt: number;
}

const shareStore = new Map<string, SharePayload>();
const SHARE_TTL_MS = 24 * 60 * 60 * 1000;

function genShareToken(): string {
  return crypto.randomBytes(6).toString('hex'); // 12 字符短码
}

// 定期清理过期 token（unref：不阻止进程退出）
const shareTokenCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [tok, p] of shareStore) {
    if (now > p.expiresAt) shareStore.delete(tok);
  }
}, 60 * 60 * 1000);
shareTokenCleanupTimer.unref();

/** 注册分享端点（POST 存 / GET 取） */
export function registerShareRoutes(fastify: FastifyInstance): void {
  // POST /api/share — 插件抓完数据后调，存 payload，返回 token + 分享链接
  fastify.post('/api/share', async (request, reply) => {
    const body = (request.body || {}) as {
      workflowId?: string;
      overrides?: Record<string, Record<string, unknown>>;
      summary?: Record<string, unknown>;
    };
    if (!body.workflowId || !body.overrides) {
      return reply.status(400).send({ ok: false, error: '需要 workflowId + overrides' });
    }
    const token = genShareToken();
    const payload: SharePayload = {
      token,
      workflowId: body.workflowId,
      overrides: body.overrides,
      summary: body.summary || {},
      createdAt: Date.now(),
      expiresAt: Date.now() + SHARE_TTL_MS,
    };
    shareStore.set(token, payload);
    console.log(`[Share] 新分享 token=${token} workflow=${body.workflowId} keys=${Object.keys(body.overrides).join(',')}`);
    // 返回完整链接（含 API_BASE），插件直接展示给卖家复制。
    // 修：shareLink 固定用 4000 服务自身地址，不用 request.headers.origin
    // （Chrome 扩展调 4000 时 origin 是 chrome-extension://xxx，拼出来的链接在 5173 里打不开）
    // 用 localhost 而非 127.0.0.1：Chrome 扩展 MV3 对 http://127.0.0.1 有混合内容限制，
    // 但对 http://localhost 有豁免，所以扩展里 fetch localhost:4000 能通，fetch 127.0.0.1:4000 不行
    const base = `http://localhost:4000`;
    return {
      ok: true,
      token,
      shareLink: `${base}/share/${token}`,
      expiresAt: payload.expiresAt,
    };
  });

  // GET /api/share/:token — 画布粘贴 token/链接 时取 payload
  fastify.get('/api/share/:token', async (request, reply) => {
    const { token } = request.params as { token: string };
    // 兼容：卖家粘进来的是完整链接也支持（去掉 /share/ 前后缀）
    const raw = token.trim();
    const cleanTok = raw.includes('/share/') ? raw.split('/share/').pop()! : raw;
    const p = shareStore.get(cleanTok);
    if (!p) {
      return reply.status(404).send({ ok: false, error: '分享不存在或已过期（24h 有效，服务重启即失效）' });
    }
    if (Date.now() > p.expiresAt) {
      shareStore.delete(cleanTok);
      return reply.status(410).send({ ok: false, error: '分享已过期，请重新抓取' });
    }
    return {
      ok: true,
      workflowId: p.workflowId,
      overrides: p.overrides,
      summary: p.summary,
      token: cleanTok,
      expiresAt: p.expiresAt,
    };
  });
}





