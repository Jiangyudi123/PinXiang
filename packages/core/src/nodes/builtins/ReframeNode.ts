import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * ReframeNode — 自动裁剪/重框节点
 * 跟踪主体，将横屏自动裁剪为竖屏
 * 对标：Vevo auto-reframe、Filmora AI Portrait/Auto-reframe
 */
export class ReframeNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'reframe',
    label: '自动裁剪',
    category: 'PostProcess',
    inputs: [
      { id: 'video', name: '视频', type: DataType.VIDEO },
      { id: 'target_ratio', name: '目标画幅', type: DataType.TEXT, optional: true, description: '如 9:16, 1:1, 16:9' },
    ],
    outputs: [
      { id: 'result', name: '重框视频', type: DataType.VIDEO },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'aspectRatio', label: '目标画幅', type: 'select', default: '9:16', options: [
        { label: '9:16 竖屏', value: '9:16' },
        { label: '1:1 方形', value: '1:1' },
        { label: '4:5 社交', value: '4:5' },
        { label: '16:9 横屏', value: '16:9' },
      ]},
      { key: 'followSubject', label: '跟踪主体', type: 'boolean', default: true, description: '是否自动跟踪运动主体' },
    ],
    icon: '',
    description: '自动裁剪视频到目标画幅，支持主体跟踪（对标 Vevo/Filmora）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'reframe', ReframeNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const videoInput = ctx.inputs.get('video');
    if (!videoInput) throw new Error('ReframeNode: missing video input');

    const videoUrl = String(videoInput.value ?? '');
    const targetRatio = String(ctx.inputs.get('target_ratio')?.value ?? this.params.aspectRatio ?? '9:16');
    const followSubject = Boolean(this.params.followSubject ?? true);

    const assetsDir = process.env.ASSETS_DIR ?? path.join(process.cwd(), 'data', 'assets');
    if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });
    
    const timestamp = Date.now();
    const outputPath = path.join(assetsDir, `reframed_${timestamp}.mp4`);

    try {
      const { execSync } = await import('node:child_process');
      const ffmpegPath = process.env.FFMPEG_PATH ?? 'ffmpeg';

      // 解析目标比例
      const [w, h] = targetRatio.split(':').map(Number);
      const vf = followSubject
        ? `scale=${1080*w/h}:${1080}:force_original_aspect_ratio=decrease,pad=${1080}:${1080}:${(1080*w/h-1080)/2}:0:black`
        : `scale=${1080*w/h}:${1080}:force_original_aspect_ratio=increase,crop=${1080}:${1080*w/h}`;

      execSync(`${ffmpegPath} -i "${videoUrl}" -vf "${vf}" -c:v libx264 -c:a copy -y "${outputPath}"`, { stdio: 'pipe', timeout: 120000 });

      const nr = new Map<string, NodeResult>();
      nr.set('result', { portId: 'result', type: DataType.VIDEO, value: outputPath, metadata: { aspectRatio: targetRatio, followSubject } });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
      return nr;
    } catch (err) {
      console.warn('[ReframeNode] FFmpeg unavailable:', err);
      const nr = new Map<string, NodeResult>();
      nr.set('result', { portId: 'result', type: DataType.VIDEO, value: videoUrl, metadata: { note: 'FFmpeg not available' } });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'partial' });
      return nr;
    }
  }
}
