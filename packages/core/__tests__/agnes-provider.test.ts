import { describe, it, beforeEach, afterEach } from "node:test";
import { strict as assert } from "node:assert";
import {
  AgnesProvider,
  ProviderRegistry,
  ModelRegistry,
  ApiExecuteNode,
  WorkflowContext,
  WorkflowEngine,
  NodeRegistry,
  StartNode,
  ConstantNode,
  AGNES_IMAGE_MODEL,
  AGNES_VIDEO_MODEL,
  DataType,
  ConfigProvider,
} from "../src/index.ts";

/**
 * 以下用例会真实调用 Agnes 接口，未配置凭据时整体跳过。
 * 需要验证时：AGNES_API_KEY=xxx USE_REAL_AGNES_API=true npm test
 */
const LIVE_AGNES = process.env.USE_REAL_AGNES_API === "true" && !!process.env.AGNES_API_KEY;
const LIVE_ONLY: false | string = LIVE_AGNES
  ? false
  : "需要真实 Agnes 凭据（AGNES_API_KEY + USE_REAL_AGNES_API=true）";

function safeRegisterModel(model: { modelId: string }): void {
  try { ModelRegistry.getInstance().register(model); } catch { /* singleton reuse */ }
}

function setupTestRegistry(): NodeRegistry {
  const reg = new NodeRegistry();
  reg.registerConstructor("start", StartNode);
  reg.registerConstructor("constant", ConstantNode);
  reg.registerConstructor("api_execute", ApiExecuteNode);
  return reg;
}

describe("AgnesProvider", { skip: LIVE_ONLY }, () => {
  let provider: AgnesProvider;
  let reg: ProviderRegistry;

  beforeEach(() => {
    provider = new AgnesProvider();
    reg = ProviderRegistry.getInstance();
    reg.register(provider);
    safeRegisterModel(AGNES_IMAGE_MODEL);
    safeRegisterModel(AGNES_VIDEO_MODEL);
  });

  afterEach(() => {
    reg.unregister("agnes");
    provider.clearLogs();
  });

  it("同步图片生成应返回 URL 和 success=true", async () => {
    const result = await provider.execute({
      prompt: "a sunset over mountains",
      modelConfig: { type: "image" },
    });
    assert.strictEqual(result.success, true);
    assert.ok(result.result);
    assert.ok(result.durationMs! > 0);
    const output = result.result.output;
    const url = (output.value as { url: string }).url;
    assert.ok(url.includes("agnes.ai"), "URL should contain agnes.ai, got: " + url);
  });

  it("异步模式应返回 taskId 且 status=processing", async () => {
    const result = await provider.execute({
      prompt: "a video of flowing water",
      modelConfig: { type: "video", mode: "async" },
    });
    assert.strictEqual(result.success, true);
    assert.ok(result.taskId, "应返回 taskId");
    assert.ok(result.durationMs! >= 0);
  });

  it("queryStatus 应返回已完成的任务", async () => {
    const taskResult = await provider.execute({
      prompt: "async test",
      modelConfig: { type: "image", mode: "async" },
    });
    assert.ok(taskResult.taskId);
    await new Promise((r) => setTimeout(r, 600));
    const status = await provider.queryStatus(taskResult.taskId!);
    assert.strictEqual(status.status, "completed");
    assert.ok(status.result);
  });

  it("params.error=test 应返回失败结果（模拟错误）", async () => {
    const result = await provider.execute({
      prompt: "test error",
      modelConfig: { type: "image" },
      params: { error: "test" },
    });
    assert.strictEqual(result.success, false);
    assert.ok(result.error);
  });
});

