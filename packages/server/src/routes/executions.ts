import type { FastifyInstance } from "fastify";
import { FileSystemStore } from "../storage/FileSystemStore.ts";
import { SqliteWorkflowStore } from "../storage/SqliteWorkflowStore.ts";
import { OptimizationNode, NodeRegistry, WorkflowEngine, WorkflowContext, ExecutionStatus, zipStore } from "pinxiang-core";
import type { ExecutionRecord } from "../storage/ExecutionStore.ts";
import { ExecutionStore } from "../storage/ExecutionStore.ts";
import { registerAllNodeTypes } from "./node-registration.ts";
import { localizeBatchImages, GENERATED_ROOT } from "../storage/GeneratedImageCache.ts";
import { Buffer } from "node:buffer";
import * as fs from "node:fs";
import * as path from "node:path";

// Workflow storage interface (兼容 FileSystemStore 和 SqliteWorkflowStore)
type WorkflowStoreLike = { load(id: string): any };

/**
 * P5: 出图后把结果集里的远程生成图 URL 本地化（缓存到 /generated 静态目录），
 * 让前端结果墙 <img> 走本地回环，不再一张张拉 Agnes 云端 CDN（实测国内 7~17s/张）。
 * 失败不影响主流程：保留原 URL。
 */
async function _localizeResultImages(result: any): Promise<void> {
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
    console.warn("[Executions] 图片本地化失败（不影响主流程）:", e instanceof Error ? e.message : e);
  }
}

/**
 * 执行查询路由（增强版）
 *
 * GET    /api/executions                  — 列出所有执行
 * GET    /api/executions/history          — 分页历史列表（去重，仅摘要）
 * GET    /api/executions/:id              — 查询指定执行详情
 * GET    /api/executions?workflowId=X     — 按工作流过滤
 * POST   /api/executions/resume           — 恢复暂停的工作流
 * POST   /api/executions/:id/cancel       — 取消执行
 * POST   /api/executions/:id/retry        — 重试（重新执行整个工作流）
 * POST   /api/executions/:id/regenerate   — 重新生成（部分重执行）
 * GET    /api/executions/:id/generation-history — 获取生成历史
 * DELETE /api/executions/:id              — 删除执行记录
 */

