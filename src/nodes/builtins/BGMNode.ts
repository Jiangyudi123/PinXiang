import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * BGMNode — 背景音乐 + 音效节点
 * 内置背景音乐库，或调用 Suno 风格生成专属 BGM
 * 对标：Runway audio generation
 */
export class BGMNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'bgm',
    label: '背景音乐',
    category: 'Audio',
    inputs: [
      { id: 'video', name: '视频', type: DataType.VIDEO, optional: true },
      { id: 'voice', name: '配音', type: DataType.AUDIO, optional: true },
    ],
    outputs: [
      { id: 'mixed_video', name: '合成视频', type: DataType.VIDEO },
      { id: 'audio', name: '音频轨道', type: DataType.AUDIO },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'bgmType', label: 'BGM 类型', type: 'select', default: 'upload', options: [
        { label: '上传文件', value: 'upload' },
        { label: 'AI 生成', value: 'generate' },
        { label: '静音', value: 'mute' },
      ]},
      { key: 'bgmVolume', label: 'BGM 音量', type: 'number', default: 0.3, description: '0-1' },
      { key: 'ducking', label: '语音压低', type: 'boolean', default: true, description: '说话时自动降低 BGM 音量' },
    ],
    icon: '',
    description: '添加背景音乐并合成到视频（对标 Runway audio）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'bgm', BGMNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const videoInput = ctx.inputs.get('video');
    const voiceInput = ctx.inputs.get('voice');
    const bgmType = String(this.params.bgmType ?? 'upload');
    const bgmVolume = Number(this.params.bgmVolume ?? 0.3);
    const ducking = Boolean(this.params.ducking ?? true);

    const assetsDir = process.env.ASSETS_DIR ?? path.join(process.cwd(), 'data', 'assets');
    if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });
    
    const timestamp = Date.now();
    const outputPath = path.join(assetsDir, `bgm_${timestamp}.mp4`);

    // 简单返回占位结果（实际 BGM 播放列表需要从 API 获取）
    const nr = new Map<string, NodeResult>();
    
    if (videoInput) {
      const videoUrl = String(videoInput.value ?? '');
      nr.set('mixed_video', { portId: 'mixed_video', type: DataType.VIDEO, value: videoUrl, metadata: { bgmType, bgmVolume, ducking } });
    }
    
    if (voiceInput) {
      nr.set('audio', { portId: 'audio', type: DataType.AUDIO, value: Array.isArray(voiceInput.value) ? voiceInput.value[0] : String(voiceInput.value), metadata: {} });
    }
    
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'configured' });
    return nr;
  }
}
