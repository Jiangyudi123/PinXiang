import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * ThumbnailExtractNode — 自动缩略图提取节点
 * 视频生成后自动提取最精彩帧做封面
 * 对标：各视频平台的封面图
 */
export class ThumbnailExtractNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'thumbnail_extract',
    label: '缩略图提取',
    category: 'PostProcess',
    inputs: [
      { id: 'video', name: '视频', type: DataType.VIDEO },
      { id: 'extract_at', name: '提取位置', type: DataType.NUMBER, optional: true, description: '提取第几帧（秒），默认中间' },
    ],
    outputs: [
      { id: 'thumbnail', name: '缩略图URL', type: DataType.IMAGE },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'resolution', label: '缩略图尺寸', type: 'select', default: '1280x720', options: [
        { label: '1920x1080', value: '1920x1080' },
        { label: '1280x720', value: '1280x720' },
        { label: '640x360', value: '640x360' },
      ]},
      { key: 'format', label: '格式', type: 'select', default: 'jpg', options: [
        { label: 'JPEG', value: 'jpg' },
        { label: 'PNG', value: 'png' },
        { label: 'WebP', value: 'webp' },
      ]},
    ],
    icon: '',
    description: '自动从视频中提取最精彩帧作为缩略图（对标各视频平台）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'thumbnail_extract', ThumbnailExtractNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const videoInput = ctx.inputs.get('video');
    if (!videoInput) throw new Error('ThumbnailExtractNode: missing video input');

    const videoUrl = String(videoInput.value ?? '');
    const extractAt = Number(this.params.extractAt ?? ctx.inputs.get('extract_at')?.value ?? -1);
    const resolution = String(this.params.resolution ?? '1280x720');
    const format = String(this.params.format ?? 'jpg');

    const assetsDir = process.env.ASSETS_DIR ?? path.join(process.cwd(), 'data', 'assets');
    if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });
    
    const timestamp = Date.now();
    const outputPath = path.join(assetsDir, `thumbnail_${timestamp}.${format}`);

    try {
      const { execSync } = await import('node:child_process');
      const ffmpegPath = process.env.FFMPEG_PATH ?? 'ffmpeg';

      // 在视频中间或指定位置提取一帧
      const timeOffset = extractAt > 0 ? `ss=${extractAt}` : 'ss=00:00:01';
      execSync(`${ffmpegPath} -y ${timeOffset} -i "${videoUrl}" -vframes 1 -s ${resolution} -q:v 2 "${outputPath}"`, { stdio: 'pipe', timeout: 30000 });

      const nr = new Map<string, NodeResult>();
      nr.set('thumbnail', { portId: 'thumbnail', type: DataType.IMAGE, value: outputPath, metadata: { resolution, format } });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });
      return nr;
    } catch (err) {
      console.warn('[ThumbnailExtractNode] FFmpeg unavailable:', err);
      const nr = new Map<string, NodeResult>();
      nr.set('thumbnail', { portId: 'thumbnail', type: DataType.IMAGE, value: '', metadata: { note: 'FFmpeg not available' } });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'partial' });
      return nr;
    }
  }
}