export async function registerExecutionRoutes(
  fastify: FastifyInstance,
  execStore: ExecutionStore,
  atm?: any,
  atmStore?: any,
  workflowStore?: WorkflowStoreLike,
): Promise<void> {
  // 工作流存储：优先用注入的 store（SQLite 模式），兜底 FileSystemStore
  const getWfStore = (): WorkflowStoreLike => workflowStore ?? new FileSystemStore(process.env.STORAGE_DIR ?? "./data/workflows");
  // 列出所有执行（支持 workflowId 过滤）
  fastify.get<{ Querystring: { workflowId?: string } }>(
    "/api/executions",
    {
      preHandler: async (req, reply) => {
        const query = req.query;
        if (query.workflowId) {
          const records = execStore.listByWorkflow(query.workflowId);
          reply.send(records.map(toExecResponse));
          return;
        }
      },
    },
    async (req, reply) => {
      return execStore.list().map(toExecResponse);
    },
  );

  // 分页历史列表（只返回摘要，不含完整 nodeResults）
  fastify.get<{ Querystring: { workflowId?: string; limit?: string; offset?: string } }>(
    "/api/executions/history",
    async (req, reply) => {
      const limit = Math.min(parseInt((req.query as any).limit ?? "20", 10) || 20, 100);
      const offset = parseInt((req.query as any).offset ?? "0", 10) || 0;
      const all = execStore.list();
      const filtered = (req.query as any).workflowId
        ? all.filter((r) => r.workflowId === (req.query as any).workflowId)
        : all;
      const total = filtered.length;
      const page = filtered.slice(offset, offset + limit);
      reply.send({
        data: page.map(toHistorySummary),
        total,
        limit,
        offset,
      });
    },
  );

  // 查询单个执行
  fastify.get<{ Params: { id: string } }>(
    "/api/executions/:id",
    async (req, reply) => {
      const record = execStore.get(req.params.id);
      if (!record) {
        throw Object.assign(new Error("执行记录不存在"), { statusCode: 404 });
      }
      return toExecResponse(record);
    },
  );

  // 取消执行
  fastify.post<{ Params: { id: string } }>(
    "/api/executions/:id/cancel",
    async (req, reply) => {
      const record = execStore.get(req.params.id);
      if (!record) {
        throw Object.assign(new Error("执行记录不存在"), { statusCode: 404 });
      }
      if (record.status !== ExecutionStatus.PENDING && record.status !== ExecutionStatus.RUNNING) {
        throw Object.assign(new Error("只有 pending/running 状态才能取消"), { statusCode: 400 });
      }
      execStore.cancel(req.params.id);
      // Also cancel associated async tasks
      if (atm) {
        atm.cancelByExecution(req.params.id);
        if (atmStore) atmStore.persistAll();
      }
      return { success: true, executionId: req.params.id, status: ExecutionStatus.CANCELLED };
    },
  );

  // 恢复暂停的工作流
  fastify.post("/api/executions/resume", async (req, reply) => {
    const { executionId, inputKey, value } = req.body as {
      executionId: string;
      inputKey: string;
      value: unknown;
    };
    if (!executionId || !inputKey) {
      throw Object.assign(new Error("executionId and inputKey are required"), { statusCode: 400 });
    }
    const record = execStore.get(executionId);
    if (!record) {
      throw Object.assign(new Error("Execution not found"), { statusCode: 404 });
    }
    const { HumanInputNode, WorkflowContext } = await import("pinxiang-core");
    const ctx = new WorkflowContext(record.workflowId, record.taskId);
    ctx.pendingInputs.set(inputKey, value);
    HumanInputNode.resolvePause(ctx, inputKey, value);
    reply.send({ success: true, executionId, inputKey, value });
  });

  // 重试（重新执行整个工作流）
  fastify.post<{ Params: { id: string } }>(
    "/api/executions/:id/retry",
    async (req, reply) => {
      const record = execStore.get(req.params.id);
      if (!record) {
        throw Object.assign(new Error("执行记录不存在"), { statusCode: 404 });
      }
      if (record.status === ExecutionStatus.RUNNING) {
        throw Object.assign(new Error("执行正在进行中"), { statusCode: 400 });
      }

      // P1-7: 统一节点注册
      registerAllNodeTypes();
      const registry = NodeRegistry.getInstance();
      const wfStore = getWfStore();
      const workflow = wfStore.load(record.workflowId);
      if (!workflow) {
        throw Object.assign(new Error("工作流不存在"), { statusCode: 404 });
      }

      const newRecord = execStore.create(record.workflowId, record.taskId, record.userId);

      const engine = new WorkflowEngine(registry);
      const result = await engine.execute(workflow);
      // P5: 远程生成图本地化（缓存到 /generated，结果墙秒开；失败不阻塞）
      await _localizeResultImages(result);

      execStore.update(newRecord.executionId, (rec) => {
        rec.nodeIdStates = result.workflowState.nodeIdStates;
        rec.nodeResults = result.nodeResults;
        rec.errors = result.errors;
        rec.status = result.workflowState.status as ExecutionStatus;
        rec.completedAt = Date.now();
        rec.durationMs = result.workflowState.completedAt ? result.workflowState.completedAt - rec.startedAt : undefined;
        rec.progress = 100;
      });
      execStore.saveContext(newRecord.executionId, (result as any).workflowContext?.serialize() || {});

      reply.send({
        success: result.success,
        executionId: newRecord.executionId,
        previousExecutionId: req.params.id,
        results: Object.fromEntries(result.nodeResults),
        errors: result.errors,
      });
    },
  );

  // 重新生成（从指定节点开始部分重执行）
  fastify.post<{ Params: { id: string } }>(
    "/api/executions/:id/regenerate",
    async (req, reply) => {
      const { startNodeId, overrides, clearDownstream = true } = req.body as {
        startNodeId: string;
        overrides?: Record<string, Record<string, unknown>>;
        clearDownstream?: boolean;
      };
      if (!startNodeId) {
        throw Object.assign(new Error("startNodeId is required"), { statusCode: 400 });
      }
      const record = execStore.get(req.params.id);
      if (!record) {
        throw Object.assign(new Error("执行记录不存在"), { statusCode: 404 });
      }
      if (record.status !== ExecutionStatus.SUCCESS && record.status !== ExecutionStatus.ERROR) {
        throw Object.assign(new Error("只有已完成或失败的任务才能重新生成"), { statusCode: 400 });
      }

      // P1-7: 统一节点注册
      registerAllNodeTypes();
      const registry = NodeRegistry.getInstance();
      const wfStore = getWfStore();
      const workflow = wfStore.load(record.workflowId);
      if (!workflow) {
        throw Object.assign(new Error("工作流不存在"), { statusCode: 404 });
      }

      // Restore WorkflowContext from database or create from record
      const savedContext = execStore.getContext(req.params.id);
      const workflowContext = new WorkflowContext(record.workflowId, record.taskId);
      if (savedContext) {
        // Restore generation history, prompt history, params history
        if (savedContext.generationResults) workflowContext.generationResults = savedContext.generationResults as any;
        if (savedContext.generationVersions) workflowContext.generationVersions = savedContext.generationVersions as any;
        if (savedContext.promptHistory) workflowContext.promptHistory = savedContext.promptHistory as any;
        if (savedContext.paramsHistory) workflowContext.paramsHistory = savedContext.paramsHistory as any;
        if (savedContext.feedbacks) workflowContext.feedbacks = savedContext.feedbacks as any;
      }

      const result: any = {
        success: record.status === ExecutionStatus.SUCCESS,
        workflowState: {
          workflowId: record.workflowId,
          status: record.status,
          nodeIdStates: new Map(Object.entries(record.nodeIdStates)),
          startedAt: record.startedAt,
          results: new Map(),
        },
        nodeResults: new Map(Object.entries(record.nodeResults).map(([k, v]) => [k, new Map(Object.entries(v))])),
        errors: record.errors || [],
      };
      (result as any).workflowContext = workflowContext;



      const engine = new WorkflowEngine(registry);
      const newResult = await engine.partialExecute(workflow, result, {
        startNodeId,
        overrides,
        clearDownstream,
      });
      // P5: 重跑出的新图本地化
      await _localizeResultImages(newResult);

      execStore.update(req.params.id, (rec) => {
        rec.status = newResult.success ? ExecutionStatus.SUCCESS : ExecutionStatus.ERROR;
        rec.completedAt = Date.now();
        rec.durationMs = rec.completedAt! - rec.startedAt;
        rec.nodeIdStates = newResult.workflowState.nodeIdStates;
        rec.nodeResults = newResult.nodeResults;
        rec.errors = newResult.errors;
        rec.progress = 100;
      });
      execStore.saveContext(req.params.id, workflowContext.serialize());
      execStore.saveContext(req.params.id, {});

      reply.send({
        success: newResult.success,
        executionId: req.params.id,
        startNodeId,
        results: Object.fromEntries(newResult.nodeResults),
        errors: newResult.errors,
      });
    },
  );

  // ── P3.1 打包 zip：下载指定 batch_image 节点的所有成功图片 ──
  // 按平台槽位顺序命名（01_slot0_xxx.jpg ... 09_slot8_xxx.jpg），带 KB 大小
  fastify.get<{ Params: { id: string } }>(
    "/api/executions/:id/zip",
    async (req, reply) => {
      const { nodeId } = req.query as { nodeId?: string };
      if (!nodeId) {
        throw Object.assign(new Error("nodeId 参数必填（batch_image 节点 ID）"), { statusCode: 400 });
      }
      const reqId = req.params.id;
      let record = execStore.get(reqId);
      // 前端可能传 8 位短 id（lastExecutionId 截断/历史 tab 回显），按前缀匹配完整 executionId
      if (!record && reqId.length < 32) {
        const all = execStore.list();
        const hit = all.find((r) => r.executionId && r.executionId.startsWith(reqId));
        record = hit ?? null;
      }
      if (!record) {
        // 短 id 前缀没匹配到，报错（前端可据此提示刷新）
        throw Object.assign(new Error("执行记录不存在（id 过短或未匹配）"), { statusCode: 404 });
      }
      // 读取该节点的结果
      let resultVal: any;
      if (record.nodeResults instanceof Map) {
        const inner = record.nodeResults.get(nodeId);
        if (inner instanceof Map) {
          const nr = inner.get("result");
          resultVal = (nr as any)?.value;
        } else if (inner) {
          resultVal = (inner as any)?.["result"]?.value;
        }
      } else if (record.nodeResults) {
        const inner = (record.nodeResults as any)[nodeId];
        resultVal = inner?.["result"]?.value;
      }
      // 若指定 nodeId 没图，回退到该 execution 里任意含图节点（n7 常被截断成 n7i 等）
      if (!Array.isArray(resultVal?.images) || resultVal.images.filter((im: any) => im.status === "ok" && im.url).length === 0) {
        console.warn(`[zip] ${reqId} 的 ${nodeId} 无 ok 图，回退扫描其他节点`);
        const candidates: any[] = [];
        if (record.nodeResults instanceof Map) {
          for (const inner of record.nodeResults.values()) {
            if (inner instanceof Map) candidates.push(inner.get("result")?.value);
          }
        } else if (record.nodeResults) {
          for (const inner of Object.values(record.nodeResults as any)) candidates.push(inner?.["result"]?.value);
        }
        for (const v of candidates) {
          const imgs = Array.isArray(v?.images) ? v.images.filter((im: any) => im.status === "ok" && im.url) : [];
          if (imgs.length > 0) { resultVal = v; break; }
        }
      }
      const images: Array<{ slot: number; url: string; status: string; name?: string }> = Array.isArray(resultVal?.images)
        ? resultVal.images.filter((im: any) => im.status === "ok" && im.url)
        : [];
      if (images.length === 0) {
        console.warn(`[zip] ${record.executionId} nodeId=${nodeId} 无任何可下载图片（总图数=${Array.isArray(resultVal?.images) ? resultVal.images.length : 0}）`);
        throw Object.assign(new Error("该节点没有可下载的图片"), { statusCode: 404 });
      }
      // 按 slot 排序（平台顺序）
      images.sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));

      // ②修复：先本地化远程图（4并发批下载，命中缓存秒级），再打包。
      // 原来直接逐张串行 fetch 远程 CDN（国内 agnes CDN 5s+/张）→ 整包 108s → 前端"一直打包中"
      await localizeBatchImages(images as Array<Record<string, unknown>>);

      // 下载图片并打包（按平台槽位顺序，文件名：01_slot0_xxx.jpg）
      // 本地 /generated 缓存 → 直接 readFileSync 读文件（不绕 fetch 自调用，省 1 次 HTTP）；
      // 远程 URL 兜底 → 并发下载（原来串行 for await 改 Promise.all，单张 30s 超时）
      const downloadOne = async (im: { slot: number; url: string; status: string }) => {
        try {
          let buf: Buffer;
          if (/^\/generated\//.test(im.url)) {
            // 本地缓存文件：/generated/full/xxx → GENERATED_ROOT/full/xxx
            const rel = im.url.replace(/^\/generated\//, "");
            const localPath = path.join(GENERATED_ROOT, ...rel.split("/"));
            if (fs.existsSync(localPath)) {
              buf = fs.readFileSync(localPath);
            } else {
              buf = Buffer.from(await (await fetch(`http://127.0.0.1:4000${im.url}`)).arrayBuffer());
            }
          } else {
            const resp = await fetch(im.url, { signal: AbortSignal.timeout(30_000) });
            if (!resp.ok) return null;
            buf = Buffer.from(await resp.arrayBuffer());
          }
          const slotNum = String((im.slot ?? 0) + 1).padStart(2, "0");
          const ext = (im.url.match(/\.(jpg|jpeg|png|webp)$/i)?.[1] || "jpg").toLowerCase();
          return { name: `${slotNum}_slot${im.slot}.${ext}`, data: buf } as { name: string; data: Buffer };
        } catch {
          return null; // 单张失败不阻断整包
        }
      };
      const results = await Promise.all(images.map(downloadOne));
      const entries: Array<{ name: string; data: Buffer }> = results.filter(Boolean) as Array<{ name: string; data: Buffer }>;
      if (entries.length === 0) {
        throw Object.assign(new Error("图片下载失败"), { statusCode: 502 });
      }
      const zip = zipStore(entries);
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const zipName = `batch_${dateStr}_${record.workflowId.slice(0, 8)}_${record.executionId.slice(0, 8)}.zip`;
      reply.header("Content-Type", "application/zip");
      reply.header("Content-Disposition", `attachment; filename="${zipName}"`);
      reply.header("Content-Length", String(zip.length));
      return reply.send(zip);
    },
  );

