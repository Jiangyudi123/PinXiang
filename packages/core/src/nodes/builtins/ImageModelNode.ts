import { BaseNode } from "../BaseNode.ts";
import { DataType } from "../../types/data-types.ts";
import type { NodeResult } from "../../types/execution-types.ts";
import type { NodeDefinition } from "../../types/workflow-types.ts";
import type { NodeExecutionContext } from "../BaseNode.ts";
import { ProviderRegistry } from "../../providers/ProviderRegistry.ts";
import type { IApiProvider, ProviderOptions } from "../../providers/types.ts";
import { LLM_PROVIDER_OPTIONS, BULK_IMAGE_MODELS } from "./llmCommon.ts";

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 40;

/**
 * ImageModelNode — 图像模型节点（配置 + 生成一体）
 *
 * 接收上游：model_config（来自其他 model 节点）、prompt、image、params。
 * 有 prompt 输入时执行图像生成；否则将 model_config 透传（兼容纯配置流水线）。
 */
export class ImageModelNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "image_model",
    label: "图像模型",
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
      { key: "modelId", label: "模型", type: "select", default: "", options: BULK_IMAGE_MODELS.map((m) => ({ label: m.label, value: m.value })) },
      { key: "apiUrl", label: "自定义 API URL", type: "string", default: "" },
      { key: "apiKey", label: "自定义 API Key", type: "string", default: "" },
      { key: "size", label: "尺寸", type: "string", default: "1024x1024" },
      { key: "numImages", label: "数量", type: "number", default: 1 },
    ],
    icon: "",
    description: "配置并执行图像 AI 生成（接收 prompt + 参考图，输出结果）",
    version: 2,
  };

  constructor(instanceId: string) {
    super(instanceId, "image_model", ImageModelNode.DEFINITION);
  }

  private async _pollImage(
    provider: IApiProvider,
    taskId: string,
    prompt: string,
    modelId: string,
    size: string,
    numImages: number,
    startTime: number,
    context: NodeExecutionContext,
    providerId: string,
  ): Promise<Map<string, NodeResult>> {
    for (let i = 0; i < MAX_POLL_ATTEMPTS; i++) {
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      try {
        const status = await provider.queryStatus(taskId);
        if (status.status === "completed" && status.result) {
          // 新格式：value = {url,type,prompt,...}（NodeOutput.value）
          // 老格式：value = {output: {url}}（provider 早期返回嵌套 output 对象）
          const valueObj = status.result.value as any;
          const output = valueObj?.output ?? valueObj ?? {};
          const url = output?.url ?? "";
          const durationMs = Date.now() - startTime;
          const iteration = context.context.generationResults.length + 1;
          const versionId = "gen-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
          context.context.addResult({
            iteration,
            versionId,
            modelId,
            promptId: context.context.latestPrompt()?.id ?? "",
            paramsSnapshotId: context.context.latestParams()?.id ?? "",
            outputUrl: url,
            outputType: DataType.IMAGE,
            durationMs,
            status: "success",
          });
          context.context.addGenerationVersion({
            versionId,
            iteration,
            executionId: context.context.taskId,
            nodeId: this.instanceId,
            promptId: context.context.latestPrompt()?.id ?? "",
            paramsSnapshotId: context.context.latestParams()?.id ?? "",
            modelId,
            outputUrl: url,
            outputType: DataType.IMAGE,
            status: "success",
          });
          const results = new Map<string, NodeResult>();
          results.set("result", {
            portId: "result",
            type: DataType.RESULT,
            value: { url, prompt, modelId, size, numImages, durationMs },
            metadata: { modelId, provider: providerId, durationMs },
          });
          results.set("status", { portId: "status", type: DataType.TEXT, value: "success" });
          return results;
        }
        if (status.status === "failed") throw new Error(status.error ?? "图像生成失败");
      } catch (e) {
        if (i === MAX_POLL_ATTEMPTS - 1) throw e;
      }
    }
    throw new Error(`ImageModelNode: polling timeout (taskId=${taskId})`);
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

    // 有 prompt 输入时执行生成；否则返回配置透传
    const promptResult = ctx.inputs.get("prompt");
    if (!promptResult || !String(promptResult.value ?? "").trim()) {
      return results;
    }

    const promptText = String(promptResult.value);
    const imageDataInput = ctx.inputs.get("image");
    let imageData = null;
    if (imageDataInput) {
      const imgVal = imageDataInput.value;
      const url = typeof imgVal === "string" ? imgVal : (imgVal as any)?.url ?? "";
      if (url) imageData = { url, type: DataType.IMAGE };
    }
    // 兜底：从 params 输入取 url
    const paramsInput = ctx.inputs.get("params");
    if (!imageData && paramsInput) {
      const pv = paramsInput.value as any;
      const url = typeof pv === "string" ? pv : (pv?.url ?? "");
      if (url) imageData = { url, type: DataType.IMAGE };
    }

    const size = String(config.size ?? nodeParams.size ?? "1024x1024");
    const numImages = Number(config.numImages ?? nodeParams.numImages ?? 1);
    const mode = String((nodeParams as any).mode ?? "sync");
    const maxRetries = Number((nodeParams as any).maxRetries ?? 3);

    const selfProviderId = String(config.providerId || "");
    const selfModelId = String(config.modelId || "");
    const providerIdRaw = String(config.providerId || selfProviderId || "");
    if (!providerIdRaw) throw new Error("ImageModelNode: 未选择 Provider，请在节点参数里选一个 Provider（不默认 agnes，避免静默回退）");
    const modelIdRaw = String(config.modelId || selfModelId || "");
    if (!modelIdRaw) throw new Error("ImageModelNode: 未选择模型，请在节点参数里选一个模型");
    // 按 modelId 分路由，避免"选 GPT 却发给 agnes 接口"的错位（与 AgnesImageNode 行为一致）
    const { _routeProviderByModelId } = await import("./AgnesImageNode.ts");
    const providerId = _routeProviderByModelId(providerIdRaw, modelIdRaw, "image");
    const apiUrl = String((config.apiUrl as any) ?? "");
    const apiKey = String((config.apiKey as any) ?? "");

    const providerReg = ProviderRegistry.getInstance();
    const provider = providerReg.get(providerId);
    if (!provider) throw new Error(`ImageModelNode: Provider ${providerId} not registered`);

    const options: ProviderOptions = {};
    if (apiUrl) options.apiEndpoint = apiUrl;
    if (apiKey) options.apiKey = apiKey;

    const startTime = Date.now();
    let lastError: string | undefined;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const result = await provider.execute(
          {
            prompt: promptText,
            image: imageData,
            params: { size, n: numImages },
            modelConfig: { modelId: modelIdRaw, provider: providerId, type: "image" },
          },
          options,
        );
        const durationMs = Date.now() - startTime;

        if (result.taskId) {
          if (mode === "sync") {
            const polled = await this._pollImage(
              provider, result.taskId, promptText, modelIdRaw, size, numImages, startTime, ctx, providerId,
            );
            return polled;
          }
          // async_poll mode
          const pauseInfo = {
            nodeId: this.instanceId,
            asyncTaskId: result.taskId,
            providerId,
            description: "图像生成任务已提交，等待轮询完成",
            timestamp: Date.now(),
          };
          const atm = (ctx as any).asyncTaskManager;
          if (atm) {
            try {
              const submitted = await atm.submit({
                executionId: ctx.context.taskId,
                workflowId: ctx.context.workflowId,
                providerId,
                nodeId: this.instanceId,
                submitParams: {
                  prompt: promptText,
                  image: imageData,
                  modelConfig: { modelId: modelIdRaw, provider: providerId, type: "image" },
                  params: { size, n: numImages, mode: "async_poll" },
                },
                remoteTaskId: result.taskId,
              });
              pauseInfo.asyncTaskId = submitted?.taskId ?? result.taskId;
            } catch (e) {
              console.error(`[ImageModelNode] Async task submit failed: ${e}`);
            }
          }
          const error = new Error((ImageModelNode as any).ASYNC_PAUSED ?? "ASYNC_PAUSED") as Error & { pauseInfo: typeof pauseInfo };
          error.pauseInfo = pauseInfo;
          throw error;
        }

        if (result.success && result.result) {
          const output = result.result["output"];
          // provider 正常返回 {output: NodeOutput}：取 output.value.url
          // 兼容：个别 provider 把 url 直接挂在 output.url 上
          let url = "";
          if (typeof output === "object" && output !== null) {
            const nodeOutput = output as any;
            url = nodeOutput.value?.url ?? nodeOutput.url ?? "";
          } else {
            url = String(output ?? "");
          }
          const iteration = ctx.context.generationResults.length + 1;
          const versionId = "gen-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
          ctx.context.addResult({
            iteration,
            versionId,
            modelId: modelIdRaw,
            promptId: ctx.context.latestPrompt()?.id ?? "",
            paramsSnapshotId: ctx.context.latestParams()?.id ?? "",
            outputUrl: url,
            outputType: DataType.IMAGE,
            durationMs,
            status: "success",
          });
          ctx.context.addGenerationVersion({
            versionId,
            iteration,
            executionId: ctx.context.taskId,
            nodeId: this.instanceId,
            promptId: ctx.context.latestPrompt()?.id ?? "",
            paramsSnapshotId: ctx.context.latestParams()?.id ?? "",
            modelId: modelIdRaw,
            outputUrl: url,
            outputType: DataType.IMAGE,
            status: "success",
          });
          const nr = new Map<string, NodeResult>();
          // 回显元数据透传（与 AgnesImageNode 一致）
          const providerMeta = (typeof output === "object" && output !== null ? (output as any).metadata : {}) ?? {};
          nr.set("result", {
            portId: "result",
            type: DataType.RESULT,
            value: { url, prompt: promptText, modelId: modelIdRaw, size, numImages, durationMs, providerId },
            metadata: {
              modelId: modelIdRaw, provider: providerId, durationMs,
              ...(providerMeta.modelEchoed ? {
                modelEchoed: providerMeta.modelEchoed,
                echoSource: providerMeta.echoSource,
                mock: providerMeta.mock,
              } : {}),
            },
          });
          nr.set("status", { portId: "status", type: DataType.TEXT, value: "success" });
          return nr;
        }
        throw new Error(result.error ?? "API returned no result");
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (attempt < maxRetries) await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
    throw new Error(`出图失败（已重试 ${(this as any).__retryCount ?? 3} 次）。最后一次错误：${lastError}`);
  }
}
