import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { ProviderOptions } from '../../providers/types.ts';

/**
 * VideoContinuationNode — 视频续接节点
 * 将上一段视频结尾作为下一段输入，保持运动/构图连贯
 * 对标：TopView Drama Studio "continue from previous scene"
 */
export class VideoContinuationNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'video_continuation',
    label: '视频续接',
    category: 'Video',
    inputs: [
      { id: 'previous_video', name: '前段视频', type: DataType.VIDEO, description: '前一段视频的 URL' },
      { id: 'prompt', name: '续接Prompt', type: DataType.PROMPT, description: '续接内容的描述' },
      { id: 'params', name: '参数', type: DataType.PARAMS, optional: true },
    ],
    outputs: [
      { id: 'result', name: '续接视频URL', type: DataType.VIDEO },
      { id: 'status', name: '状态', type: DataType.TEXT },
      { id: 'task_id', name: '任务ID', type: DataType.TASK_ID, optional: true },
    ],
    params: [
      { key: 'providerId', label: 'Provider', type: 'select', default: 'kling', options: [
        { label: 'Kling', value: 'kling' },
        { label: 'Seedance', value: 'seedance' },
        { label: 'Agnes', value: 'agnes' },
      ]},
      { key: 'modelId', label: '模型', type: 'string', default: 'kling-3.0' },
      { key: 'duration', label: '续接时长', type: 'number', default: 10 },
      { key: 'transitionMode', label: '过渡模式', type: 'select', default: 'smooth', options: [
        { label: '平滑过渡', value: 'smooth' },
        { label: '硬切', value: 'cut' },
        { label: '溶解', value: 'dissolve' },
      ]},
    ],
    icon: '',
    description: '以前一段视频结尾为起点，续接生成新镜头，保持运动连贯（对标 TopView Drama Studio）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'video_continuation', VideoContinuationNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const prevVideo = ctx.inputs.get('previous_video');
    const promptResult = ctx.inputs.get('prompt');
    if (!prevVideo) throw new Error('VideoContinuationNode: missing previous_video input');
    if (!promptResult) throw new Error('VideoContinuationNode: missing prompt input');

    const prevVideoUrl = String(prevVideo.value ?? '');
    const prompt = String(promptResult.value ?? '');
    const params = ctx.inputs.get('params') ? (ctx.inputs.get('params')!.value as Record<string, unknown>) : {};

    const providerId = String(params.providerId ?? this.params.providerId ?? 'kling');
    const modelId = String(params.modelId ?? this.params.modelId ?? 'kling-3.0');
    const duration = Number(this.params.duration ?? 10);
    const transitionMode = String(this.params.transitionMode ?? 'smooth');

    const reg = ProviderRegistry.getInstance();
    const provider = reg.get(providerId);
    if (!provider) throw new Error(`Provider "${providerId}" not registered`);

    const options: ProviderOptions = {};
    if (params.apiKey) options.apiKey = String(params.apiKey);
    if (params.apiUrl) options.apiEndpoint = String(params.apiUrl);

    const result = await provider.execute({
      prompt: `${prompt}（续接前段视频，保持运动连贯，过渡模式：${transitionMode}）`,
      params: {
        continuationVideoUrl: prevVideoUrl,
        duration,
        transitionMode,
        mode: 'video_continuation',
      },
      modelConfig: { modelId, provider: providerId, type: 'video' },
    }, options);

    const nr = new Map<string, NodeResult>();
    if (result.taskId) {
      nr.set('result', { portId: 'result', type: DataType.VIDEO, value: null, metadata: { status: 'queued', taskId: result.taskId } });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'queued' });
      nr.set('task_id', { portId: 'task_id', type: DataType.TASK_ID, value: result.taskId });
      return nr;
    }

    if (!result.success) throw new Error(result.error ?? 'VideoContinuationNode: generation failed');

    const url = String(result.result?.output?.value ?? result.result?.output ?? '');
    nr.set('result', { portId: 'result', type: DataType.VIDEO, value: url, metadata: { provider: providerId, continuationFrom: prevVideoUrl } });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
    return nr;
  }
}