// ── P2.2 单张重试（结果墙"重试这张"按钮后端接口）──
  // 指定 batch_image 节点 + 要重出的 slot，只重跑这些 slot（旧图保留），不整批重跑
  fastify.post<{ Params: { id: string } }>(
    "/api/executions/:id/retry-image",
    async (req, reply) => {
      const { nodeId, slots, reason } = req.body as {
        nodeId?: string;
        slots?: number[];
        reason?: "failed" | "drift" | "manual";
      };
      if (!nodeId || !Array.isArray(slots) || slots.length === 0) {
        throw Object.assign(new Error("nodeId 和 slots（要重出的槽位号数组）必填"), { statusCode: 400 });
      }
      const record = execStore.get(req.params.id);
      if (!record) {
        throw Object.assign(new Error("执行记录不存在"), { statusCode: 404 });
      }
      if (record.status === ExecutionStatus.RUNNING || record.status === ExecutionStatus.PENDING) {
        throw Object.assign(new Error("执行进行中，不能单张重试"), { statusCode: 400 });
      }

      // P1-7: 统一节点注册
      registerAllNodeTypes();
      const registry = NodeRegistry.getInstance();
      const wfStore = getWfStore();
      const workflow = wfStore.load(record.workflowId);
      if (!workflow) {
        throw Object.assign(new Error("工作流不存在"), { statusCode: 404 });
      }

      // 从记录里取该 batch_image 节点的旧结果（保留旧图）
      // record.nodeResults 可能是 Map<nodeId, Map<portId, NodeResult>>（SQLite 反序列化）
      // 也可能是普通对象（内存 store），做兼容读取
      let prevImages: Array<{ slot: number; url: string; status: string; name?: string; drift?: boolean; consistency?: any }> = [];
      let prevResults: any;
      if (record.nodeResults instanceof Map) {
        prevResults = record.nodeResults.get(nodeId);
      } else if (record.nodeResults) {
        prevResults = record.nodeResults[nodeId];
      }
      if (prevResults) {
        // 内层可能是 Map<portId, NodeResult> 或普通对象
        let resultVal: any;
        if (prevResults instanceof Map) {
          resultVal = prevResults.get("result")?.value;
        } else {
          resultVal = prevResults?.["result"]?.value;
        }
        if (Array.isArray(resultVal?.images)) {
          resultVal.images.forEach((im: any, i: number) => {
            if (im?.url) prevImages.push({ slot: typeof im.slot === "number" ? im.slot : i, url: String(im.url), status: String(im.status ?? "ok"), name: im.name, drift: im.drift, consistency: im.consistency });
          });
        }
      }
      // 旧图里没找到（例如该节点上次全失败）也没关系——只重出指定 slot，旧图留空

      // 构造 overrides：retrySlots + previousImages（JSON 字符串注入）
      const overrides: Record<string, Record<string, unknown>> = {
        [nodeId]: {
          retrySlots: slots.map(String).join(","),
          previousImages: JSON.stringify(prevImages),
        },
      };

      // 从该 batch_image 节点开始部分重跑（下游 result_wall 跟着重算）
      const savedContext = execStore.getContext(req.params.id);
      const workflowContext = new WorkflowContext(record.workflowId, record.taskId);
      if (savedContext) {
        if (savedContext.generationResults) workflowContext.generationResults = savedContext.generationResults as any;
        if (savedContext.generationVersions) workflowContext.generationVersions = savedContext.generationVersions as any;
        if (savedContext.promptHistory) workflowContext.promptHistory = savedContext.promptHistory as any;
        if (savedContext.paramsHistory) workflowContext.paramsHistory = savedContext.paramsHistory as any;
        if (savedContext.feedbacks) workflowContext.feedbacks = savedContext.feedbacks as any;
      }
      // 构造 previous：统一转为 Map 嵌套 Map（供 partialExecute 内部 .get() 使用）
      const toMapNested = (nr: any): Map<string, Map<string, any>> => {
        if (!nr) return new Map();
        const outer = new Map<string, Map<string, any>>();
        const entries: [string, any][] = nr instanceof Map ? Array.from(nr.entries()) : Object.entries(nr);
        for (const [k, v] of entries) {
          const inner = new Map<string, any>();
          const subEntries: [string, any][] = v instanceof Map ? Array.from(v.entries()) : Object.entries(v || {});
          for (const [pk, pv] of subEntries) inner.set(pk, pv);
          outer.set(k, inner);
        }
        return outer;
      };
      const previous: any = {
        success: record.status === ExecutionStatus.SUCCESS,
        workflowState: {
          workflowId: record.workflowId,
          status: record.status,
          // record.nodeIdStates 是 Record<string, NodeExecutionState>，值不是 Map，直接转平 Map
          nodeIdStates: new Map(Object.entries(record.nodeIdStates || {})),
          startedAt: record.startedAt,
          results: new Map(),
        },
        // record.nodeResults 是 Map<nodeId, Map<portId, NodeResult>>（SQLite 反序列化时已重建）
        // 直接用，不要再 Object.entries（那会丢 Map 结构）
        nodeResults: record.nodeResults instanceof Map ? record.nodeResults : toMapNested(record.nodeResults),
        errors: record.errors || [],
      };
      (previous as any).workflowContext = workflowContext;

      const engine = new WorkflowEngine(registry);
      const newResult = await engine.partialExecute(workflow, previous, {
        startNodeId: nodeId,
        overrides,
        clearDownstream: true,
      });
      // P5: 单张重出的新图本地化
      await _localizeResultImages(newResult);

      execStore.update(req.params.id, (rec) => {
        rec.status = newResult.success ? ExecutionStatus.SUCCESS : ExecutionStatus.ERROR;
        rec.completedAt = Date.now();
        rec.durationMs = rec.completedAt! - rec.startedAt;
        rec.nodeIdStates = newResult.workflowState.nodeIdStates;
        rec.nodeResults = newResult.nodeResults;
        rec.errors = newResult.errors;
        rec.progress = 100;
      });
      execStore.saveContext(req.params.id, workflowContext.serialize());

      // 取重跑后的新结果返回给前端（结果墙回填）
      const newResultVal: any = newResult.nodeResults.get(nodeId)?.get("result")?.value;
      reply.send({
        success: newResult.success,
        executionId: req.params.id,
        nodeId,
        slots: slots,
        reason: reason || "manual",
        prevImageCount: prevImages.length,
        images: newResultVal?.images || [],
        errors: newResult.errors,
      });
    },
  );

  // 获取生成历史
  fastify.get<{ Params: { id: string } }>(
    "/api/executions/:id/generation-history",
    async (req, reply) => {
      const page = Math.max(1, parseInt((req.query as any).page ?? "1", 10));
      const limit = Math.min(50, Math.max(1, parseInt((req.query as any).limit ?? "20", 10)));
      const record = execStore.get(req.params.id);
      if (!record) {
        throw Object.assign(new Error("执行记录不存在"), { statusCode: 404 });
      }

      const generations: Array<{
        nodeId: string;
        portId: string;
        type: string;
        url?: string;
        prompt?: string;
        modelId?: string;
        modelEchoed?: string;
        echoSource?: "response" | "requested" | "mock";
        mock?: boolean;
        durationMs?: number;
        createdAt: number;
      }> = [];
      for (const [nodeId, results] of record.nodeResults) {
        for (const [portId, result] of results) {
          const t = String((result as { type?: unknown }).type ?? "");
          if (t === "RESULT" || t === "IMAGE" || t === "VIDEO") {
            const metadata = (result as any).metadata || {};
            const value = (result as any).value || {};
            generations.push({
              nodeId,
              portId,
              type: result.type,
              url: value.url,
              prompt: value.prompt,
              modelId: metadata.modelId,
              modelEchoed: metadata.modelEchoed,
              echoSource: metadata.echoSource,
              mock: metadata.mock,
              durationMs: metadata.durationMs,
              createdAt: record.startedAt,
            });
          }
        }
      }
      
      // Sort by createdAt desc
      generations.sort((a, b) => b.createdAt - a.createdAt);
      
      // Paginate
      const total = generations.length;
      const startIndex = (page - 1) * limit;
      const pagedGenerations = generations.slice(startIndex, startIndex + limit);
      
      reply.send({
        executionId: req.params.id,
        workflowId: record.workflowId,
        taskId: record.taskId,
        generations,
        total: generations.length,
      });
    },
  );

  // 删除执行记录
  fastify.delete<{ Params: { id: string } }>(
    "/api/executions/:id",
    async (req, reply) => {
      const deleted = execStore.delete(req.params.id);
      if (!deleted) {
        throw Object.assign(new Error("执行记录不存在"), { statusCode: 404 });
      }
      reply.code(204).send();
    },
  );
}

