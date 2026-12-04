import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { IApiProvider, ProviderOptions } from '../../providers/types.ts';

/**
 * FirstLastFrameNode — 首尾帧控制节点
 * 上传首帧和尾帧参考图，AI 自动插值中间内容生成视频
 * 对标：Kling O1 I2V、Runway keyframe interpolation
 */
export class FirstLastFrameNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'first_last_frame',
    label: '首尾帧控制',
    category: 'Video',
    inputs: [
      { id: 'first_frame', name: '首帧图', type: DataType.IMAGE, description: '视频第一帧参考图 URL' },
      { id: 'last_frame', name: '尾帧图', type: DataType.IMAGE, optional: true, description: '视频最后一帧参考图 URL（可选）' },
      { id: 'prompt', name: 'Prompt', type: DataType.PROMPT, optional: true, description: '运动/内容描述（可选）' },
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
        { label: 'Agnes', value: 'agnes' },
      ]},
      { key: 'modelId', label: '模型', type: 'string', default: 'kling-o1-i2v' },
      { key: 'duration', label: '时长', type: 'number', default: 5 },
      { key: 'resolution', label: '分辨率', type: 'select', default: '1080p', options: [
        { label: '720p', value: '720p' },
        { label: '1080p', value: '1080p' },
        { label: '4K', value: '4k' },
      ]},
      { key: 'interpolationStrength', label: '插值强度', type: 'number', default: 50, description: '0-100，越高首尾帧影响越大' },
    ],
    icon: '',
    description: '指定首帧/尾帧，AI 自动插值生成中间视频（对标 Kling O1）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'first_last_frame', FirstLastFrameNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const firstFrame = ctx.inputs.get('first_frame');
    if (!firstFrame) throw new Error('FirstLastFrameNode: missing first_frame input');
    const lastFrame = ctx.inputs.get('last_frame');
    const promptResult = ctx.inputs.get('prompt');
    const params = ctx.inputs.get('params') ? (ctx.inputs.get('params')!.value as Record<string, unknown>) : {};

    const firstFrameUrl = String(firstFrame.value ?? '');
    const lastFrameUrl = lastFrame ? String(lastFrame.value ?? '') : '';
    const prompt = promptResult ? String(promptResult.value ?? '') : '';
    const providerId = String(params.providerId ?? this.params.providerId ?? 'kling');
    const modelId = String(params.modelId ?? this.params.modelId ?? 'kling-o1-i2v');
    const duration = Number(this.params.duration ?? 5);
    const resolution = String(this.params.resolution ?? '1080p');
    const interpolationStrength = Number(this.params.interpolationStrength ?? 50);

    const reg = ProviderRegistry.getInstance();
    const provider = reg.get(providerId);
    if (!provider) throw new Error(`Provider "${providerId}" not registered`);

    const options: ProviderOptions = {};
    if (params.apiKey) options.apiKey = String(params.apiKey);
    if (params.apiUrl) options.apiEndpoint = String(params.apiUrl);

    const result = await provider.execute({
      prompt: prompt || `从首帧到尾帧平滑过渡，时长${duration}秒`,
      image: { url: firstFrameUrl, type: DataType.IMAGE },
      params: {
        lastFrameUrl: lastFrameUrl || undefined,
        duration,
        resolution,
        interpolationStrength,
        mode: 'keyframe_interpolation',
      },
      modelConfig: { modelId, provider: providerId, type: 'video' },
    }, options);

    if (result.taskId) {
      // 异步模式：提交并返回 taskId，让 AsyncTaskManager 轮询
      const nr = new Map<string, NodeResult>();
      nr.set('result', { portId: 'result', type: DataType.VIDEO, value: null, metadata: { status: 'queued', taskId: result.taskId } });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'queued' });
      nr.set('task_id', { portId: 'task_id', type: DataType.TASK_ID, value: result.taskId });
      return nr;
    }

    if (!result.success) throw new Error(result.error ?? 'FirstLastFrameNode: generation failed');

    const url = String(result.result?.output?.value ?? result.result?.output ?? '');
    const nr = new Map<string, NodeResult>();
    nr.set('result', { portId: 'result', type: DataType.VIDEO, value: url, metadata: { provider: providerId, modelId, durationMs: result.durationMs } });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
    return nr;
  }
}
