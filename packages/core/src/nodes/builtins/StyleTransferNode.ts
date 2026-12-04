import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * StyleTransferNode — 风格转移节点
 * 选择"赛博朋克/水墨/动漫"等风格，一键套用到视频
 * 对标：Kling O1 style emulation
 */
export class StyleTransferNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'style_transfer',
    label: '风格转移',
    category: 'PostProcess',
    inputs: [
      { id: 'video', name: '视频', type: DataType.VIDEO },
      { id: 'style_image', name: '风格参考', type: DataType.IMAGE, optional: true, description: '风格参考图' },
    ],
    outputs: [
      { id: 'result', name: '风格化视频', type: DataType.VIDEO },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'style', label: '风格预设', type: 'select', default: 'cyberpunk', options: [
        { label: '赛博朋克', value: 'cyberpunk' },
        { label: '水墨画风', value: 'ink_wash' },
        { label: '动漫风格', value: 'anime' },
        { label: '电影质感', value: 'cinematic' },
        { label: '复古胶片', value: 'vintage_film' },
        { label: '水彩画', value: 'watercolor' },
      ]},
      { key: 'strength', label: '强度', type: 'number', default: 80 },
    ],
    icon: '',
    description: '风格化视频处理（对标 Kling O1）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'style_transfer', StyleTransferNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const videoInput = ctx.inputs.get('video');
    if (!videoInput) throw new Error('StyleTransferNode: missing video input');

    const videoUrl = String(videoInput.value ?? '');
    const styleImage = ctx.inputs.get('style_image') ? String(ctx.inputs.get('style_image')!.value) : undefined;
    const style = String(this.params.style ?? 'cyberpunk');
    const strength = Number(this.params.strength ?? 80);

    const nr = new Map<string, NodeResult>();
    nr.set('result', { 
      portId: 'result', 
      type: DataType.VIDEO, 
      value: videoUrl,
      metadata: { style, strength, styleImage, note: '风格化参数已记录，导出时应用' } 
    });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'configured' });
    return nr;
  }
}
