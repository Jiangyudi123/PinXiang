import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import type { WorkflowContext } from '../../types/workflow-context.ts';
import type { IApiProvider } from '../../providers/types.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import { ModelRegistry } from '../../models/ModelRegistry.ts';

/**
 * ApiExecuteNode 状态API 调用节点（接口框架，Phase 3 接入真实 Provider状态 * 
 * 输入：prompt, image(可状态, params(可状态, model_config(可状态
 * 输出：result, status, task_id(可状态
 */
export class ApiExecuteNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "api_execute",
    label: "API执行",
    category: "Processing",
    inputs: [
      { id: "prompt", name: "Prompt", type: DataType.PROMPT },
      { id: "image", name: "参考图", type: DataType.IMAGE, optional: true },
      { id: "params", name: "参数", type: DataType.PARAMS, optional: true },
      { id: "model_config", name: "模型配置", type: DataType.MODEL_CONFIG, optional: true },
    ],
    outputs: [
      { id: "result", name: "结果", type: DataType.RESULT },
      { id: 'status', name: '状态', type: DataType.TEXT },
      { id: "task_id", name: "任务ID", type: DataType.TASK_ID, optional: true },
    ],
    params: [
      { key: "providerId", label: "Provider", type: "select", default: "" },
      { key: "modelId", label: "模型", type: "select", default: "" },
      { key: "mode", label: "模式", type: "select", default: "sync", options: [{label:"同步",value:"sync"},{label:"异步",value:"async_poll"}] },
      { key: "maxRetries", label: "最大重试次数", type: "number", default: 3 },
    ],
    icon: 'API',
    description: "调用 AI API 生成内容（接口框架）",
  };

  constructor(instanceId: string) {
    super(instanceId, "api_execute", ApiExecuteNode.DEFINITION);
  }

  override async execute(context: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const providerId = String(
      (context.params.providerId as string | undefined) ??
      this.definition.params.find((p) => p.key === "providerId")?.default ?? "",
    );
    const modelId = String(
      (context.params.modelId as string | undefined) ??
      this.definition.params.find((p) => p.key === "modelId")?.default ?? "",
    );
    const maxRetries = Number(
      (context.params.maxRetries as number | undefined) ??
      this.definition.params.find((p) => p.key === "maxRetries")?.default ?? 3,
    );

    const promptResult = context.inputs.get("prompt");
    if (!promptResult) {
      throw new Error(`ApiExecuteNode "${this.instanceId}": missing required input "prompt"`);
    }
    const promptText = String(promptResult.value ?? "");

    // 获取参考图
    const imageInput = context.inputs.get("image");
    const imageData = imageInput ? { url: String(imageInput.value), type: DataType.IMAGE } : null;

    // 获取参数
    const paramsInput = context.inputs.get("params");
    const generationParams = paramsInput ? (paramsInput.value as Record<string, unknown>) : {};

    // 获取模型配置
    const modelConfigInput = context.inputs.get("model_config");
    let modelConfig: Record<string, unknown> = {};
    if (modelConfigInput) {
      modelConfig = modelConfigInput.value as Record<string, unknown>;
    } else if (context.context.currentModel) {
      const modelReg = ModelRegistry.getInstance();
      const def = modelReg.getDefinition((modelConfig["modelId"] as string) ?? modelId);
      if (def) modelConfig = { ...def.defaultParams, modelId: def.modelId, provider: def.provider };
    }

    // 获取 Provider
    const providerReg = ProviderRegistry.getInstance();
    const provider = providerReg.get(providerId);

    // 未注状态Provider 且无配置 状态返回 mock（测试兼容）
    if (!provider) {
      if (!providerId && !modelId) {
        return this._mockResult(context, promptText, generationParams);
      }
      throw new Error(`Provider "${providerId}" not found in registry`);
    }

    // 执行 API 调用（带重试）
    const startTime = Date.now();
    let lastError: string | undefined;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const result = await provider.execute(
          { prompt: promptText, image: imageData, params: generationParams as Record<string, unknown>, modelConfig },
          { timeoutMs: 60000 },
        );
        const durationMs = Date.now() - startTime;

        context.context.addResult({
          versionId: 'gen-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
          iteration: context.context.generationResults.length + 1,
          modelId: modelId || providerId,
          promptId: context.context.latestPrompt()?.id ?? "",
          paramsSnapshotId: context.context.latestParams()?.id ?? "",
          outputUrl: (result.result?.["output"] as { url?: string })?.url ?? "",
          outputType: DataType.IMAGE,
          durationMs,
          status: result.success ? "success" : "failed",
          error: result.error,
        });

        const nodeResults = new Map<string, NodeResult>();
        if (result.success && result.result) {
          nodeResults.set("result", {
            portId: "result", type: DataType.RESULT,
            value: result.result["output"]?.value ?? result.rawResponse,
            metadata: { modelId, providerId, durationMs, iteration: context.context.generationResults.length },
          });
          nodeResults.set("status", { portId: "status", type: DataType.TEXT, value: "success" });
        } else if (result.taskId) {
          nodeResults.set("result", {
            portId: "result", type: DataType.TASK_ID,
            value: result.taskId,
            metadata: { status: "processing", modelId, providerId },
          });
          nodeResults.set("status", { portId: "status", type: DataType.TEXT, value: "pending" });
          nodeResults.set("task_id", { portId: "task_id", type: DataType.TASK_ID, value: result.taskId });
        } else {
          throw new Error(result.error ?? "API call failed");
        }
        return nodeResults;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (attempt < maxRetries) await this._delay(500 * attempt);
      }
    }

    throw new Error(`ApiExecuteNode "${this.instanceId}": 所有重试失败，最后错状态 ${lastError}`);
  }

  private _mockResult(
    context: NodeExecutionContext,
    prompt: string,
    _params: Record<string, unknown>,
  ): Map<string, NodeResult> {
    const results = new Map<string, NodeResult>();
    results.set("result", {
      portId: "result", type: DataType.RESULT,
      value: { url: `https://mock.ai/result/${Date.now()}`, prompt },
      metadata: { modelId: "mock", providerId: "mock", durationMs: 100 },
    });
    results.set("status", { portId: "status", type: DataType.TEXT, value: "success (mock)" });
    return results;
  }

  private _delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}






