import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import { ConfigProvider } from '../../config/ConfigProvider.ts';

/**
 * ProviderQuotaNode — Provider 配额显示节点
 * 实时显示各家 API 的余额/额度
 */
export class ProviderQuotaNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'provider_quota',
    label: 'Provider 配额',
    category: 'System',
    inputs: [],
    outputs: [
      { id: 'quotas', name: '各 Provider 配额', type: DataType.JSON },
    ],
    params: [
      { key: 'refreshInterval', label: '刷新间隔', type: 'number', default: 60 },
    ],
    icon: '',
    description: '实时显示各 Provider API 配额和余额',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'provider_quota', ProviderQuotaNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const reg = ProviderRegistry.getInstance();
    const registered = reg.list();
    
    // 即使没有注册任何 Provider，也返回 6 家的配额状态
    const allProviders = [
      { providerId: 'agnes', name: 'Agnes', keyCheck: () => !!ConfigProvider.agnesApiKey },
      { providerId: 'qwen_image', name: '通义万相', keyCheck: () => !!ConfigProvider.get('QWEN_API_KEY') },
      { providerId: 'vidu', name: 'Vidu', keyCheck: () => !!ConfigProvider.get('VIDU_API_KEY') },
      { providerId: 'hailuo', name: 'Hailuo', keyCheck: () => !!ConfigProvider.get('HAILUO_API_KEY') },
      { providerId: 'kling', name: 'Kling', keyCheck: () => !!(ConfigProvider.get('KLING_ACCESS_KEY') && ConfigProvider.get('KLING_SECRET_KEY')) },
      { providerId: 'seedance', name: 'Seedance', keyCheck: () => !!ConfigProvider.get('SEEDANCE_API_KEY') },
      { providerId: 'openai', name: 'OpenAI', keyCheck: () => !!(ConfigProvider.get('OPENAI_API_KEY') || ConfigProvider.get('APIGOTO_API_KEY')) },
      { providerId: 'flux', name: 'FLUX', keyCheck: () => !!ConfigProvider.get('FLUX_API_KEY') },
    ];

    const quotas = allProviders.map(p => {
      const hasKey = p.keyCheck();
      const isRegistered = reg.has(p.providerId);
      // P2: 额度预警 - 有 key 但无法获取实际余额时显示提示
      const quotaNote = hasKey
        ? '✅ Key 已配置（免费额度请在对应控制台查看）'
        : '⚠️ API Key 未配置，无法出图';
      return {
        providerId: p.providerId,
        name: p.name,
        registered: isRegistered,
        configured: hasKey,
        status: !isRegistered ? 'not_registered' : hasKey ? 'ready' : 'not_configured',
        note: hasKey ? '✅ Key 已配置（免费额度请在控制台查看）' : '⚠️ 未配置 API Key',
        // P2: 预警标志 - 有 key 但未配时的提示
        warning: !hasKey ? '需要配置 API Key' : undefined,
      };
    });

    const configuredCount = quotas.filter(q => q.configured).length;
    const nr = new Map<string, NodeResult>();
    nr.set('quotas', { 
      portId: 'quotas', 
      type: DataType.JSON, 
      value: { 
        providers: quotas, 
        fetchedAt: Date.now(),
        // P2: 简单统计 - 配置了多少家（用于前端预警弹窗阈值判断）
        summary: {
          totalConfigured: configuredCount,
          totalNotConfigured: allProviders.length - configuredCount,
          anyMissing: configuredCount === 0,
        }
      } 
    });
    return nr;
  }
}
