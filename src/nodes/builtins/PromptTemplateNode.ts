import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';

/**
 * PromptTemplateNode — Prompt 模板库节点
 * 内置优质 prompt 模板，按场景分类
 */
export class PromptTemplateNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'prompt_template',
    label: 'Prompt 模板库',
    category: 'Input',
    inputs: [],
    outputs: [
      { id: 'prompt', name: 'Prompt', type: DataType.PROMPT },
      { id: 'template_name', name: '模板名', type: DataType.TEXT },
    ],
    params: [
      { key: 'category', label: '场景分类', type: 'select', default: 'product', options: [
        { label: '产品展示', value: 'product' },
        { label: '人物肖像', value: 'portrait' },
        { label: '风景自然', value: 'landscape' },
        { label: '动作特效', value: 'action' },
        { label: '动画风格', value: 'animation' },
        { label: '电影质感', value: 'cinematic' },
      ]},
      { key: 'template', label: '具体模板', type: 'select', default: '', options: [] },
    ],
    icon: '',
    description: '内置 Prompt 模板库，快速填充高质量提示词',
    version: 1,
  };

  // 内置模板库
  static readonly TEMPLATES = {
    product: [
      { label: '产品特写-柔光', value: 'Professional product photography, soft lighting, clean white background, 8K, highly detailed' },
      { label: '产品动态展示', value: 'Dynamic product showcase, slow rotation, studio lighting, cinematic depth of field' },
      { label: '产品使用场景', value: 'Product in use, lifestyle scene, natural lighting, authentic atmosphere' },
    ],
    portrait: [
      { label: '人物肖像-电影感', value: 'Cinematic portrait, dramatic lighting, shallow depth of field, film grain, 35mm lens' },
      { label: '人物肖像-清新', value: 'Fresh portrait photography, natural lighting, soft colors, clean background' },
      { label: '人物肖像-复古', value: 'Vintage portrait style, warm tones, film simulation, nostalgic atmosphere' },
    ],
    landscape: [
      { label: '风景-航拍', value: 'Aerial drone shot, vast landscape, golden hour, cinematic composition, 4K' },
      { label: '风景-微距', value: 'Macro photography, extreme close-up, bokeh, delicate details, soft lighting' },
      { label: '风景-延时', value: 'Time-lapse, moving clouds, changing light, epic landscape, dynamic range' },
    ],
    action: [
      { label: '动作-快节奏', value: 'Fast-paced action sequence, dynamic camera movement, motion blur, intense energy' },
      { label: '动作-慢动作', value: 'Slow motion, detailed physics, particle effects, dramatic timing' },
      { label: '动作-特效', value: 'VFX heavy, explosions, debris, dynamic lighting, Hollywood quality' },
    ],
    animation: [
      { label: '动画-2D风格', value: '2D animation style, clean lines, vibrant colors, smooth motion' },
      { label: '动画-3D卡通', value: '3D cartoon style, Pixar-like, rounded shapes, expressive characters' },
      { label: '动画-手绘', value: 'Hand-drawn animation, sketch style, traditional art, paper texture' },
    ],
    cinematic: [
      { label: '电影-史诗感', value: 'Epic cinematic scene, wide angle, dramatic shadows, color graded, IMAX quality' },
      { label: '电影-悬疑感', value: 'Suspenseful cinematic, low key lighting, noir atmosphere, tense mood' },
      { label: '电影-浪漫感', value: 'Romantic cinematic, warm color palette, soft focus, dreamy atmosphere' },
    ],
  };

  constructor(instanceId: string) {
    super(instanceId, 'prompt_template', PromptTemplateNode.DEFINITION);
    // 动态更新可选模板
    this.definition.params.find(p => p.key === 'template')!.options = 
      PromptTemplateNode.TEMPLATES[this.params.category as keyof typeof PromptTemplateNode.TEMPLATES] || [];
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const category = String(this.params.category ?? 'product');
    const templateKey = String(this.params.template ?? '');

    // 获取对应模板的 prompt
    const templates = PromptTemplateNode.TEMPLATES[category as keyof typeof PromptTemplateNode.TEMPLATES] || [];
    const selectedTemplate = templates.find(t => t.value === templateKey) || templates[0];

    const nr = new Map<string, NodeResult>();
    nr.set('prompt', { portId: 'prompt', type: DataType.PROMPT, value: selectedTemplate?.value ?? '' });
    nr.set('template_name', { portId: 'template_name', type: DataType.TEXT, value: `${category}/${selectedTemplate?.label ?? 'custom'}` });
    return nr;
  }
}
