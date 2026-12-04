import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { ProviderOptions } from '../../providers/types.ts';

/**
 * RetryNode — 失败重试 + 降级节点
 * 某节点失败时自动重试 N 次，失败后走备用 Provider
 * 对标：n8n retry logic、fallback paths
 */
export class RetryNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'retry',
    label: '重试+降级',
    category: 'Control',
    inputs: [
      { id: 'input', name: '输入数据', type: DataType.JSON, description: '需要重试的原始参数' },
      { id: 'error_context', name: '错误上下文', type: DataType.JSON, optional: true, description: '上一次失败的错误信息' },
    ],
    outputs: [
      { id: 'success', name: '成功结果', type: DataType.RESULT },
      { id: 'failed', name: '全部失败', type: DataType.JSON, optional: true, description: '所有重试都失败时的最终错误' },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'nodeType', label: '要重试的节点类型', type: 'string', default: 'video_gen' },
      { key: 'maxRetries', label: '最大重试次数', type: 'number', default: 3 },
      { key: 'backoffMs', label: '重试间隔', type: 'number', default: 1000 },
      { key: 'fallbackProviderIds', label: '备用 Provider', type: 'string', default: '', description: '逗号分隔的 fallback provider id' },
    ],
    icon: '',
    description: '自动重试 + 失败降级到备用 Provider（对标 n8n retry logic）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'retry', RetryNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const input = ctx.inputs.get('input');
    if (!input) throw new Error('RetryNode: missing input');

    const maxRetries = Number(this.params.maxRetries ?? 3);
    const backoffMs = Number(this.params.backoffMs ?? 1000);
    const nodeType = String(this.params.nodeType ?? 'video_gen');
    const fallbacks = (String(this.params.fallbackProviderIds ?? '')).split(',').map(s => s.trim()).filter(Boolean);

    const reg = ProviderRegistry.getInstance();
    const errors: string[] = [];
    let lastResult: any = null;

    // 主 Provider 重试
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        lastResult = await this._executeWithProvider(input, ctx, reg, null, nodeType);
        const nr = new Map<string, NodeResult>();
        nr.set('success', { portId: 'success', type: DataType.RESULT, value: lastResult });
        nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
        return nr;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Attempt ${attempt}: ${msg}`);
        if (attempt < maxRetries) await this._delay(backoffMs * attempt);
      }
    }

    // 降级到备用 Provider
    for (const fallbackId of fallbacks) {
      try {
        lastResult = await this._executeWithProvider(input, ctx, reg, fallbackId, nodeType);
        const nr = new Map<string, NodeResult>();
        nr.set('success', { portId: 'success', type: DataType.RESULT, value: lastResult, metadata: { fallback: true, provider: fallbackId } });
        nr.set('status', { portId: 'status', type: DataType.TEXT, value: `fallback:${fallbackId}` });
        return nr;
      } catch (err) {
        errors.push(`Fallback ${fallbackId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 全部失败
    const nr = new Map<string, NodeResult>();
    nr.set('failed', { portId: 'failed', type: DataType.JSON, value: { errors, attempts: errors.length } });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'failed_all' });
    return nr;
  }

  private async _executeWithProvider(
    input: NodeResult,
    ctx: NodeExecutionContext,
    reg: ProviderRegistry,
    fallbackProviderId: string | null,
    nodeType: string
  ): Promise<Record<string, unknown>> {
    const inputParams = (input.value as Record<string, unknown>) ?? {};
    // D1c：未选 provider 时不再静默回退 agnes，直接报错让卖家选
    const providerId = fallbackProviderId || String(inputParams.providerId ?? '');
    if (!providerId) throw new Error('retry: 未指定 Provider（fallbackProviderIds 为空且输入无 providerId），请配置备用 Provider');
    const provider = reg.get(providerId);
    if (!provider) throw new Error(`Provider "${providerId}" not found`);

    const options: ProviderOptions = {};
    if (inputParams.apiKey) options.apiKey = String(inputParams.apiKey);
    if (inputParams.apiUrl) options.apiEndpoint = String(inputParams.apiUrl);

    const imageObj = inputParams.image as Record<string, unknown> | undefined;

    const result = await provider.execute(
      {
        prompt: String(inputParams.prompt ?? ''),
        image: imageObj ? { url: String(imageObj.url), type: DataType.IMAGE } : undefined,
        params: { ...inputParams },
        modelConfig: {
          modelId: String(inputParams.modelId ?? ''),
          provider: providerId,
          type: String(inputParams.type ?? 'video'),
        },
      },
      options,
    );

    if (!result.success) throw new Error(result.error ?? 'Execution failed');
    return result.result ?? {};
  }

  private _delay(ms: number): Promise<void> {
    return new Promise(r => setTimeout(r, ms));
  }
}
