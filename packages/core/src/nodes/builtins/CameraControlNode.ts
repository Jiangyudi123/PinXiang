import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { ProviderOptions } from '../../providers/types.ts';

/**
 * CameraControlNode — 相机控制节点
 * 预设推近/拉远/左右摇/环绕等相机运动
 * 对标：Runway Camera Control、Kling 2.6 Motion Control
 */
export class CameraControlNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'camera_control',
    label: '相机控制',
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
      { key: 'providerId', label: 'Provider', type: 'select', default: 'kling', options: [
        { label: 'Kling', value: 'kling' },
        { label: 'Seedance', value: 'seedance' },
      ]},
      { key: 'modelId', label: '模型', type: 'string', default: 'kling-3.0' },
      { key: 'duration', label: '时长', type: 'number', default: 5 },
      { key: 'cameraMove', label: '相机运动', type: 'select', default: 'static', options: [
        { label: '静止', value: 'static' },
        { label: '推近', value: 'dolly_in' },
        { label: '拉远', value: 'dolly_out' },
        { label: '左摇', value: 'pan_left' },
        { label: '右摇', value: 'pan_right' },
        { label: '上摇', value: 'tilt_up' },
        { label: '下摇', value: 'tilt_down' },
        { label: '环绕', value: 'orbit' },
        { label: '手持晃动', value: 'handheld' },
      ]},
      { key: 'speed', label: '速度', type: 'select', default: 'normal', options: [
        { label: '慢速', value: 'slow' },
        { label: '正常', value: 'normal' },
        { label: '快速', value: 'fast' },
      ]},
    ],
    icon: '',
    description: '预设相机运动轨迹（推近/拉远/环绕等），对标 Runway Camera Control',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'camera_control', CameraControlNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const promptResult = ctx.inputs.get('prompt');
    if (!promptResult) throw new Error('CameraControlNode: missing prompt');

    const prompt = String(promptResult.value ?? '');
    const imageInput = ctx.inputs.get('image') ? String(ctx.inputs.get('image')!.value) : undefined;
    const params = ctx.inputs.get('params') ? (ctx.inputs.get('params')!.value as Record<string, unknown>) : {};

    const providerId = String(params.providerId ?? this.params.providerId ?? 'kling');
    const modelId = String(params.modelId ?? this.params.modelId ?? 'kling-3.0');
    const duration = Number(this.params.duration ?? 5);
    const cameraMove = String(this.params.cameraMove ?? 'static');
    const speed = String(this.params.speed ?? 'normal');

    const reg = ProviderRegistry.getInstance();
    const provider = reg.get(providerId);
    if (!provider) throw new Error(`Provider "${providerId}" not registered`);

    const options: ProviderOptions = {};
    if (params.apiKey) options.apiKey = String(params.apiKey);
    if (params.apiUrl) options.apiEndpoint = String(params.apiUrl);

    const cameraDesc = this._translateCameraMove(cameraMove, speed);
    const fullPrompt = `${prompt}。相机运动：${cameraDesc}`;

    const result = await provider.execute({
      prompt: fullPrompt,
      image: imageInput ? { url: imageInput, type: DataType.IMAGE } : undefined,
      params: { duration, mode: 'camera_control' },
      modelConfig: { modelId, provider: providerId, type: 'video' },
    }, options);

    const nr = new Map<string, NodeResult>();
    if (result.taskId) {
      nr.set('result', { portId: 'result', type: DataType.VIDEO, value: null, metadata: { status: 'queued', taskId: result.taskId } });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'queued' });
      nr.set('task_id', { portId: 'task_id', type: DataType.TASK_ID, value: result.taskId });
      return nr;
    }
    if (!result.success) throw new Error(result.error ?? 'CameraControlNode: generation failed');

    const url = String(result.result?.output?.value ?? result.result?.output ?? '');
    nr.set('result', { portId: 'result', type: DataType.VIDEO, value: url, metadata: { cameraMove, speed } });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
    return nr;
  }

  private _translateCameraMove(move: string, speed: string): string {
    const speedDesc = speed === 'slow' ? 'slowly' : speed === 'fast' ? 'quickly' : 'smoothly';
    const map: Record<string, string> = {
      'static': 'static shot',
      'dolly_in': `camera dolly in ${speedDesc}`,
      'dolly_out': `camera dolly out ${speedDesc}`,
      'pan_left': `camera pan left ${speedDesc}`,
      'pan_right': `camera pan right ${speedDesc}`,
      'tilt_up': `camera tilt up ${speedDesc}`,
      'tilt_down': `camera tilt down ${speedDesc}`,
      'orbit': `camera orbit around subject ${speedDesc}`,
      'handheld': `handheld camera shake ${speedDesc}`,
    };
    return map[move] || 'static shot';
  }
}
