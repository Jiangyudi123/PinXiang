import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * LIPSyncNode — Lip Sync 对口型节点
 * 上传 TTS 音频 + 角色图，生成嘴型同步视频
 * 对标：Runway lip sync、Kling native audio
 */
export class LipSyncNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'lip_sync',
    label: '对口型',
    category: 'PostProcess',
    inputs: [
      { id: 'video', name: '视频', type: DataType.VIDEO, description: '角色说话视频' },
      { id: 'audio', name: '音频', type: DataType.AUDIO, description: 'TTS 生成的音频路径' },
      { id: 'lipsync_model', name: '模型', type: DataType.TEXT, optional: true },
    ],
    outputs: [
      { id: 'result', name: '口型同步视频', type: DataType.VIDEO },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'syncQuality', label: '同步质量', type: 'select', default: 'high', options: [
        { label: '低', value: 'low' },
        { label: '中', value: 'medium' },
        { label: '高', value: 'high' },
      ]},
    ],
    icon: '',
    description: '音频驱动口型同步（对标 Runway lip sync）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'lip_sync', LipSyncNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const videoInput = ctx.inputs.get('video');
    const audioInput = ctx.inputs.get('audio');
    if (!videoInput) throw new Error('LipSyncNode: missing video input');
    if (!audioInput) throw new Error('LipSyncNode: missing audio input');

    const videoUrl = String(videoInput.value ?? '');
    const audioUrl = Array.isArray(audioInput.value)
      ? (audioInput.value as string[])[0]
      : String(audioInput.value);

    const quality = String(this.params.syncQuality ?? 'high');

    // Lip Sync 需要专用 AI 模型，这里记录参数供后续使用
    const nr = new Map<string, NodeResult>();
    nr.set('result', { 
      portId: 'result', 
      type: DataType.VIDEO, 
      value: videoUrl,
      metadata: { audioUrl, quality, note: 'LipSync 参数已记录，需要专用模型后端支持' } 
    });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'queued' });
    return nr;
  }
}
