import Fastify from "fastify";
import { runStartupMaintenance } from "./maintenance.ts";

import fastifyCors from "@fastify/cors";

import fastifyStatic from "@fastify/static";

import dotenv from "dotenv";
import { DatabaseSync } from "node:sqlite";

import path from "path";

import fs from "fs";

import { fileURLToPath } from "url";

import {

  NodeRegistry,

  StartNode,

  ProcessNode,

  OutputNode,

  WorkflowEngine,

  AgnesImageNode,

  AgnesVideoNode,

  HumanInputNode,

  ApiExecuteNode,

  MaterialInputNode,

  PromptNode,

  OptimizationNode,

  TTSENode,

  // ===== P0/P1/P2  =====

  FirstLastFrameNode,

  CharacterReferenceNode,

  VideoContinuationNode,

  MultiShotNode,

  SubtitleNode,

  MotionControlNode,

  CameraControlNode,

  BackgroundRemoveNode,

  ImageBgRemoveNode,

  BatchImageNode,
  ImageBatchGenNode,
  ResultWallNode,
  PromptReceiverGroupNode,

  SellPointTierNode,
  PromptAllocNode,
  PromptReceiverNode,
  PromptExpandNode,
  ProductIdentityNode,
  SkuCrawlerNode,

  ReframeNode,

  UpscaleNode,

  ColorMatchNode,

  StyleTransferNode,

  LipSyncNode,

  RetryNode,

  RateLimitQueueNode,

  SubWorkflowNode,

  ThumbnailExtractNode,

  BGMNode,

  ExportPlatformNode,

  PromptTemplateNode,

  QualityScoreNode,

  AssetManagerNode,

  WatermarkNode,

  ScriptImportNode,

  ProviderQuotaNode,

  AutoDirectorNode,

  AsyncTaskManager,

  AgnesVideoWorker,

  ExecutionStatus,

  type IAssetStorage,

  ProviderRegistry,

  AgnesProvider,

  QwenProvider,

  QwenImageProvider,


  ViduProvider,

  HailuoProvider,

  SeedanceProvider,

  FluxProvider,

  MultiImageProvider,

  GPTImageProvider,

  LumaProvider,

  RunwayProvider,

  WanProvider,

  SeedreamProvider,

  LocalMockProvider,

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

  SEEDREAM_MODELS,

} from "pinxiang-core";

import { ConfigProvider, PROVIDER_CATALOG } from "pinxiang-core";

// ?.env

const __filename = fileURLToPath(import.meta.url);

const __dirname = path.dirname(__filename);

const projectRoot = path.resolve(__dirname, "..", "..", "..");  // packages/api-server/src -> project root
dotenv.config({ path: path.join(projectRoot, ".env") });

// also load cwd .env
dotenv.config({ path: path.resolve(process.cwd(), ".env"), override: false });


import {

  FileSystemStore,

  ExecutionStore,

  AssetStorage,

  SQLiteDatabase,

  createDatabase,

  SqliteAssetStorage,

  SqliteWorkflowStore,

  ProviderConfigStore,

} from "./storage/index.ts";

import { EventBus } from "./websocket/EventBus.ts";

import { registerWorkflowRoutes, resumeAsyncWorkflow, registerShareRoutes } from "./routes/workflows.ts";

import { registerExecutionRoutes } from "./routes/executions.ts";

import { registerTaskRoutes } from "./routes/tasks.ts";

import { registerAssetRoutes } from "./routes/assets.ts";

import { ensureProvidersRegistered } from "./routes/node-registration.ts";

import { registerWebhookRoutes } from "./routes/webhooks.ts";

import { registerSchedulerRoutes } from "./routes/scheduler.ts";

import { registerVersioningRoutes } from "./routes/versioning.ts";

import { registerABTestRoutes } from "./routes/ab-test.ts";

import { registerAssetLibraryRoutes } from "./routes/asset-library.ts";

import { registerMediaSearchRoutes } from "./routes/media-search.ts";

import { clearAllSellpointCache, setSellpointCacheWriteDisabled } from "pinxiang-core";

import { AsyncTaskStore } from "./storage/AsyncTaskStore.ts";

import { GENERATED_ROOT, isGeneratedFile } from "./storage/GeneratedImageCache.ts";

import { getTaskQueue, TaskQueueManager } from "./queue/TaskQueue.ts";


/**
 * 品相 API Server
 *
 * 默认监听 4000 端口，GET /health 用于探活。
 * 对外协议：REST + WebSocket（/ws 推送执行进度与逐张出图回调）。
 *
 * 环境变量：
 *   PORT         监听端口，默认 4000
 *   DB_PATH      SQLite 库路径，默认 <项目根>/data/db.sqlite
 *   ASSETS_DIR   素材库目录，默认 <项目根>/data/assets
 *   STORAGE_DIR  工作流 JSON 目录，默认 <项目根>/data/workflows
 *   USE_SQLITE   设为 "false" 时退回 JSON 存储
 *   API_TOKEN    非空时校验请求头令牌
 *
 * 模型凭据（按需配置，缺失时对应 Provider 不可用）：
 *   AGNES_API_KEY / AGNES_ENDPOINT / USE_REAL_AGNES_API
 *   VIDU_API_KEY / HAILUO_API_KEY / KLING_ACCESS_KEY / KLING_SECRET_KEY
 */


const PORT = parseInt(process.env.PORT ?? "4000", 10);

// packages/api-server/src ?

const SERVER_ROOT = path.resolve(__dirname, "..", "..", "..");

const PROJECT_ROOT = SERVER_ROOT;

const STORAGE_DIR = process.env.STORAGE_DIR ?? path.resolve(PROJECT_ROOT, "data", "workflows");

const ASSETS_DIR = process.env.ASSETS_DIR ?? path.resolve(PROJECT_ROOT, "data", "assets");

const DB_PATH = process.env.DB_PATH ?? path.resolve(PROJECT_ROOT, "data", "db.sqlite");

const USE_SQLITE = process.env.USE_SQLITE !== "false";

const API_TOKEN = process.env.API_TOKEN ?? "";


