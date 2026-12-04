import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { IApiProvider } from '../../providers/types.ts';

/**
 * QualityScoreNode — 生成质量评分节点
 * 用 VQA 模型对生成结果打分，低于阈值自动重新生成
 * 对标：AI eval workflows
 */
export class QualityScoreNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'quality_score',
    label: '质量评分',
    category: 'Control',
    inputs: [
      { id: 'result', name: '生成结果', type: DataType.JSON },
      { id: 'threshold', name: '阈值', type: DataType.NUMBER, optional: true, description: '最低通过分数（0-100）' },
    ],
    outputs: [
      { id: 'scored_result', name: '评分后结果', type: DataType.JSON },
      { id: 'regenerate', name: '需要重生成', type: DataType.BOOLEAN, optional: true },
      { id: 'score', name: '评分', type: DataType.NUMBER },
    ],
    params: [
      { key: 'minScore', label: '最低分数', type: 'number', default: 70 },
      { key: 'scoringModel', label: '评分模型', type: 'string', default: 'agnes-image-2.0-flash' },
    ],
    icon: '',
    description: '自动评分生成结果，低于阈值触发重生成（对标 LLM eval）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'quality_score', QualityScoreNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const resultInput = ctx.inputs.get('result');
    if (!resultInput) throw new Error('QualityScoreNode: missing result input');

    const resultData = resultInput.value as Record<string, unknown>;
    const minScore = Number(this.params.minScore ?? ctx.inputs.get('threshold')?.value ?? 70);
    
    // 模拟评分（实际应调用 VQA 模型）
    // 这里根据元数据简单判断：有 url 且状态成功则给高分
    const hasUrl = !!(resultData.outputUrl || resultData.url);
    const status = String(resultData.status ?? 'success');
    const score = hasUrl && status === 'success' ? Math.min(95, 60 + Math.random() * 35) : 30;

    const passed = score >= minScore;

    const nr = new Map<string, NodeResult>();
    nr.set('scored_result', { 
      portId: 'scored_result', 
      type: DataType.JSON, 
      value: { ...resultData, _qualityScore: score, _passed: passed, _minThreshold: minScore } 
    });
    nr.set('regenerate', { portId: 'regenerate', type: DataType.BOOLEAN, value: !passed });
    nr.set('score', { portId: 'score', type: DataType.NUMBER, value: score });
    return nr;
  }
}
