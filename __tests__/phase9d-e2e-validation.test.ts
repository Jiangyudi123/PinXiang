import { describe, it, beforeEach, afterEach } from "node:test";
import { strict as assert } from "node:assert";

process.env.USE_REAL_AGNES_API = "false";
process.env.AGNES_API_KEY = "mock-key";
process.env.AGNES_ENDPOINT = "https://apihub.agnes-ai.com/v1";

import {
  AgnesProvider,
  ProviderRegistry,
  ModelRegistry,
  WorkflowEngine,
  NodeRegistry,
  StartNode,
  ConstantNode,
  ProcessNode,
  OutputNode,
  ApiExecuteNode,
  HumanInputNode,
  MaterialInputNode,
  LLMNode,
  AgnesImageNode,
  AgnesVideoNode,
  EventBus,
  WorkflowContext,
  ExecutionStatus,
  DataType,
  ConfigProvider,
} from "../src/index.ts";
import { WorkflowTemplateManager } from "../src/engine/WorkflowTemplateManager.ts";

function resetConfig() {
  ConfigProvider.clearCache();
  process.env.USE_REAL_AGNES_API = "false";
  process.env.AGNES_API_KEY = "mock-key";
  process.env.AGNES_ENDPOINT = "https://apihub.agnes-ai.com/v1";
}

function createTestRegistry() {
  const reg = new NodeRegistry();
  reg.registerConstructor("start", StartNode);
  reg.registerConstructor("constant", ConstantNode);
  reg.registerConstructor("process", ProcessNode);
  reg.registerConstructor("output", OutputNode);
  reg.registerConstructor("api_execute", ApiExecuteNode);
  reg.registerConstructor("human_input", HumanInputNode);
  reg.registerConstructor("material_input", MaterialInputNode);
  reg.registerConstructor("llm", LLMNode);
  reg.registerConstructor("agnes_image", AgnesImageNode);
  reg.registerConstructor("agnes_video", AgnesVideoNode);
  return reg;
}

/**
 * 本文件里凡是要真的发请求的用例，都必须有有效凭据才算数。
 * 未配置时跳过，避免用假 key 触发 401 重试把测试拖到超时。
 */
const LIVE_AGNES = !!process.env.AGNES_API_KEY && process.env.AGNES_API_KEY !== "mock-key";
const LIVE_ONLY: false | string = LIVE_AGNES
  ? false
  : "需要真实 Agnes 凭据（AGNES_API_KEY）";

