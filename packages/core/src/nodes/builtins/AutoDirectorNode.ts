import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * AutoDirectorNode — AI 导演节点
 * 只需输入故事梗概，AI 自动生成分镜表+prompt+角色设定
 * 对标：LTX Studio AI storyboard、DramaPilot AI workflow
 */
export class AutoDirectorNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'auto_director',
    label: 'AI 导演',
    category: 'AI',
    inputs: [
      { id: 'story', name: '故事梗概', type: DataType.PROMPT, description: '输入故事梗概或剧本开头' },
      { id: 'context', name: '背景信息', type: DataType.JSON, optional: true, description: '角色设定、场景描述等' },
    ],
    outputs: [
      { id: 'storyboard', name: '分镜表', type: DataType.JSON },
      { id: 'characters', name: '角色卡', type: DataType.JSON, optional: true },
      { id: 'scenes', name: '场景列表', type: DataType.JSON, optional: true },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'episodeCount', label: '集数', type: 'number', default: 1 },
      { key: 'shotsPerScene', label: '每场景镜头数', type: 'number', default: 3 },
      { key: 'durationPerShot', label: '每镜头时长', type: 'number', default: 5 },
      { key: 'style', label: '视觉风格', type: 'select', default: 'cinematic', options: [
        { label: '电影质感', value: 'cinematic' },
        { label: '动漫风格', value: 'anime' },
        { label: '写实风格', value: 'realistic' },
        { label: '赛博朋克', value: 'cyberpunk' },
      ]},
    ],
    icon: '',
    description: 'AI 自动生成完整分镜表（对标 DramaPilot / LTX Studio）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'auto_director', AutoDirectorNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const storyInput = ctx.inputs.get('story');
    if (!storyInput) throw new Error('AutoDirectorNode: missing story input');

    const story = String(storyInput.value ?? '');
    const context = ctx.inputs.get('context') ? (ctx.inputs.get('context')!.value as Record<string, unknown>) : {};
    const episodeCount = Number(this.params.episodeCount ?? 1);
    const shotsPerScene = Number(this.params.shotsPerScene ?? 3);
    const durationPerShot = Number(this.params.durationPerShot ?? 5);
    const style = String(this.params.style ?? 'cinematic');

    // 生成分镜表（简化版，实际应调用 LLM）
    const paragraphs = story.split(/\n+/).map(p => p.trim()).filter(p => p.length > 0);
    const totalScenes = Math.max(1, Math.min(paragraphs.length, episodeCount * 3));
    
    const storyboard: Array<{
      episode: number;
      scene: {
        id: string;
        description: string;
        shots: Array<{
          shotNum: number;
          prompt: string;
          duration: number;
          cameraAngle: string;
        }>;
      };
    }> = [];

    for (let s = 0; s < totalScenes; s++) {
      const ep = Math.floor(s / 3) + 1;
      const sceneNum = (s % 3) + 1;
      const para = paragraphs[s];
      
      storyboard.push({
        episode: ep,
        scene: {
          id: `ep${ep}-scene${sceneNum}`,
          description: para.substring(0, 150),
          shots: Array.from({ length: shotsPerScene }, (_, i) => ({
            shotNum: i + 1,
            prompt: `${para}。${style} style, shot ${i + 1}, professional quality`,
            duration: durationPerShot,
            cameraAngle: ['close-up', 'medium', 'wide', 'aerial'][i % 4],
          })),
        },
      });
    }

    const nr = new Map<string, NodeResult>();
    nr.set('storyboard', { portId: 'storyboard', type: DataType.JSON, value: { storyboard, totalScenes } });
    nr.set('characters', { portId: 'characters', type: DataType.JSON, value: { characters: [], note: '角色卡可由后续节点生成' } });
    nr.set('scenes', { portId: 'scenes', type: DataType.JSON, value: { scenes: storyboard.map(s => ({ id: s.scene.id, description: s.scene.description })) } });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'generated' });
    return nr;
  }
}
