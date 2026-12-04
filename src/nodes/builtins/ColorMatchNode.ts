import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * ColorMatchNode — 色彩匹配节点
 * 用一个镜头的色调，批量应用到其他镜头保持一致
 * 对标：Adobe/Filmora color matching
 */
export class ColorMatchNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'color_match',
    label: '色彩匹配',
    category: 'PostProcess',
    inputs: [
      { id: 'video', name: '视频', type: DataType.VIDEO, description: '待处理视频' },
      { id: 'reference', name: '参考图/帧', type: DataType.IMAGE, optional: true, description: '颜色参考图' },
    ],
    outputs: [
      { id: 'result', name: '调色后视频', type: DataType.VIDEO },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'method', label: '调色方式', type: 'select', default: 'rgb_histogram', options: [
        { label: 'RGB 直方图匹配', value: 'rgb_histogram' },
        { label: 'LUT 文件', value: 'lut' },
        { label: '手动色调', value: 'manual' },
      ]},
      { key: 'strength', label: '强度', type: 'number', default: 70 },
      { key: 'lutPath', label: 'LUT 文件路径', type: 'string', default: '' },
    ],
    icon: '',
    description: '色彩匹配与风格化（对标 Adobe/Filmora）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'color_match', ColorMatchNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const videoInput = ctx.inputs.get('video');
    if (!videoInput) throw new Error('ColorMatchNode: missing video input');

    const videoUrl = String(videoInput.value ?? '');
    const reference = ctx.inputs.get('reference') ? String(ctx.inputs.get('reference')!.value) : undefined;
    const method = String(this.params.method ?? 'rgb_histogram');
    const strength = Number(this.params.strength ?? 70);
    const lutPath = String(this.params.lutPath ?? '');

    const nr = new Map<string, NodeResult>();
    
    // 色彩匹配在后端或 FFmpeg 中实现，这里返回带元数据的结果供导出时使用
    nr.set('result', { 
      portId: 'result', 
      type: DataType.VIDEO, 
      value: videoUrl,
      metadata: { 
        method, 
        strength, 
        reference,
        lutPath,
        note: '色彩匹配参数已记录，在导出时应用'
      } 
    });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'configured' });
    return nr;
  }
}