describe("AgnesProvider full flow via ApiExecuteNode", { skip: LIVE_ONLY }, () => {
  let provider: AgnesProvider;
  let reg: ProviderRegistry;

  beforeEach(() => {
    provider = new AgnesProvider();
    reg = ProviderRegistry.getInstance();
    reg.register(provider);
    safeRegisterModel(AGNES_IMAGE_MODEL);
    safeRegisterModel(AGNES_VIDEO_MODEL);
  });

  afterEach(() => {
    reg.unregister("agnes");
    provider.clearLogs();
  });

  it("同步生成图片应返回 result 和 success 状态", async () => {
    const node = new ApiExecuteNode("api-agnes-1");
    const ctx = new WorkflowContext("wf-1", "task-1");
    const results = await node.execute({
      params: { providerId: "agnes", modelId: "agnes-image-v1" },
      inputs: new Map([
        ["prompt", { portId: "prompt", type: DataType.PROMPT, value: "a golden retriever in a field" }],
      ]),
      context: ctx,
    });
    assert.ok(results.has("result"), "应输出 result 端口");
    assert.strictEqual(results.get("status")?.value, "success");
    assert.ok(ctx.generationResults.length > 0, "应记录生成历史");
  });

  it("异步生成应返回 taskId 和 pending 状态", async () => {
    const node = new ApiExecuteNode("api-agnes-2");
    const ctx = new WorkflowContext("wf-1", "task-2");
    const results = await node.execute({
      params: { providerId: "agnes", modelId: "agnes-video-v1" },
      inputs: new Map([
        ["prompt", { portId: "prompt", type: DataType.PROMPT, value: "ocean waves" }],
        ["model_config", { portId: "model_config", type: DataType.MODEL_CONFIG, value: { type: "video", mode: "async" } }],
      ]),
      context: ctx,
    });
    assert.ok(results.has("task_id"), "应输出 task_id 端口");
    assert.strictEqual(results.get("status")?.value, "pending");
    assert.ok(results.get("task_id")?.value, "taskId 不应为空");
  });

  it("带图片和参数输入应透传到 Provider", async () => {
    const node = new ApiExecuteNode("api-agnes-3");
    const ctx = new WorkflowContext("wf-1", "task-3");
    const results = await node.execute({
      params: { providerId: "agnes", modelId: "agnes-image-v1" },
      inputs: new Map([
        ["prompt", { portId: "prompt", type: DataType.PROMPT, value: "stylized portrait" }],
        ["image", { portId: "image", type: DataType.IMAGE, value: "https://example.com/ref.jpg" }],
        ["params", { portId: "params", type: DataType.PARAMS, value: { steps: 50, guidance: 10 } }],
        ["model_config", { portId: "model_config", type: DataType.MODEL_CONFIG, value: { type: "image" } }],
      ]),
      context: ctx,
    });
    assert.ok(results.has("result"));
    assert.strictEqual(results.get("status")?.value, "success");
  });
});

describe("AgnesProvider integration with WorkflowEngine", { skip: LIVE_ONLY }, () => {
  let provider: AgnesProvider;
  let reg: ProviderRegistry;
  let nodeReg: NodeRegistry;
  let engine: WorkflowEngine;

  beforeEach(() => {
    provider = new AgnesProvider();
    reg = ProviderRegistry.getInstance();
    nodeReg = setupTestRegistry();
    reg.register(provider);
    safeRegisterModel(AGNES_IMAGE_MODEL);
    engine = new WorkflowEngine(nodeReg);
  });

  afterEach(() => {
    reg.unregister("agnes");
    provider.clearLogs();
  });

  it("线性工作流 ConstantNode  ApiExecuteNode 应完整执行", async () => {
    const workflow = {
      id: "wf-agnes-integration",
      name: "Agnes Integration Test",
      nodes: [
        { nodeId: "prompt", nodeType: "constant", params: { text: "a mystical forest with golden light", dataType: "text" }, x: 0, y: 0 },
        { nodeId: "api", nodeType: "api_execute", params: { providerId: "agnes", modelId: "agnes-image-v1" }, x: 200, y: 0 },
      ],
      connections: [
        { id: "c1", fromNodeId: "prompt", fromPortId: "value", toNodeId: "api", toPortId: "prompt" },
      ],
    };

    const result = await engine.execute(workflow);
    assert.strictEqual(result.success, true, "执行失败: " + result.errors.join(", "));
    const apiResults = result.nodeResults.get("api");
    assert.ok(apiResults, "ApiExecuteNode 应有结果");
    assert.ok(apiResults!.has("result"), "应有 result 输出");
    assert.strictEqual(apiResults!.get("status")?.value, "success");
  });
});

describe("AgnesProvider 未配置凭据时的行为", () => {
  it("参数里带 error 时应返回失败结果", async () => {
    const provider = new AgnesProvider();
    const reg = ProviderRegistry.getInstance();
    reg.register(provider);
    safeRegisterModel(AGNES_IMAGE_MODEL);

    const result = await provider.execute({
      prompt: "test retry error",
      modelConfig: { type: "image" },
      params: { error: "429-simulated" },
    });
    assert.strictEqual(result.success, false);
    assert.ok(result.error, "应带回错误信息");

    reg.unregister("agnes");
    provider.clearLogs();
  });

  it("没有 API Key 时明确失败，绝不返回假数据", async () => {
    const provider = new AgnesProvider();
    const reg = ProviderRegistry.getInstance();
    reg.register(provider);
    safeRegisterModel(AGNES_IMAGE_MODEL);

    const result = await provider.execute({
      prompt: "a sunset",
      modelConfig: { type: "image" },
    });

    // 设计约定：宁可报错，也不生成占位图或假 URL
    if (LIVE_AGNES) {
      assert.strictEqual(result.success, true);
    } else {
      assert.strictEqual(result.success, false);
      assert.ok(
        result.error && /API|Key|key/.test(result.error),
        `错误信息应指向缺少凭据，实际: ${result.error}`,
      );
    }

    reg.unregister("agnes");
    provider.clearLogs();
  });
});