/** 将内部记录转换为完整 API 响应格式 */
function toExecResponse(record: ExecutionRecord) {
  const nodeIdStatesObj: Record<
    string,
    { nodeId: string; status: string; startedAt?: number; completedAt?: number; error?: string }
  > = {};
  for (const [nodeId, state] of record.nodeIdStates) {
    nodeIdStatesObj[nodeId] = {
      nodeId: state.nodeId,
      status: state.status,
      startedAt: state.startedAt,
      completedAt: state.completedAt,
      error: state.error,
    };
  }

  const nodeResultsObj: Record<
    string,
    Record<string, { portId: string; type: string; value: unknown; metadata?: Record<string, unknown> }>
  > = {};
  for (const [nodeId, results] of record.nodeResults) {
    nodeResultsObj[nodeId] = {};
    for (const [portId, result] of results) {
      nodeResultsObj[nodeId][portId] = result;
    }
  }

  return {
    executionId: record.executionId,
    workflowId: record.workflowId,
    userId: record.userId,
    taskId: record.taskId,
    status: record.status,
    progress: record.progress,
    startedAt: record.startedAt,
    completedAt: record.completedAt,
    durationMs: record.durationMs,
    logs: record.logs,
    errors: record.errors,
    nodeIdStates: nodeIdStatesObj,
    nodeResults: nodeResultsObj,
  };
}

/** 转换为精简历史摘要（不含 nodeResults 等大数据） */
function toHistorySummary(record: ExecutionRecord) {
  return {
    executionId: record.executionId,
    workflowId: record.workflowId,
    userId: record.userId,
    taskId: record.taskId,
    status: record.status,
    progress: record.progress,
    startedAt: record.startedAt,
    completedAt: record.completedAt,
    durationMs: record.durationMs,
    errorMessage: record.nodeIdStates.size > 0
      ? Array.from(record.nodeIdStates.values()).find((s) => s.error)?.error
      : undefined,
    nodeCount: record.nodeIdStates.size,
    completedNodeCount: Array.from(record.nodeIdStates.values()).filter(
      (s) => s.status === ExecutionStatus.SUCCESS || s.status === ExecutionStatus.ERROR,
    ).length,
  };
}
