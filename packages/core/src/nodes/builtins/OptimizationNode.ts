import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * OptimizationNode — 人工优化节点
 * 
 * 用于循环优化场景：
 * 1. 接收当前生成结果和反馈
 * 2. 允许用户修改 Prompt 和参数
 * 3. 输出修改后的 Prompt 和参数，供重新执行使用
 * 
 * 工作流程：
 *   生成结果  不满意  OptimizationNode  修改后 Prompt/Params  重新执行
 */
export class OptimizationNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'optimization',
    label: '优化调整',
    category: 'Optimization',
    inputs: [
      { id: 'result', name: '当前结果', type: DataType.RESULT, optional: true },
      { id: 'prompt', name: '当前 Prompt', type: DataType.PROMPT, optional: true },
      { id: 'params', name: '当前参数', type: DataType.PARAMS, optional: true },
      { id: 'feedback', name: '用户反馈', type: DataType.TEXT, optional: true },
    ],
    outputs: [
      { id: 'new_prompt', name: '新 Prompt', type: DataType.PROMPT },
      { id: 'new_params', name: '新参数', type: DataType.PARAMS },
      { id: 'iteration', name: '迭代次数', type: DataType.NUMBER },
      { id: 'approved', name: '已批准', type: DataType.BOOLEAN },
    ],
    params: [
      { key: 'maxIterations', label: '最大迭代次数', type: 'number', default: 10 },
      { key: 'autoOptimize', label: '自动优化', type: 'boolean', default: false },
    ],
    icon: '',
    description: '接收用户反馈，输出修改后的 Prompt 和参数，支持循环优化',
    version: 1,
    minVersion: 1,
    maxVersion: 1,
    metadata: { category: 'optimization' },
  };

  constructor(instanceId: string) {
    super(instanceId, 'optimization', OptimizationNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // 读取当前 Prompt
    const currentPromptResult = ctx.inputs.get('prompt');
    const currentPrompt = currentPromptResult ? String(currentPromptResult.value ?? '') : '';

    // 读取当前参数
    const currentParamsResult = ctx.inputs.get('params');
    const currentParams = currentParamsResult ? (currentParamsResult.value as Record<string, unknown>) : {};

    // 读取用户反馈
    const feedbackResult = ctx.inputs.get('feedback');
    const feedback = feedbackResult ? String(feedbackResult.value ?? '') : '';

    // 读取当前迭代次数（从 context 或输入）
    const resultResult = ctx.inputs.get('result');
    const lastIteration = ctx.context.generationResults.length;
    const nextIteration = lastIteration + 1;

    // 检查是否超过最大迭代次数
    const maxIterations = Number(ctx.params.maxIterations ?? 10);
    if (nextIteration > maxIterations) {
      throw new Error(`OptimizationNode: 已达到最大迭代次数 (${maxIterations})`);
    }

    // 如果提供了反馈，基于反馈调整 Prompt
    let newPrompt = currentPrompt;
    let newParams = { ...currentParams };

    if (feedback && feedback.length > 0) {
      // 将反馈附加到 Prompt 中作为优化提示
      newPrompt = currentPrompt + `\n\n[优化反馈: ${feedback}]`;
      
      // 根据反馈调整参数
      if (feedback.includes('更详细') || feedback.includes('细节')) {
        newParams = { ...newParams, detailLevel: 'high' };
      }
      if (feedback.includes('更简单') || feedback.includes('简洁')) {
        newParams = { ...newParams, detailLevel: 'low' };
      }
      if (feedback.includes('更快') || feedback.includes('快速')) {
        newParams = { ...newParams, speed: 'fast' };
      }
    }

    // 记录优化后的 Prompt 到历史
    ctx.context.addPrompt({
      text: newPrompt,
      source: feedback ? 'optimized' : 'manual',
      iteration: nextIteration,
      feedback: feedback ? 'bad' : null,
    });

    // 记录优化后的参数快照
    ctx.context.addParams({
      iteration: nextIteration,
      modelId: String(ctx.params.modelId ?? ''),
      params: newParams,
    });

    const nodeResults = new Map<string, NodeResult>();
    nodeResults.set('new_prompt', {
      portId: 'new_prompt',
      type: DataType.PROMPT,
      value: newPrompt,
      metadata: { iteration: nextIteration, source: feedback ? 'optimized' : 'manual' },
    });
    nodeResults.set('new_params', {
      portId: 'new_params',
      type: DataType.PARAMS,
      value: newParams,
      metadata: { iteration: nextIteration },
    });
    nodeResults.set('iteration', {
      portId: 'iteration',
      type: DataType.NUMBER,
      value: nextIteration,
    });
    nodeResults.set('approved', {
      portId: 'approved',
      type: DataType.BOOLEAN,
      value: !feedback || feedback.length === 0,
    });

    return nodeResults;
  }
}
