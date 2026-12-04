import { BaseNode } from "../BaseNode.ts";
import { DataType } from "../../types/data-types.ts";
import type { NodeResult } from "../../types/execution-types.ts";
import type { NodeDefinition } from "../../types/workflow-types.ts";
import type { NodeExecutionContext } from "../BaseNode.ts";
import { ProviderRegistry } from "../../providers/ProviderRegistry.ts";
import type { IApiProvider, ProviderOptions } from "../../providers/types.ts";
// 复用 AgnesVideoNode 中已抽取的共享执行逻辑（含同步/异步轮询、重试、异步任务提交）
import { executeVideoGeneration } from "./AgnesVideoNode.ts";
import { LLM_PROVIDER_OPTIONS } from "./llmCommon.ts";

/**
 * VideoModelNode — 视频模型节点（配置 + 生成一体）
 *
 * 接收上游：model_config、prompt、image、params。
 * 有 prompt 输入时调用共享执行逻辑；否则透传 model_config（兼容纯配置流水线）。
 */
export class VideoModelNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "video_model",
    label: "视频模型",
    category: "Model",
    inputs: [
      { id: "model_config", name: "model_config", type: DataType.MODEL_CONFIG, optional: true },
      { id: "prompt", name: "prompt", type: DataType.PROMPT, optional: true },
      { id: "image", name: "image", type: DataType.IMAGE, optional: true },
      { id: "params", name: "params", type: DataType.PARAMS, optional: true },
    ],
    outputs: [
      { id: "model_config", name: "model_config", type: DataType.MODEL_CONFIG },
      { id: "provider", name: "provider", type: DataType.TEXT, optional: true },
      { id: "model_id", name: "model_id", type: DataType.TEXT, optional: true },
      { id: "result", name: "result", type: DataType.RESULT, optional: true },
      { id: "status", name: "status", type: DataType.TEXT, optional: true },
      { id: "task_id", name: "task_id", type: DataType.TASK_ID, optional: true },
    ],
    params: [
      { key: "providerId", label: "Provider", type: "select", default: "", options: LLM_PROVIDER_OPTIONS.map((o) => ({ label: o.label, value: o.value })) },
      { key: "modelId", label: "模型", type: "select", default: "", options: [
        { label: "Agnes Video 2.5 Flash", value: "agnes-video-2.5-flash" },
        { label: "Agnes Video V2.0", value: "agnes-video-v2.0" },
        { label: "Hailuo 2.3", value: "minimax-hailuo-2.3" },
        { label: "Hailuo 02", value: "minimax-hailuo-02" },
        { label: "Vidu Q3 Pro", value: "viduq3-pro" },
        { label: "Vidu Q3 Turbo", value: "viduq3-turbo" },
        { label: "H3 海螺3.0", value: "MiniMax-H3" },
        { label: "Seedance 2.5", value: "seedance-2.5" },
        { label: "Seedance 2.0", value: "seedance-2.0" },
        { label: "Seedance 1.5 Pro", value: "seedance-1.5-pro" },
        { label: "Wan 2.7 万相", value: "wan2.7-video" },
        { label: "Wan 3.0", value: "wan3.0-video" },
        { label: "Luma Ray 3.2", value: "luma-ray-3.2" },
        { label: "Luma Ray 2", value: "luma-ray-2" },
        { label: "Runway Gen-4.5", value: "runway-gen-4.5" },
        { label: "Runway Gen-4", value: "runway-gen-4" },
      ]},
      { key: "apiUrl", label: "自定义 API URL", type: "string", default: "" },
      { key: "apiKey", label: "自定义 API Key", type: "string", default: "" },
      { key: "duration", label: "时长", type: "number", default: 5 },
      { key: "size", label: "尺寸", type: "string", default: "1088x832" },
    ],
    icon: "",
    description: "配置并执行视频 AI 生成（接收 prompt + 参考图，输出结果）",
    version: 2,
  };

  constructor(instanceId: string) {
    super(instanceId, "video_model", VideoModelNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const incomingConfig = ctx.inputs.get("model_config");
    const nodeParams = ctx.params as Record<string, unknown>;

    const config: Record<string, unknown> = {
      ...(incomingConfig ? (typeof incomingConfig.value === "object" ? incomingConfig.value : {}) : {}),
      ...nodeParams,
    };

    const results = new Map<string, NodeResult>();
    results.set("model_config", { portId: "model_config", type: DataType.MODEL_CONFIG, value: config, metadata: {} });
    if (config.providerId) {
      results.set("provider", { portId: "provider", type: DataType.TEXT, value: String(config.providerId), metadata: {} });
    }
    if (config.modelId) {
      results.set("model_id", { portId: "model_id", type: DataType.TEXT, value: String(config.modelId), metadata: {} });
    }

    // 有 prompt 输入时执行生成；否则返回配置透传（兼容纯配置流水线）
    const promptResult = ctx.inputs.get("prompt");
    if (!promptResult || !String(promptResult.value ?? "").trim()) {
      return results;
    }

    const providerId = String(config.providerId || "");
    if (!providerId) throw new Error("VideoModelNode: 未选择 Provider，请在节点参数里选一个 Provider（不默认 agnes，避免静默回退）");
    const modelId = String(config.modelId || "");
    if (!modelId) throw new Error("VideoModelNode: 未选择模型，请在节点参数里选一个模型");
    const apiUrl = String((config.apiUrl as any) ?? "");
    const apiKey = String((config.apiKey as any) ?? "");

    // 注入引擎行为参数到 context.params（让 executeVideoGeneration 读到 mode/maxRetries）
    const engineMode = String((nodeParams as any).mode ?? "sync");
    const engineMaxRetries = Number((nodeParams as any).maxRetries ?? 3);

    // 将 provider/api 凭据写入 context.params 供 executeVideoGeneration 使用
    (ctx.params as any).providerId = providerId;
    (ctx.params as any).modelId = modelId;
    (ctx.params as any).apiUrl = apiUrl;
    (ctx.params as any).apiKey = apiKey;
    (ctx.params as any).mode = engineMode;
    (ctx.params as any).maxRetries = engineMaxRetries;

    // 复用共享执行逻辑（含同步/异步轮询、重试、异步任务提交）
    try {
      const genResults = await executeVideoGeneration(ctx, this.instanceId);
      return genResults;
    } catch (err) {
      // ASYNC_PAUSED 错误需透传给引擎；其他错误包装后抛出
      if ((err as Error & { pauseInfo?: any })?.pauseInfo) throw err;
      throw err;
    }
  }
}
