import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * ScriptImportNode — 批量导入剧本节点
 * 上传 TXT/DOCX 文件，AI 自动拆分为分镜列表
 */
export class ScriptImportNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'script_import',
    label: '剧本导入',
    category: 'Input',
    inputs: [
      { id: 'script_file', name: '剧本文件', type: DataType.TEXT, description: '剧本内容或文件路径' },
      { id: 'episode_count', name: '集数', type: DataType.NUMBER, optional: true },
    ],
    outputs: [
      { id: 'storyboard', name: '分镜列表', type: DataType.JSON },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'splitMode', label: '拆分模式', type: 'select', default: 'scene', options: [
        { label: '按场景', value: 'scene' },
        { label: '按幕', value: 'act' },
        { label: '按对话段落', value: 'dialogue' },
      ]},
      { key: 'format', label: '输出格式', type: 'select', default: 'shot_list', options: [
        { label: '分镜表', value: 'shot_list' },
        { label: 'JSON 数组', value: 'json' },
        { label: 'Markdown', value: 'markdown' },
      ]},
    ],
    icon: '',
    description: '批量导入剧本并自动生成 AI 分镜（对标 DramaPilot / LTX Studio）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'script_import', ScriptImportNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const scriptInput = ctx.inputs.get('script_file');
    if (!scriptInput) throw new Error('ScriptImportNode: missing script_file input');

    const scriptContent = String(scriptInput.value ?? '');
    const episodeCount = Number(this.params.episodeCount ?? ctx.inputs.get('episode_count')?.value ?? 1);
    const splitMode = String(this.params.splitMode ?? 'scene');
    const format = String(this.params.format ?? 'shot_list');

    // 解析剧本内容（简化版，实际应调用 LLM 分析）
    const paragraphs = scriptContent.split(/\n\s*\n/).filter(p => p.trim());
    const storyboard: Array<{ 
      sceneId: string; 
      sceneDescription: string; 
      shots: Array<{ shotNum: number; prompt: string; duration: number; cameraAngle: string }> 
    }> = [];

    // 简单按段落拆分（实际应由 LLM 智能拆分）
    paragraphs.slice(0, episodeCount).forEach((para, i) => {
      const sentences = para.split(/[。！？]/).filter(s => s.trim());
      storyboard.push({
        sceneId: `scene-${i + 1}`,
        sceneDescription: para.trim().substring(0, 100),
        shots: sentences.slice(0, 5).map((s, j) => ({
          shotNum: j + 1,
          prompt: s.trim() + ' cinematic shot, professional quality',
          duration: 5,
          cameraAngle: j % 3 === 0 ? 'close-up' : j % 3 === 1 ? 'medium' : 'wide',
        })),
      });
    });

    const nr = new Map<string, NodeResult>();
    nr.set('storyboard', { 
      portId: 'storyboard', 
      type: DataType.JSON, 
      value: { storyboard, format, totalScenes: storyboard.length, totalShots: storyboard.reduce((sum, s) => sum + s.shots.length, 0) } 
    });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'parsed' });
    return nr;
  }
}