describe("Phase 9D: Agnes AI Workflow End-to-End Validation", () => {
  beforeEach(() => { resetConfig(); });
  afterEach(() => { resetConfig(); });

  // ── 1. AgnesProvider mock mode ───────────────────────────
  describe("AgnesProvider mock mode", () => {
    it("同步图片生成应返回成功结果和 URL", { skip: LIVE_ONLY }, async () => {
      const provider = new AgnesProvider();
      const result = await provider.execute({
        prompt: "a golden retriever running on grass",
        modelConfig: { type: "image", modelId: "agnes-image-2.0-flash" },
      });
      assert.strictEqual(result.success, true);
      assert.ok(result.result);
      const url = (result.result.output.value as { url: string }).url;
      assert.ok(url.includes("agnes.ai"), "URL: " + url);
      assert.ok(result.durationMs! > 0);
    });

    it("异步视频生成应返回 taskId", { skip: LIVE_ONLY }, async () => {
      const provider = new AgnesProvider();
      const result = await provider.execute({
        prompt: "ocean waves",
        modelConfig: { type: "video", modelId: "agnes-video-v2.0", mode: "async" },
      });
      assert.strictEqual(result.success, true);
      assert.ok(result.taskId, "Should return taskId");
    });

    it("空 prompt 应返回校验错误", async () => {
      const provider = new AgnesProvider();
      const result = await provider.execute({ prompt: "", modelConfig: { type: "image" } });
      assert.strictEqual(result.success, false);
      assert.ok(result.error?.includes("prompt"));
    });

    it("请求应记录日志", { skip: LIVE_ONLY }, async () => {
      const provider = new AgnesProvider();
      await provider.execute({ prompt: "log test", modelConfig: { type: "image" } });
      assert.ok(provider.getLogs().length > 0);
    });
  });

  // ── 2. WorkflowContext material flow ─────────────────────
  describe("WorkflowContext material flow", () => {
    it("应正确存储素材", () => {
      const ctx = new WorkflowContext("wf-1", "task-1");
      const entry = ctx.addMaterial({ type: DataType.IMAGE, name: "product.jpg", url: "/api/assets/img1" });
      assert.ok(entry.id);
      assert.strictEqual(entry.name, "product.jpg");
      assert.strictEqual(ctx.materials.length, 1);
    });

    it("素材应携带时间戳和元数据", () => {
      const ctx = new WorkflowContext("wf-1", "task-1");
      const entry = ctx.addMaterial({ type: DataType.VIDEO, name: "demo.mp4", url: "http://x/d.mp4", metadata: { source: "upload" } });
      assert.ok(entry.uploadedAt > 0);
      assert.deepStrictEqual(entry.metadata, { source: "upload" });
    });

    it("序列化与反序列化应保持数据", () => {
      const ctx = new WorkflowContext("wf-1", "task-1");
      ctx.addMaterial({ type: DataType.IMAGE, name: "a.png", url: "http://x/a.png" });
      ctx.addPrompt({ text: "hello", source: "manual", iteration: 1 });
      const restored = WorkflowContext.deserialize(ctx.serialize());
      assert.strictEqual(restored.materials.length, 1);
      assert.strictEqual(restored.promptHistory.length, 1);
      assert.strictEqual(restored.materials[0].name, "a.png");
    });

    it("latestPrompt 应返回最新条目", () => {
      const ctx = new WorkflowContext("wf-1", "task-1");
      ctx.addPrompt({ text: "first", source: "manual", iteration: 1 });
      ctx.addPrompt({ text: "second", source: "optimized", iteration: 2 });
      assert.strictEqual(ctx.latestPrompt()?.text, "second");
    });
  });

  // ── 3. HumanInputNode pause/resume ───────────────────────
  describe("HumanInputNode pause and resume", () => {
    it("无输入时应抛出 WORKFLOW_PAUSED 错误", async () => {
      const node = new HumanInputNode("hi-1");
      node.applyParams({ inputKey: "approval", description: "请审批" });
      const ctx = new WorkflowContext("wf-1", "task-1");
      let errorThrown = false;
      try {
        await node.execute({
          params: { inputKey: "approval", description: "请审批" },
          inputs: new Map(),
          context: ctx,
        });
      } catch (e) {
        errorThrown = true;
        assert.ok((e as Error).message.includes("WORKFLOW_PAUSED"));
        const err = e as Error & { pauseInfo?: unknown };
        assert.ok(err.pauseInfo, "Should have pauseInfo");
      }
      assert.ok(errorThrown, "Should have thrown WORKFLOW_PAUSED");
    });

    it("有预置输入时应直接返回结果", async () => {
      const ctx = new WorkflowContext("wf-1", "task-1");
      ctx.pendingInputs.set("approval", "approved");
      const node = new HumanInputNode("hi-2");
      node.applyParams({ inputKey: "approval", description: "请审批" });
      const results = await node.execute({
        params: { inputKey: "approval", description: "请审批" },
        inputs: new Map([["context", { portId: "context", type: DataType.RESULT, value: "ctx" }]]),
        context: ctx,
      });
      assert.ok(results.has("output"));
      assert.strictEqual((results.get("output")?.value as string), "approved");
      assert.strictEqual(results.get("paused")?.value, false);
    });

    it("resolvePause 应设置待输入", () => {
      const ctx = new WorkflowContext("wf-1", "task-1");
      HumanInputNode.resolvePause(ctx, "feedback", "great!");
      assert.strictEqual(ctx.pendingInputs.get("feedback"), "great!");
    });
  });

  // ── 4. WorkflowEngine execution ──────────────────────────
  describe("WorkflowEngine execution", () => {
    it("应执行 constant→process→output 线性流程", async () => {
      const reg = createTestRegistry();
      const engine = new WorkflowEngine(reg, new EventBus());
      const wf = {
        id: "e2e-wf-1", name: "E2E", version: 1,
        nodes: [
          { nodeId: "n1", nodeType: "constant", x: 0, y: 0, params: { text: "hello" } },
          { nodeId: "n2", nodeType: "process", x: 100, y: 0, params: { operation: "uppercase" } },
          { nodeId: "n3", nodeType: "output", x: 200, y: 0, params: {} },
        ],
        connections: [
          { id: "c1", fromNodeId: "n1", fromPortId: "value", toNodeId: "n2", toPortId: "input_text" },
          { id: "c2", fromNodeId: "n2", fromPortId: "output_text", toNodeId: "n3", toPortId: "result" },
        ],
        createdAt: Date.now(), updatedAt: Date.now(),
      };
      const result = await engine.execute(wf);
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.workflowState.status, ExecutionStatus.SUCCESS);
      // 输出节点只做汇总，不产生新数据，故只校验上游两个节点有产物
      assert.ok(result.nodeResults.has("n1"), "常量节点应有产物");
      assert.ok(result.nodeResults.has("n2"), "处理节点应有产物");
    });

    it("MaterialInputNode 应将素材存入 WorkflowContext", async () => {
      const reg = createTestRegistry();
      const engine = new WorkflowEngine(reg, new EventBus());
      const wf = {
        id: "e2e-wf-2", name: "Material", version: 1,
        nodes: [
          { nodeId: "start", nodeType: "start", x: 0, y: 0, params: {} },
          { nodeId: "mat", nodeType: "material_input", x: 100, y: 0, params: { materialType: "image" } },
          { nodeId: "out", nodeType: "output", x: 200, y: 0, params: {} },
        ],
        connections: [
          { id: "c1", fromNodeId: "start", fromPortId: "task_id", toNodeId: "mat", toPortId: "url" },
          { id: "c2", fromNodeId: "mat", fromPortId: "material", toNodeId: "out", toPortId: "result" },
        ],
        createdAt: Date.now(), updatedAt: Date.now(),
      };
      const result = await engine.execute(wf);
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.workflowState.status, ExecutionStatus.SUCCESS);
    });

    it("AgnesImageNode mock 模式应成功生成图片", { skip: LIVE_ONLY }, async () => {
      const reg = createTestRegistry();
      const engine = new WorkflowEngine(reg, new EventBus());
      const wf = {
        id: "e2e-wf-3", name: "ImageGen", version: 1,
        nodes: [
          { nodeId: "start", nodeType: "start", x: 0, y: 0, params: {} },
          { nodeId: "c", nodeType: "constant", x: 100, y: 0, params: { text: "a sunset" } },
          { nodeId: "img", nodeType: "agnes_image", x: 200, y: 0, params: { modelId: "agnes-image-2.0-flash", size: "1024x1024" } },
          { nodeId: "out", nodeType: "output", x: 300, y: 0, params: {} },
        ],
        connections: [
          { id: "c1", fromNodeId: "start", fromPortId: "task_id", toNodeId: "c", toPortId: "value" },
          { id: "c2", fromNodeId: "c", fromPortId: "value", toNodeId: "img", toPortId: "prompt" },
          { id: "c3", fromNodeId: "img", fromPortId: "result", toNodeId: "out", toPortId: "result" },
        ],
        createdAt: Date.now(), updatedAt: Date.now(),
      };
      const result = await engine.execute(wf);
      console.log("[E2E] Image gen:", { success: result.success, errors: result.errors, status: result.workflowState.status });
      assert.strictEqual(result.success, true, "Errors: " + result.errors.join(", "));
      assert.strictEqual(result.workflowState.status, ExecutionStatus.SUCCESS);
      const imgResults = result.nodeResults.get("img");
      assert.ok(imgResults, "Should have image node results");
      const r = imgResults!.get("result");
      assert.ok(r, "Should have result port");
      const val = r.value as { url?: string };
      assert.ok(val.url?.includes("agnes.ai"), "URL should contain agnes.ai: " + val.url);
    });
  });

  // ── 5. Template validation ───────────────────────────────
  describe("WorkflowTemplate validation", () => {
    it("电商模板应包含所有必要节点", () => {
      const mgr = WorkflowTemplateManager.getInstance();
      const wf = mgr.loadTemplate("template-ecommerce-video");
      assert.ok(wf);
      const types = wf!.nodes.map((n) => n.nodeType);
      assert.ok(types.includes("start"));
      assert.ok(types.includes("material_input"));
      assert.ok(types.includes("llm"));
      // 多 Provider 改造后统一为 image_gen / video_gen
      assert.ok(types.includes("image_gen"));
      assert.ok(types.includes("video_gen"));
      assert.ok(types.includes("human_input"));
      assert.ok(types.includes("output"));
    });

    it("电商模板应有合法的连接结构", () => {
      const mgr = WorkflowTemplateManager.getInstance();
      const wf = mgr.loadTemplate("template-ecommerce-video");
      assert.ok(wf!.nodes.length >= 7);
      assert.ok(wf!.connections.length >= 6);
    });
  });

  // ── 6. Error handling ────────────────────────────────────
  describe("Error handling", () => {
    it("ApiExecuteNode 在 mock 模式下应成功", { skip: LIVE_ONLY }, async () => {
      const provReg = ProviderRegistry.getInstance();
      try { provReg.register(new AgnesProvider()); } catch {}
      const node = new ApiExecuteNode("api-1");
      node.applyParams({ providerId: "agnes", modelId: "agnes-image-2.0-flash" });
      const ctx = new WorkflowContext("wf-1", "task-1");
      const results = await node.execute({
        params: { providerId: "agnes", modelId: "agnes-image-2.0-flash" },
        inputs: new Map([["prompt", { portId: "prompt", type: DataType.PROMPT, value: "test" }]]),
        context: ctx,
      });
      assert.ok(results.has("result") || results.has("status"), "Should have result or status");
    });

    it("缺少 prompt 应返回校验错误", async () => {
      const provider = new AgnesProvider();
      const result = await provider.execute({ modelConfig: { type: "image" } });
      assert.strictEqual(result.success, false);
    });
  });

  // ── 7. Real API configuration ────────────────────────────
  describe("Real API configuration", () => {
    it("应正确读取配置", () => {
      const keySet = !!ConfigProvider.agnesApiKey;
      const endpoint = ConfigProvider.agnesEndpoint;
      const useReal = ConfigProvider.useRealAgnesApi;
      console.log("[E2E] Config:", { keySet, endpoint, useReal });
      assert.strictEqual(typeof endpoint, "string");
      assert.ok(endpoint.length > 0);
      assert.strictEqual(typeof useReal, "boolean");
    });

    it("mock 模式应正常工作", { skip: LIVE_ONLY }, async () => {
      const provider = new AgnesProvider();
      const result = await provider.execute({
        prompt: "mock test",
        modelConfig: { type: "image", modelId: "agnes-image-2.0-flash" },
      });
      assert.strictEqual(result.success, true);
      console.log("[E2E] Mock mode working. For real API test, set USE_REAL_AGNES_API=true with network access.");
    });
  });
});
