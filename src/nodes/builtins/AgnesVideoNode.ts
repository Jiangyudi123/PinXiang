import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { IApiProvider, ProviderOptions } from '../../providers/types.ts';
import { _routeProviderByModelId } from './AgnesImageNode.ts';
import { LLM_PROVIDER_OPTIONS } from './llmCommon.ts';

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 40;

/**
 * 将任意输入值归一化为参考图 URL 字符串。
 * 兼容：字符串 URL、{ url } 对象（MaterialInputNode 的 params 输出 / MaterialEntry）
 */
export function normalizeImageUrl(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (typeof v.url === "string") return v.url;
  }
  return "";
}

/**
 * 引擎级执行参数（模式/最大重试）——属于引擎行为，由 SettingsPanel 全局配置驱动，
 * 不应作为节点参数。兼容旧工作流：若节点 params 中显式携带则优先使用。
 */
export interface EngineExecOverrides {
  mode?: string;
  maxRetries?: number;
}

async function _delayStatic(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function _pollVideoStatic(
  provider: IApiProvider, taskId: string, prompt: string, modelId: string, duration: number, size: string,
  startTime: number, context: NodeExecutionContext, providerId: string, nodeId: string,
): Promise<Map<string, NodeResult>> {
  for (let i = 0; i < MAX_POLL_ATTEMPTS; i++) {
    await _delayStatic(POLL_INTERVAL_MS);
    try {
      const status = await provider.queryStatus(taskId);
      if (status.status === 'completed' && status.result) {
        const valueObj = (status.result as any)?.value;
        const output = valueObj?.output ?? valueObj ?? {};
        const url = output?.url ?? (status.result as any)?.url ?? '';
        const durationMs = Date.now() - startTime;
        const iteration = context.context.generationResults.length + 1;
        const versionId = 'gen-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
        context.context.addResult({
          iteration, versionId, modelId,
          promptId: context.context.latestPrompt()?.id ?? '',
          paramsSnapshotId: context.context.latestParams()?.id ?? '',
          outputUrl: url, outputType: DataType.VIDEO, durationMs, status: 'success',
        });
        context.context.addGenerationVersion({
          versionId, iteration, executionId: context.context.taskId, nodeId,
          promptId: context.context.latestPrompt()?.id ?? '',
          paramsSnapshotId: context.context.latestParams()?.id ?? '',
          modelId, outputUrl: url, outputType: DataType.VIDEO, status: 'success',
        });
        const nodeResults = new Map<string, NodeResult>();
        // 回显元数据取法与 AgnesImageNode._pollImage 保持一致：
        // TaskStatus.result 即 NodeOutput（{type,value,metadata}），直接读 .metadata；
        // 兼容老格式 .output.metadata（provider 曾返回 {output: NodeOutput}）
        const videoEcho = (status.result as any)?.metadata ?? (status.result as any)?.output?.metadata ?? {};
        nodeResults.set('result', {
          portId: 'result',
          type: DataType.RESULT,
          value: { url, prompt, modelId, duration, size, durationMs },
          metadata: {
            modelId, provider: providerId, durationMs,
            ...(videoEcho.modelEchoed ? {
              modelEchoed: videoEcho.modelEchoed,
              echoSource: videoEcho.echoSource,
              mock: videoEcho.mock,
            } : {}),
          },
        });
        nodeResults.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
        return nodeResults;
      }
      if (status.status === 'failed') {
        throw new Error(status.error ?? 'Video generation failed');
      }
    } catch (e) {
      if (i === MAX_POLL_ATTEMPTS - 1) throw e;
    }
  }
  throw new Error(`video generation polling timeout (taskId=${taskId})`);
}

/**
 * 视频生成核心执行逻辑（供 video_gen 与 video_model 共用）
 */
export async function executeVideoGeneration(
  context: NodeExecutionContext,
  nodeId: string,
  overrides?: EngineExecOverrides,
): Promise<Map<string, NodeResult>> {
  const duration = Number(context.params.duration ?? 5);
  const size = String(context.params.size ?? '720p');
  // 引擎行为参数：优先取全局引擎覆盖（SettingsPanel），其次节点参数（兼容旧工作流）
  const mode = String(overrides?.mode ?? context.params.mode ?? 'sync');
  const maxRetries = Number(overrides?.maxRetries ?? context.params.maxRetries ?? 3);

  const promptResult = context.inputs.get('prompt');
  if (!promptResult) throw new Error('missing required input prompt');
  const promptText = String(promptResult.value ?? '');

  // 参考图：image 端口优先；其次 params 端口携带的 { url }（MaterialInputNode 的参考图输出）
  const rawImage = context.inputs.get('image')?.value;
  const paramsInput = (context.inputs.get('params')?.value ?? {}) as Record<string, unknown>;
  const imageUrl = normalizeImageUrl(rawImage) || normalizeImageUrl(paramsInput.url);
  const imageData = imageUrl ? { url: imageUrl, type: DataType.IMAGE } : null;

  const inputModelConfig = Object.keys(paramsInput).length > 0 ? paramsInput : {};

  // Provider/model selection with fallback
  const selfProviderId = String((context.params.providerId as any) ?? '');
  const selfModelId = String((context.params.modelId as any) ?? '');
  // D1c：未选 provider/model 时不再静默回退 agnes，直接报错让卖家选
  const providerIdRaw = String((inputModelConfig as any).providerId || selfProviderId || '');
  if (!providerIdRaw) throw new Error('video_gen: 未选择 Provider，请在节点参数里选一个 Provider（不默认 agnes，避免静默回退）');
  const modelId = String((inputModelConfig as any).modelId || selfModelId || '');
  if (!modelId) throw new Error('video_gen: 未选择模型，请在节点参数里选一个模型');
  // 按 modelId 分路由，避免"选 GPT 却发给 agnes 接口"的错位
  const providerId = _routeProviderByModelId(providerIdRaw, modelId, 'video');

  // API 凭据：节点参数里的 providerApiKey/providerBaseUrl 优先于 inputModelConfig
  const nodeApiKey = String((context.params.providerApiKey as any) ?? '');
  const nodeBaseUrl = String((context.params.providerBaseUrl as any) ?? '');
  const apiUrl = String((inputModelConfig as any).apiUrl || nodeBaseUrl || (context.params.apiUrl as any) || '');
  const apiKey = String((inputModelConfig as any).apiKey || nodeApiKey || (context.params.apiKey as any) || '');

  const providerReg = ProviderRegistry.getInstance();
  const provider = providerReg.get(providerId);
  if (!provider) throw new Error('Provider ' + providerId + ' not registered. Check ModelNode config.');

  const options: ProviderOptions = {};
  if (apiUrl) options.apiEndpoint = apiUrl;
  if (apiKey) options.apiKey = apiKey;

  const startTime = Date.now();
  let lastError: string | undefined;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const result = await provider.execute(
        { prompt: promptText, image: imageData, params: { duration, size, mode }, modelConfig: { modelId, provider: providerId, type: 'video' } },
        { timeoutMs: 300000 },
      );
      const durationMs = Date.now() - startTime;

      if (result.taskId) {
        if (mode === 'sync') {
          const polled = await _pollVideoStatic(provider, result.taskId, promptText, modelId, duration, size, startTime, context, providerId, nodeId);
          return polled;
        }
        // async_poll mode: submit to AsyncTaskManager and pause workflow
        const pauseInfo = {
          nodeId,
          asyncTaskId: result.taskId,
          providerId,
          description: '视频生成任务已提交，等待轮询完成',
          timestamp: Date.now(),
        };

        const atm = (context as any).asyncTaskManager;
        if (atm) {
          try {
            const submitted = await atm.submit({
              executionId: context.context.taskId,
              workflowId: context.context.workflowId,
              providerId,
              nodeId,
              submitParams: {
                prompt: promptText,
                image: imageData,
                modelConfig: { modelId, provider: providerId, type: 'video' },
                params: { duration, size, mode: 'async_poll' },
              },
              remoteTaskId: result.taskId,
            });
            pauseInfo.asyncTaskId = submitted?.taskId ?? result.taskId;
          } catch (e) {
            console.error(`[AgnesVideoNode] Failed to submit async task: ${e}`);
          }
        }

        const error = new Error(AgnesVideoNode.ASYNC_PAUSED) as Error & { pauseInfo: typeof pauseInfo };
        error.pauseInfo = pauseInfo;
        throw error;
      }

      if (result.success && result.result) {
        const output = result.result['output'];
        // provider 正常返回 {output: NodeOutput}：取 output.value.url
        // 兼容：个别 provider 把 url 直接挂在 output.url 上
        let url = '';
        let providerMeta: Record<string, unknown> = {};
        if (typeof output === 'object' && output !== null) {
          const nodeOutput = output as any;
          url = nodeOutput.value?.url ?? nodeOutput.url ?? '';
          providerMeta = nodeOutput.metadata ?? {};
        } else {
          url = String(output ?? '');
        }
        const iteration = context.context.generationResults.length + 1;
        const versionId = 'gen-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
        context.context.addResult({
          iteration, versionId, modelId,
          promptId: context.context.latestPrompt()?.id ?? '',
          paramsSnapshotId: context.context.latestParams()?.id ?? '',
          outputUrl: url, outputType: DataType.VIDEO, durationMs, status: 'success',
        });
        context.context.addGenerationVersion({
          versionId, iteration, executionId: context.context.taskId, nodeId,
          promptId: context.context.latestPrompt()?.id ?? '',
          paramsSnapshotId: context.context.latestParams()?.id ?? '',
          modelId, outputUrl: url, outputType: DataType.VIDEO, status: 'success',
        });
        const nodeResults = new Map<string, NodeResult>();
        nodeResults.set('result', {
          portId: 'result',
          type: DataType.RESULT,
          value: { url, prompt: promptText, modelId, duration, size, durationMs },
          metadata: {
            modelId, provider: providerId, durationMs,
            ...(providerMeta.modelEchoed ? {
              modelEchoed: providerMeta.modelEchoed,
              echoSource: providerMeta.echoSource,
              mock: providerMeta.mock,
            } : {}),
          },
        });
        nodeResults.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
        return nodeResults;
      }

      throw new Error(result.error ?? 'API returned no result');
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt < maxRetries) await _delayStatic(1000 * attempt);
    }
  }

  throw new Error(`video generation: 所有重试失败，最后错误: ${lastError}`);
}

