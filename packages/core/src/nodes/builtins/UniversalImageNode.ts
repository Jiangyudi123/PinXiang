import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { IApiProvider } from '../../providers/types.ts';
import { LLM_PROVIDER_OPTIONS } from './llmCommon.ts';

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 40;

/**
 * UniversalImageNode — 通用图像生成节点
 *
 * 支持所有注册的图像 Provider：
 *   - agnes:       Agnes AI（图片 + 视频，需 AGNES_API_KEY）
 *   - qwen_image:  通义万相（需 QWEN_API_KEY）
 *   - flux:        FLUX / Stability AI（需 FLUX_API_KEY）
 *   - multi_image: 通用路由（根据 providerId 自动分发）
 *
 * 用法：在 ModelNode 中配置 providerId 和 modelId，
 * 或将参数直接传入 params。
 */
export class UniversalImageNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'universal_image',
    label: '通用图像生成',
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
      { key: 'providerId', label: 'Provider', type: 'select', default: '', options: [
        ...LLM_PROVIDER_OPTIONS.map(o => ({ label: o.label, value: o.value })),
        { label: '通用多 Provider', value: 'multi_image' },
      ]},
      { key: 'modelId', label: '模型', type: 'select', default: '', options: [
        { label: '（请选择模型）', value: '' },
        { label: 'Agnes Image 2.0 Flash', value: 'agnes-image-2.0-flash' },
        { label: 'Qwen Image 3.0 Pro', value: 'qwen-image-3.0-pro' },
        { label: 'Qwen Image 3.0', value: 'qwen-image-3.0' },
        { label: 'FLUX Realism', value: 'flux-realism' },
        { label: 'FLUX Anime', value: 'flux-anime' },
        { label: 'SD 3.5 Large', value: 'stable-diffusion-3.5-large' },
      ]},
      { key: 'size', label: '尺寸', type: 'select', default: '1024x1024', options: [
        { label: '1024x1024', value: '1024x1024' },
        { label: '768x1344', value: '768x1344' },
        { label: '1344x768', value: '1344x768' },
        { label: '1280x720', value: '1280x720' },
        { label: '720x1280', value: '720x1280' },
      ]},
      { key: 'numImages', label: '数量', type: 'number', default: 1 },
      { key: 'mode', label: '模式', type: 'select', default: 'sync', options: [
        { label: '同步返回', value: 'sync' },
        { label: '异步轮询', value: 'async_poll' },
      ]},
      { key: 'maxRetries', label: '最大重试', type: 'number', default: 3 },
    ],
    icon: '',
    description: '通用图像生成节点，支持 Agnes/Qwen/FLUX 等多 Provider',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'universal_image', UniversalImageNode.DEFINITION);
  }

  override async execute(context: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // D1c：未选 provider/model 时不再静默回退 agnes，直接报错让卖家选
    const providerId = String(context.params.providerId ?? '');
    if (!providerId) throw new Error('universal_image: 未选择 Provider，请在节点参数里选一个 Provider（不默认 agnes，避免静默回退）');
    const modelId = String(context.params.modelId ?? '');
    if (!modelId) throw new Error('universal_image: 未选择模型，请在节点参数里选一个模型');
    const size = String(context.params.size ?? '1024x1024');
    const numImages = Number(context.params.numImages ?? 1);
    const mode = String(context.params.mode ?? 'sync');
    const maxRetries = Number(context.params.maxRetries ?? 3);
    const promptResult = context.inputs.get('prompt');
    if (!promptResult) throw new Error('UniversalImageNode: missing required input prompt');
    const promptText = String(promptResult.value ?? '');
    const imageData = context.inputs.get('image') ? { url: String(context.inputs.get('image')!.value), type: DataType.IMAGE } : null;
    const modelConfig = context.inputs.get('params') ? (context.inputs.get('params')!.value as Record<string, unknown>) : {};

    const providerReg = ProviderRegistry.getInstance();
    let provider: IApiProvider | null = null;

    // 优先使用 MultiImageProvider 路由，或者直接取指定 Provider
    if (providerId === 'multi_image') {
      provider = providerReg.get('multi_image') ?? null;
    } else {
      provider = providerReg.get(providerId) ?? null;
      // 如果是 agnes 但没注册，尝试用 multi_image 兜底
      if (!provider && providerId === 'agnes') {
        provider = providerReg.get('multi_image') ?? null;
      }
    }

    if (!provider) {
      const available = providerReg.list().map(p => p.providerId).join(', ');
      throw new Error(`UniversalImageNode: Provider "${providerId}" not found. 可用: ${available || '无'}`);
    }

    const options: Record<string, unknown> = {};
    const apiUrl = String((modelConfig as any).apiUrl ?? '');
    const apiKey = String((modelConfig as any).apiKey ?? '');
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
            modelConfig: { modelId, providerId, type: 'image', ...modelConfig },
          },
          options as any,
        );
        const durationMs = Date.now() - startTime;

        if (result.taskId) {
          if (mode === 'sync') {
            const polled = await this._poll(provider, result.taskId, promptText, modelId, size, numImages, startTime, context);
            return polled;
          }
          const nr = new Map<string, NodeResult>();
          nr.set('result', { portId: 'result', type: DataType.TASK_ID, value: result.taskId, metadata: { status: 'queued', modelId, providerId } });
          nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'pending' });
          nr.set('task_id', { portId: 'task_id', type: DataType.TASK_ID, value: result.taskId });
          return nr;
        }

        if (result.success && result.result) {
          const output = result.result.output;
          const url = typeof output?.value === 'object'
            ? ((output as any).value?.url ?? '')
            : String(output?.value ?? '');
          const iteration = context.context.generationResults.length + 1;
          const versionId = 'gen-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
          context.context.addResult({
            iteration, versionId, modelId,
            promptId: context.context.latestPrompt()?.id ?? '',
            paramsSnapshotId: context.context.latestParams()?.id ?? '',
            outputUrl: url, outputType: DataType.IMAGE, durationMs, status: 'success',
          });
          context.context.addGenerationVersion({
            versionId, iteration, executionId: context.context.taskId,
            nodeId: this.instanceId,
            promptId: context.context.latestPrompt()?.id ?? '',
            paramsSnapshotId: context.context.latestParams()?.id ?? '',
            modelId, outputUrl: url, outputType: DataType.IMAGE, status: 'success',
          });
          const nr = new Map<string, NodeResult>();
          nr.set('result', {
            portId: 'result', type: DataType.RESULT,
            value: { url, prompt: promptText, modelId, size, numImages, durationMs, providerId },
            metadata: { modelId, provider: providerId, durationMs },
          });
          nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
          return nr;
        }
        throw new Error(result.error ?? 'API returned no result');
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (attempt < maxRetries) await this._delay(1000 * attempt);
      }
    }
    throw new Error(`出图失败（已重试 ${(this as any).__retryCount ?? 3} 次）。最后一次错误：${lastError}`);
  }

  private async _poll(provider: IApiProvider, taskId: string, prompt: string, modelId: string, size: string, numImages: number, startTime: number, context: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    for (let i = 0; i < MAX_POLL_ATTEMPTS; i++) {
      await this._delay(POLL_INTERVAL_MS);
      try {
        const status = await provider.queryStatus(taskId);
        if (status.status === 'completed' && status.result) {
          const output = status.result.value as { url?: string };
          const url = output?.url ?? '';
          const durationMs = Date.now() - startTime;
          const iteration = context.context.generationResults.length + 1;
          const versionId = 'gen-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
          context.context.addResult({
            iteration, versionId, modelId,
            promptId: context.context.latestPrompt()?.id ?? '',
            paramsSnapshotId: context.context.latestParams()?.id ?? '',
            outputUrl: url, outputType: DataType.IMAGE, durationMs, status: 'success',
          });
          context.context.addGenerationVersion({
            versionId, iteration, executionId: context.context.taskId,
            nodeId: this.instanceId,
            promptId: context.context.latestPrompt()?.id ?? '',
            paramsSnapshotId: context.context.latestParams()?.id ?? '',
            modelId, outputUrl: url, outputType: DataType.IMAGE, status: 'success',
          });
          const nr = new Map<string, NodeResult>();
          nr.set('result', {
            portId: 'result', type: DataType.RESULT,
            value: { url, prompt, modelId, size, numImages, durationMs },
            metadata: { modelId, provider: 'universal', durationMs },
          });
          nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
          return nr;
        }
        if (status.status === 'failed') throw new Error(status.error ?? 'Image generation failed');
      } catch (e) {
        if (i === MAX_POLL_ATTEMPTS - 1) throw e;
      }
    }
    throw new Error(`UniversalImageNode: polling timeout (taskId=${taskId})`);
  }

  private _delay(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }
}
