import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import { AgnesProvider } from '../../providers/adapters/AgnesProvider.ts';
import { QwenProvider } from '../../providers/adapters/QwenProvider.ts';
import type { IApiProvider, ProviderOptions } from '../../providers/types.ts';
import { LLM_PROVIDER_OPTIONS, BULK_IMAGE_MODELS } from './llmCommon.ts';

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 40;

/**
 * 按 modelId 前缀路由到对应的 provider，保证"选 GPT 就走 openai、选 agnes 就发 agnes 接口"。
 * - 显式指定且与路由结果一致 → 尊重显式指定
 * - 显式指定但与 modelId 不匹配 → 以 modelId 路由为准（并打日志提示，避免静默错位）
 * - modelId 能识别出归属（gpt* / qwen* / flux* / minimax-hailuo* / wan* / seedance* / kling* 等）→ 路由到对应 provider
 * - apigoto 等 OpenAI 兼容中转站的视频模型（minimax-hailuo / wan / seedance / kling / cogvideox / grok / jimeng / veo）
 *   统一由 hailuo provider 处理：未配 HAILUO_API_KEY 时自动回落 OPENAI 通道（apigoto /v1/videos 端点）
 * - 无法识别（如 agnes-* 或空）→ 保持传入的 providerId（默认 agnes）
 */
