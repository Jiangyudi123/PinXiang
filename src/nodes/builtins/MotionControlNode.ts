import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { ProviderOptions } from '../../providers/types.ts';
import { LLM_PROVIDER_OPTIONS } from './llmCommon.ts';

/**
 * MotionControlNode — 运动方向控制节点（Motion Brush）
 * 在关键帧上"画箭头"指定物体运动方向和幅度
 * 对标：Runway Motion Brush
 */
export class MotionControlNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'motion_control',
    label: '运动控制',
    category: 'Video',
    inputs: [
      { id: 'prompt', name: 'Prompt', type: DataType.PROMPT },
      { id: 'image', name: '参考图', type: DataType.IMAGE, optional: true },
      { id: 'params', name: '参数', type: DataType.PARAMS, optional: true },
    ],
    outputs: [
      { id: 'result', name: '视频URL', type: DataType.VIDEO },
      { id: 'status', name: '状态', type: DataType.TEXT },
      { id: 'task_id', name: '任务ID', type: DataType.TASK_ID, optional: true },
    ],
    params: [
      { key: 'providerId', label: 'Provider', type: 'select', default: '', options: LLM_PROVIDER_OPTIONS.map(o => ({ label: o.label, value: o.value })) },
      { key: 'modelId', label: '模型', type: 'string', default: '' },
      { key: 'duration', label: '时长', type: 'number', default: 5 },
      { key: 'motionX', label: '水平运动', type: 'number', default: 0, description: '-100(左)~100(右)' },
      { key: 'motionY', label: '垂直运动', type: 'number', default: 0, description: '-100(上)~100(下)' },
      { key: 'motionZ', label: '前后缩放', type: 'number', default: 0, description: '-100(后退)~100(推进)' },
    ],
    icon: '',
    description: '指定物体运动方向和幅度（Motion Brush 效果，对标 Runway）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'motion_control', MotionControlNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const promptResult = ctx.inputs.get('prompt');
    if (!promptResult) throw new Error('MotionControlNode: missing prompt');

    const prompt = String(promptResult.value ?? '');
    const imageInput = ctx.inputs.get('image') ? String(ctx.inputs.get('image')!.value) : undefined;
    const params = ctx.inputs.get('params') ? (ctx.inputs.get('params')!.value as Record<string, unknown>) : {};

    const providerId = String(params.providerId ?? this.params.providerId ?? '');
    if (!providerId) throw new Error('motion_control: 未选择 Provider，请在节点参数里选一个 Provider（不默认 agnes，避免静默回退）');
    const modelId = String(params.modelId ?? this.params.modelId ?? '');
    if (!modelId) throw new Error('motion_control: 未选择模型，请在节点参数里选一个模型');
    const duration = Number(this.params.duration ?? 5);
    const motionX = Number(this.params.motionX ?? 0);
    const motionY = Number(this.params.motionY ?? 0);
    const motionZ = Number(this.params.motionZ ?? 0);

    const reg = ProviderRegistry.getInstance();
    const provider = reg.get(providerId);
    if (!provider) throw new Error(`Provider "${providerId}" not registered`);

    const options: ProviderOptions = {};
    if (params.apiKey) options.apiKey = String(params.apiKey);
    if (params.apiUrl) options.apiEndpoint = String(params.apiUrl);

    // 将运动方向注入到 prompt 中
    const motionDesc = this._buildMotionDescription(motionX, motionY, motionZ);
    const fullPrompt = motionDesc ? `${prompt}。运动描述：${motionDesc}` : prompt;

    const result = await provider.execute({
      prompt: fullPrompt,
      image: imageInput ? { url: imageInput, type: DataType.IMAGE } : undefined,
      params: { duration, mode: 'motion_control' },
      modelConfig: { modelId, provider: providerId, type: 'video' },
    }, options);

    const nr = new Map<string, NodeResult>();
    if (result.taskId) {
      nr.set('result', { portId: 'result', type: DataType.VIDEO, value: null, metadata: { status: 'queued', taskId: result.taskId } });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'queued' });
      nr.set('task_id', { portId: 'task_id', type: DataType.TASK_ID, value: result.taskId });
      return nr;
    }
    if (!result.success) throw new Error(result.error ?? 'MotionControlNode: generation failed');

    const url = String(result.result?.output?.value ?? result.result?.output ?? '');
    nr.set('result', { portId: 'result', type: DataType.VIDEO, value: url, metadata: { motion: { x: motionX, y: motionY, z: motionZ } } });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
    return nr;
  }

  private _buildMotionDescription(x: number, y: number, z: number): string {
    const parts: string[] = [];
    if (x > 0) parts.push(`向右移动 ${x}%`);
    else if (x < 0) parts.push(`向左移动 ${Math.abs(x)}%`);
    if (y > 0) parts.push(`向上移动 ${y}%`);
    else if (y < 0) parts.push(`向下移动 ${Math.abs(y)}%`);
    if (z > 0) parts.push(`镜头推进 ${z}%`);
    else if (z < 0) parts.push(`镜头后退 ${Math.abs(z)}%`);
    return parts.join('，');
  }
}
