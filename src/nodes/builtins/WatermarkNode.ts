import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * WatermarkNode — 水印节点
 * 可选烧录水印文字或 logo
 */
export class WatermarkNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'watermark',
    label: '水印',
    category: 'PostProcess',
    inputs: [
      { id: 'video', name: '视频', type: DataType.VIDEO },
      { id: 'logo', name: 'Logo图', type: DataType.IMAGE, optional: true },
    ],
    outputs: [
      { id: 'result', name: '带水印视频', type: DataType.VIDEO },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'type', label: '水印类型', type: 'select', default: 'text', options: [
        { label: '文字水印', value: 'text' },
        { label: 'Logo水印', value: 'logo' },
      ]},
      { key: 'text', label: '水印文字（留空=不印任何字）', type: 'string', default: '' },
      { key: 'position', label: '位置', type: 'select', default: 'bottom-right', options: [
        { label: '左上', value: 'top-left' },
        { label: '右上', value: 'top-right' },
        { label: '左下', value: 'bottom-left' },
        { label: '右下', value: 'bottom-right' },
        { label: '居中', value: 'center' },
      ]},
      { key: 'opacity', label: '透明度', type: 'number', default: 0.7 },
    ],
    icon: '',
    description: '添加文字或 Logo 水印（对标各平台版权标记）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'watermark', WatermarkNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const videoInput = ctx.inputs.get('video');
    if (!videoInput) throw new Error('WatermarkNode: missing video input');

    const videoUrl = String(videoInput.value ?? '');
    const logoInput = ctx.inputs.get('logo') ? String(ctx.inputs.get('logo')!.value) : undefined;
    const type = String(this.params.type ?? 'text');
    const text = String(this.params.text ?? '');
    const position = String(this.params.position ?? 'bottom-right');
    const opacity = Number(this.params.opacity ?? 0.7);

    const assetsDir = process.env.ASSETS_DIR ?? path.join(process.cwd(), 'data', 'assets');
    if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });
    
    const timestamp = Date.now();
    const outputPath = path.join(assetsDir, `watermarked_${timestamp}.mp4`);

    // 水印参数记录，导出时应用
    const nr = new Map<string, NodeResult>();
    nr.set('result', { 
      portId: 'result', 
      type: DataType.VIDEO, 
      value: videoUrl,
      metadata: { 
        watermarkType: type, 
        text, 
        logo: logoInput, 
        position, 
        opacity,
        note: '水印参数已记录，导出时应用'
      } 
    });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'configured' });
    return nr;
  }
}
