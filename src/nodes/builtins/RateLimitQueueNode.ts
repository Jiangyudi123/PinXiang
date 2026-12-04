import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * RateLimitQueueNode — Rate Limit 感知排队节点
 * 检测到 Provider 配额耗尽时自动排队，不报错
 * 对标：n8n rate limit management
 */
export class RateLimitQueueNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'rate_limit_queue',
    label: '限速队列',
    category: 'Control',
    inputs: [
      { id: 'data', name: '待处理数据', type: DataType.JSON },
      { id: 'provider_id', name: 'Provider ID', type: DataType.TEXT, optional: true },
    ],
    outputs: [
      { id: 'result', name: '处理后结果', type: DataType.JSON },
      { id: 'queued', name: '已排队', type: DataType.NUMBER },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'maxRetries', label: '最大重试次数', type: 'number', default: 3 },
      { key: 'retryDelayMs', label: '重试间隔', type: 'number', default: 5000 },
      { key: 'fallbackProvider', label: '备用 Provider', type: 'string', default: '' },
    ],
    icon: '',
    description: 'Rate Limit 感知排队，自动降级到备用 Provider（对标 n8n）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'rate_limit_queue', RateLimitQueueNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const dataInput = ctx.inputs.get('data');
    if (!dataInput) throw new Error('RateLimitQueueNode: missing data input');

    const providerId = String(ctx.inputs.get('provider_id')?.value ?? this.params.providerId ?? '');
    const maxRetries = Number(this.params.maxRetries ?? 3);
    const retryDelay = Number(this.params.retryDelayMs ?? 5000);
    const fallbackProvider = String(this.params.fallbackProvider ?? '');

    // 实际排队逻辑由后端 TaskQueue 管理，这里返回配置信息
    const dataValue = dataInput.value as Record<string, unknown>;
    const queueInfo = { providerId, maxRetries, retryDelay, fallbackProvider };
    const nr = new Map<string, NodeResult>();
    nr.set('result', { 
      portId: 'result', 
      type: DataType.JSON, 
      value: { ...dataValue, _queueInfo: queueInfo }
    });
    nr.set('queued', { portId: 'queued', type: DataType.NUMBER, value: 1 });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'queued' });
    return nr;
  }
}
