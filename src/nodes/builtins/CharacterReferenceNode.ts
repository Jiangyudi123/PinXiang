import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { IApiProvider, ProviderOptions } from '../../providers/types.ts';

/**
 * CharacterReferenceNode — 角色一致性节点
 * 上传角色参考图，保证多镜头中同一角色脸型/服装不变
 * 对标：Runway Gen-4 reference-image、Kling element injection
 */
export class CharacterReferenceNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'character_reference',
    label: '角色一致性',
    category: 'Video',
    inputs: [
      { id: 'prompt', name: 'Prompt', type: DataType.PROMPT },
      { id: 'character_image', name: '角色参考图', type: DataType.IMAGE, description: '角色正面照或全身照 URL' },
      { id: 'scene_image', name: '场景参考图', type: DataType.IMAGE, optional: true, description: '可选的场景/背景参考图' },
      { id: 'params', name: '参数', type: DataType.PARAMS, optional: true },
    ],
    outputs: [
      { id: 'result', name: '视频URL', type: DataType.VIDEO },
      { id: 'character_id', name: '角色ID', type: DataType.TEXT, optional: true, description: '注册的角色ID，供其他镜头引用' },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'providerId', label: 'Provider', type: 'select', default: 'kling', options: [
        { label: 'Kling', value: 'kling' },
        { label: 'Runway', value: 'runway' },
      ]},
      { key: 'modelId', label: '模型', type: 'string', default: 'kling-3.0' },
      { key: 'consistencyStrength', label: '一致性强度', type: 'number', default: 80, description: '0-100，越高角色特征保持越严格' },
      { key: 'registerAs', label: '角色名称', type: 'string', default: '', description: '注册角色时的名称，供其他节点引用' },
    ],
    icon: '',
    description: '上传角色参考图，保证多镜头中角色一致性（对标 Runway Gen-4 / Kling）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'character_reference', CharacterReferenceNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const promptResult = ctx.inputs.get('prompt');
    const charImage = ctx.inputs.get('character_image');
    if (!promptResult) throw new Error('CharacterReferenceNode: missing prompt input');
    if (!charImage) throw new Error('CharacterReferenceNode: missing character_image input');

    const prompt = String(promptResult.value ?? '');
    const charImageUrl = String(charImage.value ?? '');
    const sceneImage = ctx.inputs.get('scene_image') ? String(ctx.inputs.get('scene_image')!.value) : undefined;
    const params = ctx.inputs.get('params') ? (ctx.inputs.get('params')!.value as Record<string, unknown>) : {};

    const providerId = String(params.providerId ?? this.params.providerId ?? 'kling');
    const modelId = String(params.modelId ?? this.params.modelId ?? 'kling-3.0');
    const consistencyStrength = Number(this.params.consistencyStrength ?? 80);
    const registerAs = String(this.params.registerAs ?? '');

    const reg = ProviderRegistry.getInstance();
    const provider = reg.get(providerId);
    if (!provider) throw new Error(`Provider "${providerId}" not registered`);

    const options: ProviderOptions = {};
    if (params.apiKey) options.apiKey = String(params.apiKey);
    if (params.apiUrl) options.apiEndpoint = String(params.apiUrl);

    const result = await provider.execute({
      prompt,
      image: { url: charImageUrl, type: DataType.IMAGE },
      params: {
        referenceImages: sceneImage ? [charImageUrl, sceneImage] : [charImageUrl],
        consistencyStrength,
        mode: 'character_consistency',
        registerAs: registerAs || undefined,
      },
      modelConfig: { modelId, provider: providerId, type: 'video' },
    }, options);

    const nr = new Map<string, NodeResult>();
    if (result.taskId) {
      nr.set('result', { portId: 'result', type: DataType.VIDEO, value: null, metadata: { status: 'queued', taskId: result.taskId } });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'queued' });
      if (result.taskId) nr.set('task_id', { portId: 'character_id', type: DataType.TEXT, value: result.taskId });
      return nr;
    }

    if (!result.success) throw new Error(result.error ?? 'CharacterReferenceNode: generation failed');

    const url = String(result.result?.output?.value ?? result.result?.output ?? '');
    nr.set('result', { portId: 'result', type: DataType.VIDEO, value: url, metadata: { provider: providerId, modelId, characterId: registerAs || 'auto' } });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
    if (registerAs) nr.set('character_id', { portId: 'character_id', type: DataType.TEXT, value: registerAs });
    return nr;
  }
}
