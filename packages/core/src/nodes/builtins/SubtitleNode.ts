import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

// 浏览器安全守卫：process 在浏览器中不存在，仅在 execute() 内按需读取
function getAssetsDir(): string {
  if (typeof process !== "undefined" && process.env && process.env.ASSETS_DIR) {
    return process.env.ASSETS_DIR;
  }
  if (typeof process !== "undefined" && typeof process.cwd === "function") {
    return path.join(process.cwd(), "data", "assets");
  }
  return "data/assets";
}
function getFfmpegPath(): string {
  if (typeof process !== "undefined" && process.env && process.env.FFMPEG_PATH) {
    return process.env.FFMPEG_PATH;
  }
  return "ffmpeg";
}

/**
 * SubtitleNode — 自动字幕节点
 * 将 TTS 生成的字幕 JSON 烧录到视频上，支持多种样式
 * 对标：Adobe Premiere 自动字幕、Swiftia 动画字幕样式
 */
export class SubtitleNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'subtitle',
    label: '字幕合成',
    category: 'PostProcess',
    inputs: [
      { id: 'video', name: '视频', type: DataType.VIDEO, description: '输入视频 URL 或路径' },
      { id: 'subtitle_data', name: '字幕数据', type: DataType.JSON, description: 'TTS 输出的字幕 JSON' },
    ],
    outputs: [
      { id: 'result', name: '带字幕视频', type: DataType.VIDEO },
      { id: 'srt_path', name: 'SRT 文件路径', type: DataType.TEXT, optional: true },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'style', label: '字幕样式', type: 'select', default: 'classic', options: [
        { label: '经典黑底白字', value: 'classic' },
        { label: '描边大字', value: 'outline' },
        { label: '顶部居中', value: 'top' },
        { label: '底部滚动', value: 'scroll' },
      ]},
      { key: 'fontSize', label: '字号', type: 'number', default: 24 },
      { key: 'position', label: '位置', type: 'select', default: 'bottom', options: [
        { label: '底部', value: 'bottom' },
        { label: '顶部', value: 'top' },
        { label: '居中', value: 'middle' },
      ]},
      { key: 'fontName', label: '字体', type: 'string', default: 'Microsoft YaHei' },
      { key: 'mergeSegments', label: '合并段数', type: 'number', default: 1, description: '每 N 个分段合并为一条字幕' },
    ],
    icon: '',
    description: '将字幕烧录到视频上（支持 FFmpeg 硬编码）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'subtitle', SubtitleNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const videoInput = ctx.inputs.get('video');
    const subtitleInput = ctx.inputs.get('subtitle_data');
    if (!videoInput) throw new Error('SubtitleNode: missing video input');
    if (!subtitleInput) throw new Error('SubtitleNode: missing subtitle_data input');

    const videoUrl = String(videoInput.value ?? '');
    const subtitleData = subtitleInput.value as Record<string, unknown>;
    const segments = (subtitleData.segments as Array<{ part: string; start_ms: number; end_ms: number }>) || [];
    if (segments.length === 0) throw new Error('SubtitleNode: no segments in subtitle data');

    const style = String(this.params.style ?? 'classic');
    const fontSize = Number(this.params.fontSize ?? 24);
    const position = String(this.params.position ?? 'bottom');
    const fontName = String(this.params.fontName ?? 'Microsoft YaHei');
    const mergeSegments = Number(this.params.mergeSegments ?? 1);

    // 生成 SRT 内容
    const srtLines: string[] = [];
    let srtIndex = 1;
    for (let i = 0; i < segments.length; i += mergeSegments) {
      const batch = segments.slice(i, i + mergeSegments);
      const text = batch.map(s => s.part).join(' ');
      const startMs = batch[0].start_ms;
      const endMs = batch[batch.length - 1].end_ms;
      srtLines.push(`${srtIndex}\n${this._msToSrtTime(startMs)} --> ${this._msToSrtTime(endMs)}\n${text}\n`);
      srtIndex++;
    }
    const srtContent = srtLines.join('\n');

    // 保存 SRT 文件
    const assetsDir = getAssetsDir();
    if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });
    const timestamp = Date.now();
    const srtPath = path.join(assetsDir, `subtitle_${timestamp}.srt`);
    fs.writeFileSync(srtPath, srtContent, 'utf8');

    // 构建 FFmpeg 滤镜
    const filterString = this._buildFilterString(position, fontSize, fontName, style);
    const outputPath = path.join(assetsDir, `subtitle_${timestamp}_output.mp4`);

    // 尝试用 FFmpeg 合并
    const exitCode = await this._runFFmpeg(videoUrl, outputPath, filterString);

    const nr = new Map<string, NodeResult>();
    if (exitCode === 0) {
      nr.set('result', { portId: 'result', type: DataType.VIDEO, value: outputPath, metadata: { method: 'ffmpeg' } });
    } else {
      // FFmpeg 不可用时降级：返回原视频路径 + SRT 路径
      console.warn(`[SubtitleNode] FFmpeg failed (exit ${exitCode}), returning original video with SRT reference`);
      nr.set('result', { portId: 'result', type: DataType.VIDEO, value: videoUrl, metadata: { method: 'passthrough', srtPath } });
    }
    nr.set('srt_path', { portId: 'srt_path', type: DataType.TEXT, value: srtPath });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: exitCode === 0 ? 'success' : 'partial' });
    return nr;
  }

  private _msToSrtTime(ms: number): string {
    const totalSec = Math.floor(ms / 1000);
    const hours = Math.floor(totalSec / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    const millis = ms % 1000;
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')},${millis.toString().padStart(3, '0')}`;
  }

  private _buildFilterString(position: string, fontSize: number, fontName: string, style: string): string {
    const color = style === 'classic' ? 'black' : 'white';
    const borderColor = style === 'classic' ? 'white' : 'black';
    const borderSize = style === 'classic' ? 2 : 0;
    const alpha = style === 'outline' ? 0.8 : 1;
    
    let y: string;
    switch (position) {
      case 'top': y = 'h*0.1'; break;
      case 'middle': y = 'h*0.45'; break;
      default: y = 'h*0.88';
    }

    const drawtext = `drawtext=text='${fontName}':fontsize=${fontSize}:fontcolor=${color}:bordercolor=${borderColor}:borderw=${borderSize}:x=(w-text_w)/2:y=${y}:alpha=${alpha}`;
    return drawtext;
  }

  private async _runFFmpeg(inputPath: string, outputPath: string, filter: string): Promise<number> {
    try {
      const { execSync } = await import('node:child_process');
      // 将滤镜与滤镜图拼接
      const ffmpegPath = getFfmpegPath();
      const filterComplex = `[0:v]${filter}[vout]`;
      const cmd = `${ffmpegPath} -i "${inputPath}" -vf "${filterComplex}" -c:v libx264 -c:a copy -y "${outputPath}"`;
      execSync(cmd, { stdio: 'pipe', timeout: 60000 });
      return 0;
    } catch {
      return -1;
    }
  }
}
