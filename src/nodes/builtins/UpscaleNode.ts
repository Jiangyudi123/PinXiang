import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * UpscaleNode — 视频超分辨率节点
 * 将低分辨率视频放大到目标分辨率（720p4K）
 * 对标：Runway/Filmora upscaling
 */
export class UpscaleNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'upscale',
    label: '超分辨率',
    category: 'PostProcess',
    inputs: [
      { id: 'video', name: '视频', type: DataType.VIDEO },
    ],
    outputs: [
      { id: 'result', name: '高清视频', type: DataType.VIDEO },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'targetResolution', label: '目标分辨率', type: 'select', default: '1080p', options: [
        { label: '720p', value: '720p' },
        { label: '1080p', value: '1080p' },
        { label: '4K', value: '4k' },
      ]},
      { key: 'sharpness', label: '锐化程度', type: 'number', default: 50 },
    ],
    icon: '',
    description: '视频超分辨率放大（对标 Runway/Filmora）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'upscale', UpscaleNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const videoInput = ctx.inputs.get('video');
    if (!videoInput) throw new Error('UpscaleNode: missing video input');

    const videoUrl = String(videoInput.value ?? '');
    const targetRes = String(this.params.targetResolution ?? '1080p');
    const sharpness = Number(this.params.sharpness ?? 50);

    const assetsDir = process.env.ASSETS_DIR ?? path.join(process.cwd(), 'data', 'assets');
    if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });
    
    const timestamp = Date.now();
    const outputPath = path.join(assetsDir, `upscaled_${timestamp}.mp4`);

    try {
      const { execSync } = await import('node:child_process');
      const ffmpegPath = process.env.FFMPEG_PATH ?? 'ffmpeg';

      const [w, h] = targetRes === '4k' ? [3840, 2160] : targetRes === '1080p' ? [1920, 1080] : [1280, 720];
      const scale = `scale=${w}:${h}`;
      const unsharp = `unsharp=luma_msize_x=${Math.min(sharpness/25, 7)}:luma_msize_y=${Math.min(sharpness/25, 7)}:luma_amount=${Math.min(sharpness/10, 3)}`;
      
      execSync(`${ffmpegPath} -i "${videoUrl}" -vf "${scale},${unsharp}" -c:v libx264 -preset slow -crf 18 -c:a copy -y "${outputPath}"`, { stdio: 'pipe', timeout: 300000 });

      const nr = new Map<string, NodeResult>();
      nr.set('result', { portId: 'result', type: DataType.VIDEO, value: outputPath, metadata: { resolution: targetRes, sharpness } });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
      return nr;
    } catch (err) {
      console.warn('[UpscaleNode] FFmpeg unavailable:', err);
      const nr = new Map<string, NodeResult>();
      nr.set('result', { portId: 'result', type: DataType.VIDEO, value: videoUrl, metadata: { note: 'FFmpeg not available' } });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'partial' });
      return nr;
    }
  }
}