/**
 * AgnesVideoNode - 调用 Agnes 视频生成 API
 */
export class AgnesVideoNode extends BaseNode {
  static readonly WORKFLOW_PAUSED = "WORKFLOW_PAUSED";
  static readonly ASYNC_PAUSED = "ASYNC_PAUSED";

  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'video_gen',
    label: '视频生成',
    category: 'Model',
    inputs: [
      { id: 'prompt', name: 'Prompt', type: DataType.PROMPT },
      { id: 'image', name: '参考图', type: DataType.IMAGE, optional: true },
      { id: 'params', name: '参数', type: DataType.PARAMS, optional: true },
    ],
    outputs: [
      { id: 'result', name: '结果', type: DataType.RESULT },
      { id: 'status', name: '状态', type: DataType.TEXT },
      { id: 'task_id', name: '任务ID', type: DataType.TASK_ID, optional: true },
    ],
    params: [
      // D1c：provider 默认空（不选直接报错，不静默回退 agnes）；下拉换 13 家表（接 llmCommon）
      { key: 'providerId', label: 'Provider', type: 'select', default: '', options: LLM_PROVIDER_OPTIONS.map(o => ({ label: o.label, value: o.value })) },
      { key: 'modelId', label: '模型', type: 'select', default: '', options: [
        { label: 'agnes-video-2.5-flash', value: 'agnes-video-2.5-flash' },
        { label: 'agnes-video-v2.0', value: 'agnes-video-v2.0' },
        { label: 'MiniMax-Hailuo-2.3', value: 'minimax-hailuo-2.3' },
        { label: 'MiniMax-Hailuo-02', value: 'minimax-hailuo-02' },
        { label: 'viduq3-pro', value: 'viduq3-pro' },
        { label: 'viduq3-turbo', value: 'viduq3-turbo' },
        { label: 'MiniMax-H3', value: 'MiniMax-H3' },
        { label: 'seedance-2.5', value: 'seedance-2.5' },
        { label: 'seedance-2.0', value: 'seedance-2.0' },
        { label: 'seedance-1.5-pro', value: 'seedance-1.5-pro' },
        { label: 'wan2.7-video', value: 'wan2.7-video' },
        { label: 'wan3.0-video', value: 'wan3.0-video' },
        { label: 'luma-ray-3.2', value: 'luma-ray-3.2' },
        { label: 'luma-ray-2', value: 'luma-ray-2' },
        { label: 'runway-gen-4.5', value: 'runway-gen-4.5' },
        { label: 'runway-gen-4', value: 'runway-gen-4' },
      ]},
      { key: 'duration', label: '时长', type: 'number', default: 5 },
      { key: 'size', label: '尺寸', type: 'string', default: '720p' },
    ],
    icon: 'VIDEO',
    description: '根据模型配置调用指定 Provider 和 Model 生成视频',
    version: 1,
    minVersion: 1,
    maxVersion: 2,
    metadata: { modelType: 'video' },
  };

  constructor(instanceId: string) {
    super(instanceId, 'video_gen', AgnesVideoNode.DEFINITION);
  }

  override async execute(context: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    return executeVideoGeneration(context, this.instanceId);
  }
}