export function _routeProviderByModelId(explicitProvider: string, modelId: string, _kind: 'image' | 'video'): string {
  const m = String(modelId || '').toLowerCase();
  let routed: string | undefined;
  if (m.startsWith('gpt') || m === 'openai' || m.includes('openai')) routed = 'openai';
  else if (m.startsWith('qwen') || m.includes('qwen')) routed = 'qwen_image';
  else if (m.startsWith('flux')) routed = 'flux';
  else if (m.startsWith('claude') || m.startsWith('anthropic')) routed = 'anthropic';
  else if (m.startsWith('deepseek')) routed = 'deepseek';
  else if (m.startsWith('moonshot')) routed = 'moonshot';
  else if (m.startsWith('glm')) routed = 'zhipu';
  else if (m.startsWith('gemini')) routed = 'gemini';
  else if (m.startsWith('abab')) routed = 'minimax';
  else if (m.startsWith('ep-') || m.startsWith('seedream')) routed = 'seedream';
  else if (m.startsWith('doubao-seedream')) routed = 'seedream';
  // ② 修模型 ID 404 根因：wan/wanx 系图像模型必须路由到 qwen_image（走 DashScope 原生异步端点），
  //    否则落到显式 provider 或视频分支 → 选 agnes + wanx2.1-image 直接 404
  else if (_kind === 'image' && /^(wan|wanx)/.test(m)) routed = 'qwen_image';
  else if (_kind === 'video' && /^(minimax|hailuo|wan|seedance|kling|cogvideox|grok-imagine-video|jimeng-video|veo)/.test(m)) routed = 'hailuo';
  if (!routed) return explicitProvider || 'agnes';
  const reg = ProviderRegistry.getInstance();
  if (!reg.has(routed)) {
    // 目标 provider 未注册（缺对应 API Key）：不再静默退回 agnes（会造成"选 GPT 却跑成 agnes"），
    // 直接抛出带明确指引的错误，让用户去配对应 provider 的 key
    throw new Error(`模型 "${modelId}" 应由 provider "${routed}" 处理，但该 provider 未注册（通常因为缺少对应 API Key，例如 OPENAI_API_KEY）。请配置后重试，或改选已配置 provider 支持的模型。`);
  }
  if (explicitProvider && explicitProvider !== routed) {
    console.warn(`[model routing] 显式 provider "${explicitProvider}" 与 modelId "${modelId}" 归属不一致，已按模型路由为 "${routed}"`);
  }
  return routed;
}
export class AgnesImageNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'image_gen',
    label: '图像生成',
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
      { key: 'providerId', label: 'Provider', type: 'select', default: '', options: [
        ...LLM_PROVIDER_OPTIONS.map(o => ({ label: o.label, value: o.value })),
        { label: 'Seedream', value: 'seedream' },
      ] },
      { key: 'modelId', label: '模型', type: 'select', default: '', options: [
        ...BULK_IMAGE_MODELS.map(m => ({ label: m.label, value: m.value })),
      ] },
      { key: 'size', label: '尺寸', type: 'select', default: '1024x1024', options: [
        { label: '1024x1024', value: '1024x1024' },
        { label: '768x1344', value: '768x1344' },
        { label: '1344x768', value: '1344x768' },
      ]},
      { key: 'numImages', label: '数量', type: 'number', default: 1 },
    ],
    icon: 'IMAGE',
    description: '根据模型配置调用指定 Provider 和 Model 生成图片',
    version: 1, minVersion: 1, maxVersion: 2,
    metadata: { modelType: 'image' },
  };

  constructor(instanceId: string) {
    super(instanceId, 'image_gen', AgnesImageNode.DEFINITION);
  }

  override async execute(context: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const size = String(context.params.size ?? '1024x1024');
    const numImages = Number(context.params.numImages ?? 1);
    const mode = String(context.params.mode ?? 'sync');
    const maxRetries = Number(context.params.maxRetries ?? 3);
    const promptResult = context.inputs.get('prompt');
    if (!promptResult) throw new Error('AgnesImageNode: missing required input prompt');
    const promptText = String(promptResult.value ?? '');
    const imageData = context.inputs.get('image') ? { url: String(context.inputs.get('image')!.value), type: DataType.IMAGE } : null;
    const inputModelConfig = context.inputs.get('params') ? (context.inputs.get('params')!.value as Record<string, unknown>) : {};
    // Issue 1 fix: provider/model selection must not be silently ignored.
    // The "params" input (e.g. from a 生成参数 node) may not carry providerId/modelId,
    // so fall back to this node's own params, then to the agnes defaults.
    const selfProviderId = String((context.params.providerId as any) ?? '');
    const selfModelId = String((context.params.modelId as any) ?? '');
    // 使用 || 而非 ?? 以正确处理空字符串
    // D1c：未选 provider/model 时不再静默回退 agnes，直接报错让卖家选
    const providerIdRaw = String((inputModelConfig as any).providerId || selfProviderId || '');
    if (!providerIdRaw) throw new Error('image_gen: 未选择 Provider，请在节点参数里选一个 Provider（不默认 agnes，避免静默回退）');
    const modelId = String((inputModelConfig as any).modelId || selfModelId || '');
    if (!modelId) throw new Error('image_gen: 未选择模型，请在节点参数里选一个模型');
    // 按 modelId 分路由：不同模型走各自对应的 provider，避免"选 GPT 却发给 agnes 接口"的错位。
    const providerId = _routeProviderByModelId(providerIdRaw, modelId, 'image');
    const apiUrl = String((inputModelConfig as any).apiUrl ?? (context.params.apiUrl as any) ?? '');
    const apiKey = String((inputModelConfig as any).apiKey ?? (context.params.apiKey as any) ?? '');
    const providerReg = ProviderRegistry.getInstance();
    const provider = providerReg.get(providerId); if (!provider) throw new Error('Provider ' + providerId + ' not registered. Check ModelNode config.');
    const options: ProviderOptions = {};
    if (apiUrl) options.apiEndpoint = apiUrl;
    if (apiKey) options.apiKey = apiKey;
    const startTime = Date.now();
    let lastError: string | undefined;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const result = await provider.execute(
          { prompt: promptText, image: imageData, params: { size, n: numImages }, modelConfig: { modelId, provider: providerId, type: 'image' } },
          options);
        const durationMs = Date.now() - startTime;
        if (result.taskId) {
          if (mode === 'sync') { const polled = await this._pollImage(provider, result.taskId, promptText, modelId, size, numImages, startTime, context, providerId); return polled; }
          const nr = new Map<string, NodeResult>();
          nr.set('result', { portId: 'result', type: DataType.TASK_ID, value: result.taskId, metadata: { status: 'queued', modelId, providerId } });
          nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'pending' });
          nr.set('task_id', { portId: 'task_id', type: DataType.TASK_ID, value: result.taskId });
          return nr;
        }
        if (result.success && result.result) {
          const output = result.result['output'];
          const url = typeof output === 'object' ? ((output as any).value?.url ?? (output as any).url ?? '') : String(output ?? '');
          const iteration = context.context.generationResults.length + 1;
          const versionId = 'gen-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
          context.context.addResult({ iteration, versionId, modelId, promptId: context.context.latestPrompt()?.id ?? '', paramsSnapshotId: context.context.latestParams()?.id ?? '', outputUrl: url, outputType: DataType.IMAGE, durationMs, status: 'success' });
          context.context.addGenerationVersion({ versionId, iteration, executionId: context.context.taskId, nodeId: this.instanceId, promptId: context.context.latestPrompt()?.id ?? '', paramsSnapshotId: context.context.latestParams()?.id ?? '', modelId, outputUrl: url, outputType: DataType.IMAGE, status: 'success' });
          const nr = new Map<string, NodeResult>();
          // 把 provider 结果里的回显元数据（modelEchoed/echoSource/mock）透传到节点 port metadata，
          // 供 UI（输出节点回显标签 / 生成历史面板）展示"实际调用的模型"
          const providerMeta = (output as any)?.metadata ?? {};
          nr.set('result', {
            portId: 'result',
            type: DataType.RESULT,
            value: { url, prompt: promptText, modelId, size, numImages, durationMs, providerId },
            metadata: {
              modelId, provider: providerId, durationMs,
              ...(providerMeta.modelEchoed ? {
                modelEchoed: providerMeta.modelEchoed,
                echoSource: providerMeta.echoSource,
                mock: providerMeta.mock,
              } : {}),
            },
          });
          nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
          return nr;
        }
        throw new Error(result.error ?? 'API returned no result');
      } catch (err) { lastError = err instanceof Error ? err.message : String(err); if (attempt < maxRetries) await this._delay(1000 * attempt); }
    }
    throw new Error('出图失败（已重试 ' + ((this as any).__retryCount ?? 3) + ' 次）。最后一次错误：' + lastError);
  }

  private async _pollImage(provider: IApiProvider, taskId: string, prompt: string, modelId: string, size: string, numImages: number, startTime: number, context: NodeExecutionContext, providerId: string): Promise<Map<string, NodeResult>> {
    for (let i = 0; i < MAX_POLL_ATTEMPTS; i++) {
      await this._delay(POLL_INTERVAL_MS);
      try {
        const status = await provider.queryStatus(taskId);
        if (status.status === 'completed' && status.result) {
          // 新格式：value = {url,type,prompt,...}（NodeOutput.value）
          // 老格式：value = {output: {url}}（provider 早期返回嵌套 output 对象）
          const valueObj = status.result.value as any;
          const output = valueObj?.output ?? valueObj ?? {};
          const url = output?.url ?? '';
          const durationMs = Date.now() - startTime;
          const iteration = context.context.generationResults.length + 1;
          const versionId = 'gen-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
          context.context.addResult({ iteration, versionId, modelId, promptId: context.context.latestPrompt()?.id ?? '', paramsSnapshotId: context.context.latestParams()?.id ?? '', outputUrl: url, outputType: DataType.IMAGE, durationMs, status: 'success' });
          context.context.addGenerationVersion({ versionId, iteration, executionId: context.context.taskId, nodeId: this.instanceId, promptId: context.context.latestPrompt()?.id ?? '', paramsSnapshotId: context.context.latestParams()?.id ?? '', modelId, outputUrl: url, outputType: DataType.IMAGE, status: 'success' });
          const nr = new Map<string, NodeResult>();
          // 回显元数据：新格式在 result.metadata（NodeOutput.metadata），老格式在 result.value.metadata
          const providerMeta = status.result.metadata ?? (output as any)?.metadata ?? {};
          nr.set('result', {
            portId: 'result',
            type: DataType.RESULT,
            value: { url, prompt, modelId, size, numImages, durationMs },
            metadata: {
              modelId, provider: providerId, durationMs,
              ...(providerMeta.modelEchoed ? {
                modelEchoed: providerMeta.modelEchoed,
                echoSource: providerMeta.echoSource,
                mock: providerMeta.mock,
              } : {}),
            },
          });
          nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
          return nr;
        }
        if (status.status === 'failed') throw new Error(status.error ?? 'Image generation failed');
      } catch (e) { if (i === MAX_POLL_ATTEMPTS - 1) throw e; }
    }
    throw new Error('AgnesImageNode: polling timeout (taskId=' + taskId + ')');
  }

  private _delay(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }
}




