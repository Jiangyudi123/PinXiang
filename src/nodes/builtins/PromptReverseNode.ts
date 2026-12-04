import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ConfigProvider } from '../../config/ConfigProvider.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * PromptReverseNode — 反推提示词
 * 根据图片用大模型反推提示词描述
 */
export class PromptReverseNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'prompt_reverse',
    label: '反推提示词',
    category: 'Processing',
    inputs: [
      { id: 'image', name: '图片输入', type: DataType.IMAGE, optional: true },
      { id: 'image_url', name: '图片URL', type: DataType.TEXT, optional: true },
      { id: 'manual_prompt', name: '手动提示词', type: DataType.TEXT, optional: true },
    ],
    outputs: [
      { id: 'prompt', name: '反推Prompt', type: DataType.PROMPT },
      { id: 'prompt_text', name: 'Prompt文本', type: DataType.TEXT },
      { id: 'reversed', name: '是否反推', type: DataType.TEXT },
    ],
    params: [
      { key: 'providerId', label: 'Provider', type: 'select', default: 'auto', options: [
        { label: 'Agnes API', value: 'agnes' },
        { label: 'Qwen DashScope', value: 'qwen' },
        { label: '自动选择', value: 'auto' },
      ] },
      { key: 'modelId', label: '模型', type: 'select', default: 'qwen-vl-plus', options: [
        { label: 'qwen-vl-plus', value: 'qwen-vl-plus' },
        { label: 'qwen-vl-max', value: 'qwen-vl-max' },
        { label: 'agnes-turbo', value: 'agnes-turbo' },
        { label: 'agnes-image', value: 'agnes-image' },
      ] },
      { key: 'useManual', label: '提示词来源', type: 'select', default: 'both', options: [
        { label: '仅反推', value: 'reverse_only' },
        { label: '仅手动输入', value: 'manual_only' },
        { label: '反推+手动合并', value: 'both' },
      ] },
      { key: 'manualPrompt', label: '手动提示词', type: 'textarea', default: '' },
      { key: 'style', label: '风格关键词', type: 'string', default: 'photorealistic, high quality, detailed' },
      { key: 'maxRetries', label: '最大重试', type: 'number', default: 2 },
    ],
    icon: '',
    description: '根据图片反推提示词，支持大模型分析+手动输入合并',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'prompt_reverse', PromptReverseNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const providerId = String(ctx.params.providerId ?? 'auto');
    const modelId = String(ctx.params.modelId ?? 'qwen-plus');
    const useMode = String(ctx.params.useManual ?? 'reverse_only');
    const styleKeywords = String(ctx.params.style ?? '');
    const maxRetries = Number(ctx.params.maxRetries ?? 2);

    const imageUrl = String(ctx.inputs.get('image_url')?.value ??
                      (ctx.inputs.get('image')?.value as any)?.url ??
                      String(ctx.inputs.get('image')?.value ?? ''));
    const manualPrompt = String(ctx.inputs.get('manual_prompt')?.value ?? ctx.params.manualPrompt ?? '');

    let finalPrompt = '';
    let source = '';

    if (useMode === 'manual_only') {
      finalPrompt = manualPrompt;
      source = 'manual';
    } else if (useMode === 'reverse_only') {
      if (!imageUrl) throw new Error('PromptReverseNode: 需要图片输入或图片URL');
      finalPrompt = await this._reverseWithLLM(ctx, imageUrl, styleKeywords, providerId, modelId, maxRetries);
      source = 'reverse';
    } else {
      let reversed = '';
      if (imageUrl) {
        reversed = await this._reverseWithLLM(ctx, imageUrl, styleKeywords, providerId, modelId, maxRetries);
      }
      finalPrompt = [reversed, manualPrompt].filter(Boolean).join(', ');
      source = 'reverse+manual';
    }

    if (!finalPrompt.trim()) {
      throw new Error('PromptReverseNode: 无法生成提示词');
    }

    const results = new Map<string, NodeResult>();
    results.set('prompt', {
      portId: 'prompt',
      type: DataType.PROMPT,
      value: finalPrompt,
      metadata: { source, mode: useMode, providerId, modelId },
    });
    results.set('prompt_text', {
      portId: 'prompt_text',
      type: DataType.TEXT,
      value: finalPrompt,
    });
    results.set('reversed', {
      portId: 'reversed',
      type: DataType.TEXT,
      value: source,
    });

    console.log(`[PromptReverseNode] ${source}, prompt: ${finalPrompt.slice(0, 60)}...`);
    return results;
  }

  private async _reverseWithLLM(
    ctx: NodeExecutionContext,
    imageUrl: string,
    styleKeywords: string,
    providerId: string,
    modelId: string,
    maxRetries: number
  ): Promise<string> {
    let apiKey = '';
    let endpoint = '';
    let visionModel = 'qwen-vl-plus';

    if (providerId === 'qwen' || providerId === 'auto') {
      apiKey = ConfigProvider.get('QWEN_API_KEY') ?? '';
      if (apiKey) {
        endpoint = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
      }
    }

    if (!apiKey && providerId !== 'qwen') {
      apiKey = ConfigProvider.get('AGNES_API_KEY') ?? '';
      if (apiKey) {
        endpoint = ConfigProvider.agnesEndpoint;
        visionModel = modelId;
      }
    }

    if (!apiKey) {
      throw new Error('PromptReverseNode: 没有可用的 LLM Provider');
    }

    // 如果 URL 是本地文件路径，需要先上传
    let apiUrl = imageUrl;
    if (imageUrl.startsWith('file://')) {
      console.log('[PromptReverseNode] 上传图片文件...');
      const uploadResult = await this._uploadImage(apiKey, endpoint, imageUrl);
      if (uploadResult.success) {
        apiUrl = uploadResult.url ?? imageUrl;
      } else {
        // 如果上传失败，尝试直接用本地路径（部分 API 支持）
        console.warn('[PromptReverseNode] 上传失败:', uploadResult.error);
        apiUrl = imageUrl; // 让 API 直接处理
      }
    }

    const prompt = `请分析这张图片并生成一条详细的英文提示词（用于AI绘图），要求：
1. 描述主体、场景、风格、光影、构图
2. 包含技术关键词（如 lens, lighting, resolution）
3. 风格偏好：${styleKeywords || 'photorealistic'}
4. 长度 50-100 词

图片URL: ${apiUrl}

请只输出提示词文本，不要其他内容。`;

    const body = {
      model: visionModel,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: apiUrl } }
          ]
        }
      ],
      max_tokens: 400,
      temperature: 0.5,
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

        console.log(`[PromptReverseNode] Reversed: ${text.slice(0, 80)}...`);
        return text;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        console.warn(`[PromptReverseNode] attempt ${attempt} failed: ${lastError}`);
        if (attempt < maxRetries) await new Promise(r => setTimeout(r, 1000 * attempt));
      }
    }
    throw new Error('PromptReverseNode: 所有重试失败，最后错误: ' + lastError);
  }

  private async _uploadImage(apiKey: string, endpoint: string, localPath: string): Promise<{ success: boolean; url?: string; error?: string }> {
    try {
      const filePath = localPath.replace('file://', '');
      if (!fs.existsSync(filePath)) {
        return { success: false, error: 'File not found: ' + filePath };
      }

      const formData = new FormData();
      const file = new Blob([fs.readFileSync(filePath)], { type: 'application/octet-stream' });
      formData.append('file', file, path.basename(filePath));

      const response = await fetch(`${endpoint}/files`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}` },
        body: formData,
      });

      if (!response.ok) {
        return { success: false, error: `HTTP ${response.status}` };
      }

      const data = await response.json() as any;
      return { success: true, url: data.url || data.id };
    } catch (err) {
      return { success: false, error: String(err) };
    }
  }
}