async function main() {

  // 启动时统一注册所有节点类型 + Provider + 模型（让 /api/nodes 立即可用）
  const nodeReg = NodeRegistry.getInstance();
  const nodeDefs: [string, typeof StartNode][] = [
    ["start", StartNode], ["process", ProcessNode], ["output", OutputNode],
    ["human_input", HumanInputNode], ["material_input", MaterialInputNode],
    ["image_gen", AgnesImageNode], ["video_gen", AgnesVideoNode],
    ["universal_image", AgnesImageNode], ["prompt", PromptNode], ["tts", TTSENode],
    // 电商一体化 8 节点
    ["image_bg_remove", ImageBgRemoveNode], ["batch_image", BatchImageNode],
    ["image_batch_gen", ImageBatchGenNode], ["result_wall", ResultWallNode],
    ["sellpoint_tier", SellPointTierNode], ["prompt_alloc", PromptAllocNode],
    ["prompt_receiver", PromptReceiverNode], ["prompt_expand", PromptExpandNode],
    ["product_identity", ProductIdentityNode],
    ["sku_crawler", SkuCrawlerNode],
    // 视频/辅助链
    ["first_last_frame", FirstLastFrameNode], ["character_reference", CharacterReferenceNode],
    ["video_continuation", VideoContinuationNode], ["multi_shot", MultiShotNode],
    ["subtitle", SubtitleNode], ["motion_control", MotionControlNode],
    ["camera_control", CameraControlNode], ["background_remove", BackgroundRemoveNode],
    ["reframe", ReframeNode], ["upscale", UpscaleNode], ["color_match", ColorMatchNode],
    ["style_transfer", StyleTransferNode], ["lip_sync", LipSyncNode], ["retry", RetryNode],
    ["rate_limit_queue", RateLimitQueueNode], ["sub_workflow", SubWorkflowNode],
    ["thumbnail_extract", ThumbnailExtractNode], ["bgm", BGMNode],
    ["export_platform", ExportPlatformNode], ["prompt_template", PromptTemplateNode],
    ["quality_score", QualityScoreNode], ["asset_manager", AssetManagerNode],
    ["watermark", WatermarkNode], ["script_import", ScriptImportNode],
    ["provider_quota", ProviderQuotaNode], ["auto_director", AutoDirectorNode],
  ];
  for (const [type, Ctor] of nodeDefs) {
    try { nodeReg.registerConstructor(type, Ctor); } catch { /* already */ }
  }

  // Provider + 模型：用幂等的 ensureProvidersRegistered（路由注册时也会调，不重复 throw）
  ensureProvidersRegistered();
  console.log(`[Init] Registered ${nodeReg.listTypes().length} node types, ${ProviderRegistry.getInstance().list().length} providers, ${ModelRegistry.getInstance().listAll().length} models`);

  const fastify = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? "info" },
    trustProxy: true,
    // 默认 1MB 太小：素材图会以 base64 内嵌进工作流，稍大一点的商品图就存不下
    bodyLimit: 64 * 1024 * 1024,
  });

  // 请求体超限时给出人话，而不是让连接被直接掐断
  fastify.setErrorHandler((error: any, request: any, reply: any) => {
    if (error?.code === "FST_ERR_CTP_BODY_TOO_LARGE" || reply.statusCode === 413) {
      reply.code(413).send({
        statusCode: 413,
        error: "请求内容过大",
        message: "内容超过 64MB 上限。图片请在画布内的素材节点重新选择（会自动压缩），或改用较小的文件。",
      });
      return;
    }
    const status = error?.statusCode && error.statusCode >= 400 ? error.statusCode : 500;
    if (status >= 500) request?.log?.error?.(error);
    reply.code(status).send({
      statusCode: status,
      error: error?.name || "Error",
      message: error?.message || "服务器内部错误",
    });
  });


  // CORS - 从环境变量读取允许的源，避免 origin: true 的安全风险
  // 额外允许 Chrome 扩展请求（origin 为 "null" 或 "chrome-extension://..."）
  // localhost 与 127.0.0.1 都放行——浏览器视二者为不同源，5173 用哪个访问都要能跨域下载
  const allowedOrigins = [
    ...(process.env.CORS_ORIGIN?.split(',').map(s => s.trim()) || ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3001', 'http://127.0.0.1:3001']),
    'null',
  ];
  await fastify.register(fastifyCors, {
    origin: (origin: any, cb: any) => {
      if (!origin) return cb(null, true);
      if (origin.startsWith('chrome-extension://')) return cb(null, true);
      if (allowedOrigins.includes(origin)) return cb(null, true);
      cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Allow empty body with Content-Type: application/json
  fastify.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) => {
    if (!body || body.length === 0) {
      done(null, {});
      return;
    }
    try {
      const parsed = JSON.parse(String(body));
      done(null, parsed);
    } catch (err) {
      err.statusCode = 400;
      done(err, undefined);
    }
  });


  // 

  // packages/api-server 


  const possibleUiDistPaths = [

    path.resolve(SERVER_ROOT, "packages", "ui", "dist"),  // 

    path.resolve(process.cwd(), "packages", "ui", "dist"),  // 

    path.resolve(process.cwd(), "..", "..", "packages", "ui", "dist"),  //  packages/api-server 

  ];

  const UI_DIST_DIR = possibleUiDistPaths.find(p => fs.existsSync(p)) ?? possibleUiDistPaths[0];

  if (fs.existsSync(UI_DIST_DIR)) {

    await fastify.register(fastifyStatic, {

      root: UI_DIST_DIR,

      prefix: "/",

      decorateReply: false,

    });

    console.log(`[Server] Serving frontend from: ${UI_DIST_DIR}`);

    // 本地生成的图片缓存（/generated/full 原图 + /generated/thumb 缩略图）：
    // 结果墙 <img> 直接走本地回环，替代 Agnes 云端 CDN（实测国内 7~17s/张）
    fs.mkdirSync(GENERATED_ROOT, { recursive: true });
    await fastify.register(fastifyStatic, {
      root: GENERATED_ROOT,
      prefix: "/generated",
      decorateReply: false,
    });
    console.log(`[Server] Serving generated-image cache from: ${GENERATED_ROOT}`);

    

    // SPA fallback -  API/WS  index.html

    fastify.setNotFoundHandler((req, reply) => {

      const reqPath = req.url.split("?")[0];

      // API ?WebSocket ?fallback

      if (reqPath.startsWith("/api") || reqPath.startsWith("/ws") || reqPath.startsWith("/generated") || reqPath === "/health") {

        reply.code(404).send({ error: "Not Found" });

      } else {

        // Fastify-compatible static file serving
        const indexPath = path.join(UI_DIST_DIR, "index.html");
        if (fs.existsSync(indexPath)) {
          reply.send(fs.createReadStream(indexPath));
        } else {
          reply.code(404).send({ error: "UI dist not found" });
        }

      }

    });

  } else {

    console.warn("[Server] UI dist directory not found, frontend will not be served");

  }


  // API  API_TOKEN
  if (API_TOKEN) {

    fastify.addHook("preHandler", async (request, reply) => {

      // 跳过 WebSocket 和公开端点
      const reqPath = request.url.split("?")[0];

      if (reqPath === "/health" || reqPath.startsWith("/ws") || reqPath.startsWith("/api/providers")) return;

      // 检查 Authorization header
      const auth = request.headers.authorization;

      if (auth === `Bearer ${API_TOKEN}`) return;

      reply.code(401).send({ error: "Unauthorized", message: "Invalid or missing API token" });

    });

    console.log("[Server] API authentication enabled (token required)");

  }


  // Async task manager
  const atm = new AsyncTaskManager();

  const atmStore = new AsyncTaskStore(atm);

  

  // Execution state store
  const execStore = new ExecutionStore();


  // SQLite persistence (if enabled)
  let sqliteDb: any  = null;

  if (USE_SQLITE) {

    try {

      // 首次启动 / 客户误删 data 目录时自动重建，避免"双击没反应又看不出原因"
      const dataRoot = path.dirname(DB_PATH);
      for (const dir of [
        dataRoot,
        STORAGE_DIR,
        path.join(STORAGE_DIR, "images"),
        ASSETS_DIR,
        path.join(ASSETS_DIR, "images"),
        path.join(dataRoot, "generated-images", "full"),
        path.join(dataRoot, "generated-images", "thumb"),
      ]) {
        try { fs.mkdirSync(dir, { recursive: true }); } catch { /* 建不了就让后面的报错去暴露 */ }
      }

      sqliteDb = await createDatabase({ dbPath: DB_PATH });

      execStore.setDatabase(sqliteDb);

      atmStore.setDatabase(sqliteDb);

      // 启动时水合最近执行记录进内存（结果墙常驻：切工作流/刷新后仍能查到历史执行结果）
      execStore.hydrateFromDatabase();

      console.log(`[Server] SQLite enabled: ${DB_PATH}`);

    } catch (err) {

      console.warn("[Server] SQLite init failed, falling back to memory:", err);

    }

  } else {

    console.log("[Server] SQLite disabled, using memory storage");

  }


  // Provider configuration storage (multi-tenant commercialization: each Provider saves API Key independently)
  const providerConfigStore = new ProviderConfigStore(sqliteDb);

  console.log("[Server] ProviderConfigStore initialized");

  // 首次启动（或数据被清空）时补上供应商槽位：
  // 客户打开"设置"能看到该往哪填，而不是一片空白。
  try {
    {
      // 不只看"整张表空不空"：清单里新增的供应商也要补上槽位，
      // 否则客户在设置里看到的卡片和数据库里存的不是同一套。

      const DEFAULT_PROVIDERS: Array<[string, string]> = PROVIDER_CATALOG.map((p) => [p.id, p.name]);
      let seeded = 0;
      for (const [id, name] of DEFAULT_PROVIDERS) {
        if (providerConfigStore.get(id) !== null) continue;
        seeded++;
        providerConfigStore.save({
          id,
          name,
          apiKey: null,
          apiUrl: null,
          extraConfig: {},
          updatedAt: Date.now(),
        });
      }
      if (seeded > 0) console.log(`[Server] Seeded ${seeded} provider slots`);
    }
  } catch (e) {
    console.warn("[Server] seed provider slots failed:", e);
  }


  // // Asset storage

  let assetStorage: any;

  if (USE_SQLITE && sqliteDb) {

    assetStorage = new SqliteAssetStorage(sqliteDb.rawDb!, ASSETS_DIR); // 素材归 assets，与 workflows 分开

    console.log(`[Server] SqliteAssetStorage enabled: ${ASSETS_DIR}`);

  } else {

    assetStorage = new AssetStorage(ASSETS_DIR);

    console.log(`[Server] AssetStorage (filesystem) enabled: ${ASSETS_DIR}`);

  }


  // Workflow storage (SQLite preferred, fallback to JSON files)
  let store: any;

  if (USE_SQLITE && sqliteDb) {

    store = new SqliteWorkflowStore(DB_PATH);

    console.log(`[Server] Workflow storage: ${DB_PATH}`);

  } else {

    store = new FileSystemStore(STORAGE_DIR);

    console.log(`[Server] Workflow storage: ${STORAGE_DIR}`);

  }

  // Start execution record periodic cleanup

  execStore.startCleanupTimer();

  console.log("[Server] Execution cleanup timer started (30min interval, 30day TTL)");


  // Provider 

  // POST /api/providers/:id/test — 真的发一次请求，看这把 key 到底能不能用
  fastify.post("/api/providers/:id/test", async (req) => {

    const providerId = String((req.params as Record<string, string>).id);

    const cfg = providerConfigStore.get(providerId);

    const key = cfg?.apiKey || "";

    if (!key) return { success: false, message: "还没填 API Key" };

    // 能用「列模型」接口验 key 的（OpenAI 兼容风格）——地址取自各家适配器里的默认值
    // 探测地址来自统一清单（probeBase），没有就别硬探
    const probeBase = PROVIDER_CATALOG.find((p) => p.id === providerId)?.probeBase || "";

    // 清单里没有 probeBase 的，就是没有通用「列模型」接口，硬探只会得到 404 误导人

    const base = String(cfg?.apiUrl || probeBase || "").replace(/\/+$/, "");

    if (!base) {

      if (!probeBase) {

        return { success: false, untested: true, message: "这家没有通用的验 key 接口，建议直接跑一次任务看结果" };

      }

      return { success: false, message: "这家没提供可测试的地址，请先填接口地址" };

    }

    try {

      const controller = new AbortController();

      const timer = setTimeout(() => controller.abort(), 8000);

      const res = await fetch(base + "/models", {

        headers: { Authorization: `Bearer ${key}` },

        signal: controller.signal,

      });

      clearTimeout(timer);

      if (res.ok) return { success: true, message: `连接正常（${res.status}）` };

      if (res.status === 401 || res.status === 403) return { success: false, message: `Key 无效或被拒绝（${res.status}）` };

      if (res.status === 402) return { success: false, message: `Key 能认，但余额不够（402）` };

      if (res.status === 404) return { success: false, untested: true, message: "这家不支持列模型接口，测不出来，直接跑一次更准" };

      return { success: false, message: `服务返回 ${res.status}` };

    } catch (e) {

      const msg = e instanceof Error ? (e.name === "AbortError" ? "超时（8 秒没有响应）" : e.message) : String(e);

      return { success: false, message: `连不上：${msg}` };

    }

  });


  // Event bus (WebSocket broadcast)
  const eventBus = new EventBus();


  // ========== ?ProviderAPI Key  ==========

  const providerReg = ProviderRegistry.getInstance();

  providerReg.register(new AgnesProvider());
  providerReg.register(new QwenProvider());
  providerReg.register(new QwenImageProvider());
  providerReg.register(new SeedanceProvider());
  providerReg.register(new ViduProvider());
  providerReg.register(new HailuoProvider());

  // 本地 mock（不花钱验证工作流链路）
  providerReg.register(new LocalMockProvider(PROJECT_ROOT));

  providerReg.register(new FluxProvider());
  providerReg.register(new MultiImageProvider());
  providerReg.register(new GPTImageProvider());
  providerReg.register(new LumaProvider());
  providerReg.register(new RunwayProvider());
  providerReg.register(new WanProvider());
  providerReg.register(new SeedreamProvider());
  console.log("[Server] Registered all 16 providers");


  // Video async worker (Agnes video generation async handler)
  const agnesProvider = providerReg.get('agnes');

  if (agnesProvider) {

    const videoWorker = new AgnesVideoWorker(atm, agnesProvider);

    videoWorker.on({

      onComplete: async (taskId, result) => {

        console.log(`[Server] Async video task completed: ${taskId}`);

        try {

          await resumeAsyncWorkflow(taskId, result);

        } catch (e) {

          console.error(`[Server] Failed to resume workflow: ${e}`);

        }

      },

      onError: (taskId: string, error: string) => {

        console.error(`[Server] Async video task failed: ${taskId} - ${error}`);

      }

    });

    videoWorker.start();

    console.log("[Server] AgnesVideoWorker started");

  } else {

    console.warn("[Server] Agnes provider not found, video worker not started");

  }


  // ==========  ModelRegistry ==========

  const modelReg = ModelRegistry.getInstance();

  modelReg.registerBuiltin(AGNES_MODELS);
  modelReg.registerBuiltin(QWEN_IMAGE_MODELS);
  modelReg.registerBuiltin(VIDU_MODELS);
  modelReg.registerBuiltin(HAILUO_MODELS);
  modelReg.registerBuiltin(FLUX_MODELS);
  modelReg.registerBuiltin(WAN_MODELS);
  modelReg.registerBuiltin(GPT_IMAGE_MODELS);
  modelReg.registerBuiltin(LUMA_MODELS);
  modelReg.registerBuiltin(RUNWAY_MODELS);
  modelReg.registerBuiltin(SEEDREAM_MODELS);
  modelReg.registerBuiltin(SEEDANCE_MODELS);


  // Output registered model summary
  const allModels = modelReg.list();

  const providers = providerReg.list();

  console.log(`[Server] Total models registered: ${allModels.length}`);
  console.log(`[Server] Total providers registered: ${providers.length}`);
  providers.forEach(p => console.log(`  - ${p.providerId}: ${p.name}`));


  // // ========== Register nodes ==========

  const nodeRegistry = NodeRegistry.getInstance();

  nodeRegistry.registerConstructor("start", StartNode);

  nodeRegistry.registerConstructor("process", ProcessNode);

  nodeRegistry.registerConstructor("output", OutputNode);

  nodeRegistry.registerConstructor("image_gen", AgnesImageNode);

  nodeRegistry.registerConstructor("video_gen", AgnesVideoNode);

  nodeRegistry.registerConstructor("human_input", HumanInputNode);

  nodeRegistry.registerConstructor("material_input", MaterialInputNode);

  nodeRegistry.registerConstructor("prompt", PromptNode);

  nodeRegistry.registerConstructor("optimization", OptimizationNode);

  nodeRegistry.registerConstructor("tts", TTSENode);

  

  // ===== P0  =====

  nodeRegistry.registerConstructor("first_last_frame", FirstLastFrameNode);

  nodeRegistry.registerConstructor("character_reference", CharacterReferenceNode);

  nodeRegistry.registerConstructor("video_continuation", VideoContinuationNode);

  nodeRegistry.registerConstructor("multi_shot", MultiShotNode);

  nodeRegistry.registerConstructor("subtitle", SubtitleNode);

  

  // ===== P1  =====

  nodeRegistry.registerConstructor("motion_control", MotionControlNode);

  nodeRegistry.registerConstructor("camera_control", CameraControlNode);

  nodeRegistry.registerConstructor("background_remove", BackgroundRemoveNode);

  nodeRegistry.registerConstructor("image_bg_remove", ImageBgRemoveNode);

  nodeRegistry.registerConstructor("batch_image", BatchImageNode);

  nodeRegistry.registerConstructor("image_batch_gen", ImageBatchGenNode);
  nodeRegistry.registerConstructor("result_wall", ResultWallNode);
  nodeRegistry.registerConstructor("prompt_receiver_group", PromptReceiverGroupNode);

  nodeRegistry.registerConstructor("sellpoint_tier", SellPointTierNode);
  nodeRegistry.registerConstructor("prompt_alloc", PromptAllocNode);
  nodeRegistry.registerConstructor("prompt_receiver", PromptReceiverNode);
  nodeRegistry.registerConstructor("prompt_expand", PromptExpandNode);
  nodeRegistry.registerConstructor("product_identity", ProductIdentityNode);
  nodeRegistry.registerConstructor("sku_crawler", SkuCrawlerNode);

  nodeRegistry.registerConstructor("reframe", ReframeNode);

  nodeRegistry.registerConstructor("upscale", UpscaleNode);

  nodeRegistry.registerConstructor("color_match", ColorMatchNode);

  nodeRegistry.registerConstructor("style_transfer", StyleTransferNode);

  nodeRegistry.registerConstructor("lip_sync", LipSyncNode);

  nodeRegistry.registerConstructor("retry", RetryNode);

  nodeRegistry.registerConstructor("rate_limit_queue", RateLimitQueueNode);

  nodeRegistry.registerConstructor("sub_workflow", SubWorkflowNode);

  

  // ===== P2  =====

  nodeRegistry.registerConstructor("thumbnail_extract", ThumbnailExtractNode);

  nodeRegistry.registerConstructor("bgm", BGMNode);

  nodeRegistry.registerConstructor("export_platform", ExportPlatformNode);

  nodeRegistry.registerConstructor("prompt_template", PromptTemplateNode);

  nodeRegistry.registerConstructor("quality_score", QualityScoreNode);

  nodeRegistry.registerConstructor("asset_manager", AssetManagerNode);

  nodeRegistry.registerConstructor("watermark", WatermarkNode);

  nodeRegistry.registerConstructor("script_import", ScriptImportNode);

  nodeRegistry.registerConstructor("provider_quota", ProviderQuotaNode);

  nodeRegistry.registerConstructor("auto_director", AutoDirectorNode);

  

  console.log("[Server] Registered all " + nodeRegistry.listDefinitions().length + " nodes");

  // ===== 本地 mock 静态资源（test_assets/）=====
  const testAssetsDir = path.resolve(PROJECT_ROOT, "test_assets");
  if (fs.existsSync(testAssetsDir)) {
    await fastify.register(fastifyStatic, {
      root: testAssetsDir,
      prefix: "/test-assets/",
      decorateReply: false,
    });
    console.log("[Server] Serving local mock assets from: " + testAssetsDir);
  }


  // 
  await registerWorkflowRoutes(fastify, store, eventBus, execStore, nodeRegistry, eventBus, atm);
  registerShareRoutes(fastify);
  await registerExecutionRoutes(fastify, execStore, atm, atmStore, store as any);
  await registerTaskRoutes(fastify, execStore, eventBus, nodeRegistry, eventBus, assetStorage);
  await registerAssetRoutes(fastify, assetStorage);

  

  // ===== 

  await registerWebhookRoutes(fastify, store, execStore, eventBus, atm);
  await registerSchedulerRoutes(fastify, store, execStore, eventBus, atm);
  await registerVersioningRoutes(fastify, store);
  await registerABTestRoutes(fastify, store, execStore, eventBus);
  await registerAssetLibraryRoutes(fastify);
  await registerMediaSearchRoutes(fastify, execStore, assetStorage);


  // ===== 8-3：卖点识别缓存管理端点（5173 顶栏「🗑 清缓存」按钮调用）=====
  // DELETE /api/sellpoint-cache — 清空全部缓存文件（D:\电商主图缓存\sellpoints\），
  //   同时置 8b 标记（清完不写新缓存，下次全重新 VLM 识别）
  // POST   /api/sellpoint-cache/enable — 恢复写缓存（可选，默认清完=关闭）
  fastify.delete("/api/sellpoint-cache", async (req, reply) => {
    const cleared = clearAllSellpointCache();
    setSellpointCacheWriteDisabled(true); // 8b：清完不写新缓存
    console.log(`[Server] 卖点缓存已清空（${cleared} 条），8b 模式开启（不写新缓存）`);
    return { ok: true, cleared };
  });
  fastify.post("/api/sellpoint-cache/enable", async () => {
    setSellpointCacheWriteDisabled(false);
    return { ok: true, msg: "缓存写入已恢复（正常写缓存）" };
  });

  // AI prompt generation route
  fastify.post("/api/prompt/generate", async (req, reply) => {

    const { currentText, style, providerId } = req.body as { currentText?: string; style?: string; providerId?: string };

    // 通用解析：优先使用请求中指定的 providerId，否则 fallback 到 QWEN/AGNES
    let apiKey: string | undefined;
    let apiUrl: string | undefined;
    if (providerId) {
      const resolved = resolveProviderKey(providerId);
      apiKey = resolved.apiKey;
      apiUrl = resolved.apiUrl;
    } else {
      apiKey = ConfigProvider.get("QWEN_API_KEY") ?? ConfigProvider.get("AGNES_API_KEY");
    }

    if (!apiKey) {

      return reply.code(400).send({ success: false, error: "No API key configured. Set providerId or configure QWEN_API_KEY / AGNES_API_KEY" });

    }

    try {

      const qwen = new QwenProvider();

      const result = await qwen.execute({

        prompt: currentText ?? "",

        modelConfig: {} as any,

      }, { apiKey } as any);

      if (result.success && result.result?.output) {

        return { success: true, prompt: String(result.result.output.value) };

      }

      return reply.code(500).send({ success: false, error: result.error ?? "Generation failed" });

    } catch (e) {

      return reply.code(500).send({ success: false, error: e instanceof Error ? e.message : String(e) });

    }

  });


  // Node definition list

  fastify.get("/api/nodes", async () => {

    return nodeRegistry.listDefinitions().map((def) => ({

      nodeId: def.nodeId,

      label: def.label,

      category: def.category,

      icon: def.icon,

      description: def.description,

      version: def.version,

      inputs: def.inputs.map((i) => ({

        id: i.id,

        name: i.name,

        type: i.type,

        optional: i.optional ?? false,

      })),

      outputs: def.outputs.map((o) => ({

        id: o.id,

        name: o.name,

        type: o.type,

        optional: o.optional ?? false,

      })),

      params: def.params ?? [],

      metadata: def.metadata,

    }));

  });


  fastify.get("/api/nodes/definitions", async () => {

    return nodeRegistry.listDefinitions();

  });


  // P16  ?

  fastify.post(

    "/api/ai-config",

    async (req, reply) => {

      const { nodeType, description, currentParams, providerId } = req.body as any;

      if (!nodeType || !description) {

        return reply.code(400).send({ success: false, error: "nodeType and description are required" });

      }

      // 通用解析：优先使用请求中指定的 providerId，否则 fallback 到 QWEN/AGNES
      let aiKey: string | undefined;
      let aiUrl: string | undefined;
      if (providerId) {
        const resolved = resolveProviderKey(providerId);
        aiKey = resolved.apiKey;
        aiUrl = resolved.apiUrl;
      } else {
        aiKey = ConfigProvider.get("QWEN_API_KEY") ?? ConfigProvider.get("AGNES_API_KEY");
      }

      if (!aiKey) {

        return reply.code(400).send({ success: false, error: "No API key configured for AI config generation" });

      }


      // 

      const def = nodeRegistry.getDefinition(nodeType);

      const paramSchema = def?.params ?? [];

      const paramInfo = paramSchema.map(p => `${p.key}: ${p.label} (${p.type}${p.options ? ` [options: ${p.options.map(o => o.label).join(", ")}]` : ""})${p.description ? ` - ${p.description}` : ""}`).join("\n");


      try {

        const qwen = new QwenProvider();

        const systemPrompt = `You are an AI workflow configuration assistant. Based on user requirements, generate JSON parameters for the ${nodeType} node. Available parameter definitions: ${paramInfo || "no specific parameters"}. Current params: ${JSON.stringify(currentParams ?? {})}. Reply with JSON only.`;


        const result = await qwen.execute({

          prompt: description,

          modelConfig: {} as any,

        }, { apiKey: aiKey } as any);


        if (result.success && result.result?.output) {

          const text = String(result.result.output.value).replace(/```json\s*|```\s*/g, "").trim();

          let params;

          try {

            params = JSON.parse(text);

          } catch {

            // ?JSON 

            const fixed = text.replace(/'/g, String.fromCharCode(34)).replace(/,\s*[}]/g, "}");

            params = JSON.parse(fixed);

          }

          return { success: true, params };

        }

        return reply.code(500).send({ success: false, error: result.error ?? "AI config generation failed" });

      } catch (e) {

        return reply.code(500).send({ success: false, error: e instanceof Error ? e.message : String(e) });

      }
    },
  );


  // Health check

  // Provider → 环境变量 key 映射表（通用查表，新增 Provider 只需在此添加）
  const PROVIDER_ENV_KEYS: Record<string, string | string[]> = {
    agnes: "AGNES_API_KEY",
    qwen: "QWEN_API_KEY",
    qwen_image: "QWEN_API_KEY",
      vidu: "VIDU_API_KEY",
    hailuo: "HAILUO_API_KEY",
    kling: ["KLING_ACCESS_KEY", "KLING_SECRET_KEY"],
    seedance: "SEEDANCE_API_KEY",
    doubao: "DOUBAO_API_KEY",
    // 新增 LLM 文本/视觉模型 Provider
    deepseek: "DEEPSEEK_API_KEY",
    glm: "GLM_API_KEY",
    siliconflow: "SILICONFLOW_API_KEY",
    poloapi: "POLOAPI_API_KEY",
    claude: "ANTHROPIC_API_KEY",
    openai: "OPENAI_API_KEY",
    seedream: "SEEDREAM_API_KEY",
  };

  function isProviderConfigured(providerId) {

    if (providerConfigStore.isConfigured(providerId)) return true;

    // fallback:  .env（通用查表）
    const envKey = PROVIDER_ENV_KEYS[providerId];
    if (!envKey) return false;
    if (Array.isArray(envKey)) {
      // 需要多个环境变量（如 kling 需要 access+secret）
      return envKey.every(k => !!ConfigProvider.get(k));
    }
    return !!ConfigProvider.get(envKey);

  }


    // // Helper: get Provider API Key (priority SQLite)  
  function resolveProviderKey(providerId) {

    // 1. ?SQLite

    const cfg = providerConfigStore.get(providerId);

    if (cfg) {

      return { apiKey: cfg.apiKey, apiUrl: cfg.apiUrl };

    }

    // 2. fallback ?.env（通用查表）
    const envKey = PROVIDER_ENV_KEYS[providerId];
    if (envKey) {
      if (Array.isArray(envKey)) {
        // 多 key 场景（如 kling）
        const first = ConfigProvider.get(envKey[0]);
        if (first) return { apiKey: first, extraKeys: Object.fromEntries(envKey.map(k => [k, ConfigProvider.get(k)])) };
      } else {
        const key = ConfigProvider.get(envKey);
        if (key) return { apiKey: key };
      }
    }

    return {};

  }


  // 

  fastify.get("/api/models", async () => {

    const modelReg = ModelRegistry.getInstance();

    const providerReg = ProviderRegistry.getInstance();

    const allProviders = providerReg.list();

    const allModels = modelReg.list();

    return {

      providers: allProviders.map(p => ({

        id: p.providerId,

        name: p.name,

        configured: isProviderConfigured(p.providerId),

      })),

      models: allModels.map(m => ({

        modelId: m.modelId,

        name: m.name,

        provider: m.provider,

        type: m.type,

        description: m.description,

        inputTypes: m.inputTypes,

        outputTypes: m.outputTypes,

        paramSchema: m.paramSchema,

      })),

    };

  });


  // Provider 

  fastify.get("/api/providers", async () => {

    const providerReg = ProviderRegistry.getInstance();

    const allProviders = providerReg.list();

    return {

      providers: allProviders.map(p => ({

        id: p.providerId,

        name: p.name,

        configured: isProviderConfigured(p.providerId),

      })),

    };

  });


  // ========== Provider Configs API Provider  API Key?=========


  // GET /api/provider-configs
  fastify.get("/api/provider-configs", async () => {

    const providerReg = ProviderRegistry.getInstance();

    const configs = providerConfigStore.list();

    const registeredIds = providerReg.list().map(p => p.providerId);

    return {

      configs: configs.map(c => ({

        id: c.id,

        name: c.name,

        hasKey: c.apiKey !== null && c.apiKey.length > 0,

        hasUrl: c.apiUrl !== null && c.apiUrl.length > 0,

        updatedAt: c.apiKey ? c.updatedAt : 0,

      })),

      registeredProviders: registeredIds,

    };

  });


  // GET /api/provider-configs/:id ? Provider 

  fastify.get("/api/provider-configs/:id", async (req, reply) => {

    const cfg = providerConfigStore.get(String((req.params as Record<string, string>).id));

    if (!cfg) return reply.code(404).send({ error: "Provider not found" });

    return {

      id: cfg.id,

      name: cfg.name,

      hasKey: cfg.apiKey !== null && cfg.apiKey.length > 0,

      hasUrl: cfg.apiUrl !== null && cfg.apiUrl.length > 0,

      updatedAt: cfg.apiKey ? cfg.updatedAt : 0,

    };

  });


  // PUT /api/provider-configs/:id
  fastify.put("/api/provider-configs/:id", async (req, reply) => {

    const id = String((req.params as Record<string, string>).id);

    const providerReg = ProviderRegistry.getInstance();

    if (!providerReg.get(id)) {

      return reply.code(400).send({ error: `Provider '${id}' not registered` });

    }

    const { name, apiKey, apiUrl, extraConfig } = req.body as {

      name?: string; apiKey?: string; apiUrl?: string; extraConfig?: any;

    };

    const existing = providerConfigStore.get(id);

    providerConfigStore.save({

      id,

      name: name || (existing?.name || id),

      apiKey: apiKey !== undefined ? apiKey : (existing?.apiKey ?? null),

      apiUrl: apiUrl !== undefined ? apiUrl : (existing?.apiUrl ?? null),

      extraConfig: extraConfig || existing?.extraConfig || {},

      updatedAt: existing?.updatedAt ?? 0,

    });

    return {};

  });


  // DELETE /api/provider-configs/:id ? Provider 

  fastify.delete("/api/provider-configs/:id", async (req, reply) => {

    providerConfigStore.delete(String((req.params as Record<string, string>).id));

    return {};

  });

  // ========== 全局 API 配置界面入口（POST /api/providers/save）==========
  // 前端"全局 API 配置"面板保存时调这个：body = { provider, apiKey, baseUrl }
  // 双写：SQLite 持久化（重启不丢）+ 实时注入 process.env（LLM/生图节点立即读到自己刚填的 key，免重启）
  // 额度隔离：每个卖家只在自己本机的 data/db.sqlite 里存自己的 key；打包交付不带 SQLite，别人用不了你的额度
  // 供应商 id -> 环境变量：由 core 的统一清单派生，不再各处手写
  const PROVIDER_UI_TO_ENV: Record<string, { keyEnv?: string; urlEnv?: string }> = Object.fromEntries(
    PROVIDER_CATALOG.map((p) => [p.id, { keyEnv: p.keyEnv, urlEnv: p.urlEnv }])
  );

  fastify.post("/api/providers/save", async (req, reply) => {
    const { provider, apiKey, baseUrl } = req.body as { provider?: string; apiKey?: string; baseUrl?: string };
    if (!provider) return reply.code(400).send({ ok: false, error: "provider is required" });

    const id = String(provider);
    // 1. SQLite 持久化：直连 node:sqlite prepare/run（rawDb.exec + ON CONFLICT 组合在 node:sqlite 有参数绑定缺陷，
    //    表现为 name NOT NULL 误报；prepare/run 走标准绑定，已验证可正常 INSERT）
    //    key 走 XOR 混淆落库，防明文泄露
    const xorKey = process.env.PROVIDER_XOR_KEY || "AIWorkFlow2024SecretKey!";
    const xorEnc = (plain: string): string => {
      if (!plain) return "";
      let r = "";
      for (let i = 0; i < plain.length; i++) r += String.fromCharCode(plain.charCodeAt(i) ^ xorKey.charCodeAt(i % xorKey.length));
      return Buffer.from(r).toString("base64");
    };
    // 界面填了 key → 用新值；留空 → 保留数据库里已有的 key（不覆盖、不删除）
    const keepKey = (apiKey !== undefined && apiKey !== "") ? apiKey : (providerConfigStore.get(id)?.apiKey ?? "");
    const keepUrl = (baseUrl !== undefined && baseUrl !== "") ? baseUrl : (providerConfigStore.get(id)?.apiUrl ?? "");
    const now = Date.now();

    if (keepKey || keepUrl) {
      const db = new DatabaseSync(DB_PATH);
      db.prepare(
        "INSERT INTO provider_configs (id, name, api_key, api_url, extra_config, updated_at) VALUES (?, ?, ?, ?, ?, ?) " +
        "ON CONFLICT(id) DO UPDATE SET name=excluded.name, api_key=excluded.api_key, api_url=excluded.api_url, extra_config=excluded.extra_config, updated_at=excluded.updated_at"
      ).run(id, id, xorEnc(keepKey), xorEnc(keepUrl), JSON.stringify(providerConfigStore.get(id)?.extraConfig || {}), now);
      db.close();
      console.log("[Providers/save] SQLite 直写成功 provider=" + id);
    } else {
      providerConfigStore.delete(id);
    }

    // 2. 实时注入 process.env（LLM/生图节点下一次调用立即生效，免重启）
    // 清空 UI 的 key 时回退到【数据库里已存的 key】（而非 process.env——env 可能因上次 bug 已被写空）
    const mapping = PROVIDER_UI_TO_ENV[id];
    if (mapping) {
      if (mapping.keyEnv) {
        // 界面填了 key → 用新值；留空 → 用 keepKey（数据库已存值，上面已算好）
        process.env[mapping.keyEnv] = keepKey;
      }
      if (mapping.urlEnv && (baseUrl !== undefined && baseUrl !== "")) process.env[mapping.urlEnv] = keepUrl;
    }
    // 清掉 core 侧 ConfigProvider 缓存（若仍在用），防止读到旧值
    try {
      (ConfigProvider as unknown as { clearCache?: () => void }).clearCache?.();
    } catch { /* ignore */ }

    const masked = apiKey ? apiKey.slice(0, 4) + "***" : "(已清空)";
    console.log("[Providers] 全局 API 配置已保存 provider=" + id + " key=" + masked);
    return { ok: true, provider: id };
  });

  fastify.get("/api/providers/keys", async () => {
    const status: Record<string, { configured: boolean; source: "ui" | "env" | "none" }> = {};
    for (const [pid, m] of Object.entries(PROVIDER_UI_TO_ENV)) {
      const uiCfg = providerConfigStore.get(pid);
      const envKey = m.keyEnv ? process.env[m.keyEnv] : "";
      status[pid] = uiCfg?.apiKey
        ? { configured: true, source: "ui" }
        : envKey
          ? { configured: true, source: "env" }
          : { configured: false, source: "none" };
    }
    return status;
  });

  // GET /api/provider-configs/:id/full ? 返回单个 provider 的明文 key（仅本机 127.0.0.1，供设置界面回显已保存的 key）
  fastify.get("/api/provider-configs/:id/full", async (req, reply) => {
    const id = String((req.params as Record<string, string>).id);
    const cfg = providerConfigStore.get(id);
    if (!cfg) return reply.code(404).send({ error: "Provider not found" });
    return {
      id: cfg.id,
      apiKey: cfg.apiKey || "",
      apiUrl: cfg.apiUrl || "",
    };
  });


  fastify.get("/health", async () => ({

    status: "ok",

    uptime: process.uptime(),

    timestamp: Date.now(),

    workflows: store.list().length,

    activeExecutions: execStore.activeCount,

    assets: assetStorage.list().length,

    wsClients: eventBus.clientCount,

    sqlite: USE_SQLITE && sqliteDb !== null,

    providers: ProviderRegistry.getInstance().list().length,

    models: ModelRegistry.getInstance().list().length,

  }));

  fastify.get("/api/health", async () => ({

    status: "ok",

    uptime: process.uptime(),

    timestamp: Date.now(),

    workflows: store.list().length,

    activeExecutions: execStore.activeCount,

    assets: assetStorage.list().length,

    wsClients: eventBus.clientCount,

    sqlite: USE_SQLITE && sqliteDb !== null,

    providers: providers.length,

    models: allModels.length,

  }));


  // ========== 8: ?==========

  const taskQueue = getTaskQueue(parseInt(process.env.MAX_CONCURRENT_TASKS ?? "3", 10));


  fastify.get("/api/queue/stats", async () => {

    return taskQueue.stats();

  });


  fastify.get("/api/queue", async () => {

    return {

      stats: taskQueue.stats(),

      queue: taskQueue.peek(),

    };

  });


  fastify.post("/api/queue/config", async (req, reply) => {

    const n = (req.body as any)?.maxConcurrent ?? 3;

    taskQueue.setMaxConcurrent(n);

    return {};

  });


  fastify.post("/api/queue/pause", async () => {

    taskQueue.pause();

    return {};

  });


  fastify.post("/api/queue/resume", async () => {

    taskQueue.resume();

    return {};

  });


  // ==========  ==========

  async function recoverInterruptedTasks() {

    if (!sqliteDb) return;

    console.log("[Recovery] Checking for interrupted tasks...");

    try {

      const allPendingTasks = sqliteDb.listAsyncTasksByWorkflow("");

      let recovered = 0;

      for (const task of allPendingTasks) {

        if (task.status === "cancelled" || task.status === "completed" || task.status === "failed") continue;

        const existing = atm.get(task.task_id);

        if (existing) {

          existing.status = task.status;

          existing.retryCount = task.retry_count;

          existing.progress = task.progress;

          if (task.started_at) existing.startedAt = task.started_at;

          if (task.next_retry_at) existing.nextRetryAt = task.next_retry_at;

        } else {

          const restored = atm.submit({

            executionId: task.execution_id,

            workflowId: task.workflow_id,

            providerId: task.provider_id,

            nodeId: task.node_id,

            submitParams: task.submit_params ? JSON.parse(task.submit_params) : {},

            maxRetries: task.max_retries,

            remoteTaskId: task.remote_task_id,

          });

          restored.status = task.status;

          restored.retryCount = task.retry_count;

          restored.progress = task.progress;

          if (task.started_at) restored.startedAt = task.started_at;

          if (task.next_retry_at) restored.nextRetryAt = task.next_retry_at;

        }

        recovered++;

      }

      console.log("[Recovery] Recovered " + recovered + " async tasks");

    } catch (err) {

      console.warn("[Recovery] Async task recovery failed:", err);

    }

    try {

      const allExecutions = sqliteDb.listExecutions();

      let recoveredExecs = 0;

      for (const exec of allExecutions) {

        if (exec.status !== "running" && exec.status !== "pending") continue;

        const execAsyncTasks = atm.listByExecution(exec.executionId);

        const hasRunningTask = execAsyncTasks.some((t)=>t.status === "running" || t.status === "queued"

        );

        if (hasRunningTask) {

          console.log("[Recovery] Execution " + exec.executionId + " has running async tasks, will continue");

        } else {

          execStore.update(exec.executionId, (rec) => {

            rec.status = ExecutionStatus.ERROR;

            rec.error = "Service restarted, async task interrupted";

            rec.completedAt = Date.now();

          });

          console.log("[Recovery] Marked execution " + exec.executionId + " (interrupted)");

        }

        recoveredExecs++;

      }

      console.log("[Recovery] Processed " + recoveredExecs + " interrupted executions");

    } catch (err) {

      console.warn("[Recovery] Execution recovery failed:", err);

    }

  }


  await recoverInterruptedTasks();


  // 

  let address;
  try {
    // 默认只听本机：外网/局域网进不来（避免同 WiFi 的别人读走 Key）

    address = await fastify.listen({ port: PORT, host: process.env.BIND_HOST || "127.0.0.1" });
    console.log("[Server] Listening at: " + address);
  } catch (err) {
    console.error("[Server] Failed to start:", err);
    process.exit(1);
  }


  // ?WebSocket

  eventBus.init(fastify.server);


  console.log("品相 API Server running at " + address);

  console.log("Storage: " + STORAGE_DIR);

  console.log("Assets: " + ASSETS_DIR);

  console.log("WebSocket: ws://localhost:" + PORT + "/ws");

  console.log("AGNES_API_KEY configured: " + !!ConfigProvider.agnesApiKey);

  // 启动时把数据库里已保存的 provider key 批量注入 process.env，
  // 这样 LLM/生图节点工作流执行时能直接读到 key（不必依赖界面再点一次保存）
  const pcList = providerConfigStore.list();
  const configuredIds = pcList.filter(c => c.apiKey).map(c => c.id);
  // providerId → 环境变量映射（覆盖全部 provider，含 qwen_image 等生图侧）
  const ENV_MAP: Record<string, { keyEnv: string; urlEnv: string }> = {
    agnes: { keyEnv: "AGNES_API_KEY", urlEnv: "AGNES_ENDPOINT" },
    deepseek: { keyEnv: "DEEPSEEK_API_KEY", urlEnv: "DEEPSEEK_ENDPOINT" },
    qwen: { keyEnv: "QWEN_API_KEY", urlEnv: "QWEN_ENDPOINT" },
    qwen_image: { keyEnv: "QWEN_API_KEY", urlEnv: "QWEN_ENDPOINT" },
    glm: { keyEnv: "ZHIPU_API_KEY", urlEnv: "ZHIPU_ENDPOINT" },
    siliconflow: { keyEnv: "SILICONFLOW_API_KEY", urlEnv: "SILICONFLOW_ENDPOINT" },
    poloapi: { keyEnv: "POLOAPI_API_KEY", urlEnv: "POLOAPI_ENDPOINT" },
    claude: { keyEnv: "ANTHROPIC_API_KEY", urlEnv: "ANTHROPIC_ENDPOINT" },
    openai: { keyEnv: "OPENAI_API_KEY", urlEnv: "OPENAI_ENDPOINT" },
    doubao: { keyEnv: "DOUBAO_API_KEY", urlEnv: "DOUBAO_ENDPOINT" },
  };
  for (const c of pcList) {
    const m = ENV_MAP[c.id];
    if (m) {
      if (c.apiKey && !process.env[m.keyEnv]) process.env[m.keyEnv] = c.apiKey;
      if (c.apiUrl && !process.env[m.urlEnv]) process.env[m.urlEnv] = c.apiUrl;
    }
  }
  console.log("Provider keys injected from DB: " + (configuredIds.length > 0 ? configuredIds.join(", ") : "none"));

  console.log("USE_REAL_AGNES_API: " + ConfigProvider.useRealAgnesApi);

  console.log("Available providers: " + providerReg.list().map(p => p.providerId).join(", "));

  console.log("Registered models: " + modelReg.list().map(m => m.modelId).join(", "));


  // Graceful shutdown

  process.on("SIGINT", async () => {

    console.log("Shutting down...");

    await fastify.close();

    process.exit(0);

  });

  console.log("[Server] Server fully initialized and running");

  // 后台自检：延迟 3 秒，不拖慢启动；失败也不影响服务
  setTimeout(() => {
    runStartupMaintenance({ dbPath: DB_PATH, storageDir: STORAGE_DIR, assetsDir: ASSETS_DIR })
      .catch((e) => console.warn("[Maintenance] 跳过：", e?.message ?? e));
  }, 3000).unref();

}
main();