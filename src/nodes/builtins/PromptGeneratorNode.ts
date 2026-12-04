import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ConfigProvider } from '../../config/ConfigProvider.ts';

/**
 * PromptGeneratorNode — 提示词生成器
 * 支持手动输入、大模型自动生成、混合模式
 */
export class PromptGeneratorNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'prompt_generator',
    label: '提示词生成',
    category: 'Processing',
    inputs: [
      { id: 'text', name: '用户输入', type: DataType.TEXT, optional: true },
      { id: 'context', name: '上下文', type: DataType.TEXT, optional: true },
      { id: 'image', name: '参考图', type: DataType.IMAGE, optional: true },
    ],
    outputs: [
      { id: 'prompt', name: 'Prompt', type: DataType.PROMPT },
      { id: 'prompt_text', name: 'Prompt文本', type: DataType.TEXT },
      { id: 'source', name: '来源', type: DataType.TEXT },
    ],
    params: [
      { key: 'mode', label: '生成模式', type: 'select', default: 'manual', options: [
        { label: '手动输入', value: 'manual' },
        { label: '大模型生成', value: 'auto' },
        { label: '手动+大模型混合', value: 'hybrid' },
      ] },
      { key: 'providerId', label: 'Provider', type: 'select', default: 'agnes', options: [
        { label: 'Agnes', value: 'agnes' },
        { label: 'Qwen', value: 'qwen' },
        { label: '自动选择', value: 'auto' },
      ] },
      { key: 'modelId', label: '模型', type: 'select', default: 'agnes-turbo', options: [
        { label: 'agnes-turbo', value: 'agnes-turbo' },
        { label: 'agnes-plus', value: 'agnes-plus' },
        { label: 'agnes-max', value: 'agnes-max' },
        { label: 'agnes-long', value: 'agnes-long' },
        { label: 'agnes-image', value: 'agnes-image' },
      ] },
      { key: 'systemPrompt', label: 'System Prompt', type: 'textarea', default: '你是一位专业的AI绘画提示词工程师。请根据用户输入生成高质量的文生图提示词。要求：1. 使用英文 2. 包含主体、场景、风格、光影、细节 3. 长度控制在50-100词' },
      { key: 'maxRetries', label: '最大重试', type: 'number', default: 2 },
    ],
    icon: '',
    description: '提示词生成器：支持手动输入、大模型自动生成或混合模式',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'prompt_generator', PromptGeneratorNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const mode = String(ctx.params.mode ?? 'manual');
    const providerId = String(ctx.params.providerId ?? 'auto');
    const modelId = String(ctx.params.modelId ?? 'qwen-turbo');
    const systemPrompt = String(ctx.params.systemPrompt ?? '');
    const maxRetries = Number(ctx.params.maxRetries ?? 2);

    const userText = String(ctx.inputs.get('text')?.value ?? '');
    const contextText = String(ctx.inputs.get('context')?.value ?? '');
    const imageData = ctx.inputs.get('image')?.value ? {
      url: String(ctx.inputs.get('image')!.value),
      type: DataType.IMAGE
    } : null;

    // 如果用户没有输入文本，使用节点参数中的默认文本
    const defaultText = String(ctx.params.manualPrompt ?? ctx.params.defaultPrompt ?? '');
    const finalUserText = userText || defaultText;

    let finalPrompt = '';
    let source = mode;

    if (mode === 'manual') {
      finalPrompt = finalUserText;
      source = 'manual';
    } else if (mode === 'auto') {
      const generated = await this._generateWithLLM(ctx, userText, contextText, imageData, systemPrompt, providerId, modelId, maxRetries);
      finalPrompt = generated;
      source = 'auto_generated';
    } else if (mode === 'hybrid') {
      const enhanced = await this._generateWithLLM(ctx, finalUserText, contextText + '\n\n用户指定方向：' + finalUserText, imageData, systemPrompt, providerId, modelId, maxRetries);
      finalPrompt = enhanced;
      source = 'hybrid';
    }

    if (!finalPrompt.trim()) {
      throw new Error('PromptGeneratorNode: 无法生成提示词');
    }

    const results = new Map<string, NodeResult>();
    results.set('prompt', {
      portId: 'prompt',
      type: DataType.PROMPT,
      value: finalPrompt,
      metadata: { source, mode, providerId, modelId, durationMs: 0 },
    });
    results.set('prompt_text', {
      portId: 'prompt_text',
      type: DataType.TEXT,
      value: finalPrompt,
    });
    results.set('source', {
      portId: 'source',
      type: DataType.TEXT,
      value: source,
    });

    console.log(`[PromptGeneratorNode] ${source} mode, prompt: ${finalPrompt.slice(0, 50)}...`);
    return results;
  }

  private async _generateWithLLM(
    ctx: NodeExecutionContext,
    userText: string,
    contextText: string,
    imageData: { url: string; type: string } | null,
    systemPrompt: string,
    providerId: string,
    modelId: string,
    maxRetries: number
  ): Promise<string> {
    // 确定 API key 和 endpoint
    let apiKey = '';
    let endpoint = '';
    let chatModel = modelId;

    if (providerId === 'qwen') {
      apiKey = ConfigProvider.get('QWEN_API_KEY') ?? '';
      if (apiKey) {
        endpoint = ConfigProvider.qwenEndpoint;
      }
    }

    if (!apiKey) {
      apiKey = ConfigProvider.get('AGNES_API_KEY') ?? '';
      if (apiKey) {
        endpoint = ConfigProvider.agnesEndpoint;
      }
    }

    if (!apiKey) {
      throw new Error('PromptGeneratorNode: 没有可用的 LLM Provider（请配置 AGNES_API_KEY 或 QWEN_API_KEY）');
    }

    // 构建消息内容
    const userContent = [
      systemPrompt ? `系统指令：${systemPrompt}` : '',
      contextText ? `上下文：${contextText}` : '',
      userText ? `用户需求：${userText}` : '',
      imageData ? `参考图URL：${imageData.url}` : '',
      '',
      '请生成一条高质量的图像生成提示词（英文，50-100词）。'
    ].filter(Boolean).join('\n\n');

    const body = {
      model: chatModel,
      messages: [
        { role: 'system', content: systemPrompt || 'You are a professional AI image prompt engineer.' },
        { role: 'user', content: userContent }
      ],
      max_tokens: 400,
      temperature: 0.7,
    };

    let lastError: string | undefined;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const response = await fetch(`${endpoint}/chat/completions`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(60000),
        });

        if (!response.ok) {
          const errText = await response.text();
          throw new Error(`HTTP ${response.status}: ${errText.slice(0, 200)}`);
        }

        const data = await response.json() as any;
        const text = data.choices?.[0]?.message?.content?.trim() || '';
        
        if (!text) throw new Error('Empty response from LLM');

        ctx.context.addPrompt({
          text: text,
          source: 'auto',
          iteration: ctx.context.promptHistory.length + 1,
        });

        console.log(`[PromptGeneratorNode] LLM generated: ${text.slice(0, 80)}...`);
        return text;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        console.warn(`[PromptGeneratorNode] attempt ${attempt} failed: ${lastError}`);
        if (attempt < maxRetries) await new Promise(r => setTimeout(r, 1000 * attempt));
      }
    }
    throw new Error('PromptGeneratorNode: 所有重试失败，最后错误: ' + lastError);
  }
}
