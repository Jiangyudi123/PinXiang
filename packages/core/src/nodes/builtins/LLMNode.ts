import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { IApiProvider } from '../../providers/types.ts';

export class LLMNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'llm',
    label: 'LLM 文本生成',
    category: 'Processing',
    inputs: [
      { id: 'prompt', name: 'Prompt', type: DataType.PROMPT },
      { id: 'context', name: '上下文', type: DataType.TEXT, optional: true },
    ],
    outputs: [
      { id: 'text', name: '文本', type: DataType.TEXT },
      { id: 'result', name: '结果', type: DataType.RESULT },
    ],
    params: [
      { key: 'providerId', label: 'Provider', type: 'select', default: 'qwen', options: [
        { label: 'Qwen', value: 'qwen' },
        { label: '自动选择', value: 'auto' },
      ] },
      { key: 'modelId', label: '模型', type: 'select', default: 'qwen-plus', options: [
        { label: 'qwen-plus', value: 'qwen-plus' },
        { label: 'qwen-max', value: 'qwen-max' },
        { label: 'qwen-turbo', value: 'qwen-turbo' },
        { label: 'qwen-long', value: 'qwen-long' },
      ] },
      { key: 'temperature', label: 'Temperature', type: 'number', default: 0.3 },
      { key: 'maxTokens', label: 'Max Tokens', type: 'number', default: 2000 },
      { key: 'systemPrompt', label: 'System Prompt', type: 'textarea', default: '' },
      { key: 'maxRetries', label: '最大重试', type: 'number', default: 2 },
    ],
    icon: '',
    description: '调用 LLM API 生成文本，支持 Qwen 等 Provider，auto 模式自动选择可用 Provider',
    version: 2,
    minVersion: 1,
    maxVersion: 2,
    metadata: { category: 'llm' },
  };

  constructor(instanceId: string) {
    super(instanceId, 'llm', LLMNode.DEFINITION);
  }

  /** 获取可用的 LLM Provider 列表 */
  private _getAvailableProviders(): IApiProvider[] {
    const reg = ProviderRegistry.getInstance();
    // 返回所有有 API Key 的文本类 Provider
    const available: IApiProvider[] = [];
    for (const p of reg.list()) {
      if (p.providerId === 'qwen') available.push(p);
    }
    // 备用：返回所有已注册的 Provider
    return available.length > 0 ? available : reg.list();
  }

  override async execute(context: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const promptResult = context.inputs.get('prompt');
    if (!promptResult) throw new Error('LLMNode: missing required input "prompt"');

    const promptText = String(promptResult.value ?? '');
    const contextResult = context.inputs.get('context');
    const contextText = contextResult ? String(contextResult.value ?? '') : '';
    const providerId = String(context.params.providerId ?? 'qwen');
    const modelId = String(context.params.modelId ?? 'qwen-plus');
    const maxRetries = Number(context.params.maxRetries ?? 2);

    const fullPrompt = contextText ? contextText + '\n\n' + promptText : promptText;

    const providerReg = ProviderRegistry.getInstance();
    let provider: IApiProvider | undefined;

    if (providerId === 'auto') {
      const candidates = this._getAvailableProviders();
      if (candidates.length === 0) {
        throw new Error('LLMNode: 没有可用的 LLM Provider（请配置 API Key）');
      }
      provider = candidates[0];
    } else {
      provider = providerReg.get(providerId);
      if (!provider) {
        throw new Error('LLMNode: Provider "' + providerId + '" not found. 支持: ' + providerReg.list().map(p => p.providerId).join(', '));
      }
    }
    if (!provider) throw new Error('LLMNode: no available provider');

    const startTime = Date.now();
    let lastError: string | undefined;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const result = await provider.execute({ prompt: fullPrompt, params: {} }, { timeoutMs: 120000 });
        const durationMs = Date.now() - startTime;

        if (result.success && result.result) {
          const output = result.result.output;
          const text = typeof output?.value === 'string' ? output.value : String(output?.value ?? '');

          context.context.addPrompt({
            text: fullPrompt,
            source: 'manual',
            iteration: context.context.promptHistory.length + 1,
          });

          const nodeResults = new Map<string, NodeResult>();
          nodeResults.set('text', { portId: 'text', type: DataType.TEXT, value: text, metadata: { modelId, providerId, durationMs, tokens: text.length } });
          nodeResults.set('result', { portId: 'result', type: DataType.RESULT, value: { text, modelId, providerId, metadata: { durationMs, tokens: text.length } }, metadata: { modelId, providerId, durationMs } });
          return nodeResults;
        }
        throw new Error(result.error ?? 'API returned no result');
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (attempt < maxRetries) await this._delay(500 * attempt);
      }
    }
    throw new Error('LLMNode: 所有重试失败，最后错误: ' + lastError);
  }

  private _delay(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }
}
