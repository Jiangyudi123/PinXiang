import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * PromptReceiverNode — 提示词承接节点
 *
 * 定位：只做三件事——
 *   1. 承接：从 prompt_input / text_input 上游接收提示词（不生成、不拆分）
 *   2. 可视化：selfResult 回传承接原文 + 编辑后文本，UI 直接展示给用户看
 *   3. 可编辑：edit_prompt 参数是"最终下发"的文本；为空则原样透传承接原文
 *
 * 设计约束（与 PromptAllocNode 的分工）：
 *   - 上游（提示词分配/卖点分层/模板节点）负责"生成 N 条提示词"
 *   - 本节点只负责"单条提示词的承接与微调"——1 个节点 = 1 条提示词 = 1 张图
 *   - 生成效果不好时，用户直接在本节点改 edit_prompt，改完的输出即最终下发给出图节点
 *
 * 参数：
 *   - edit_prompt：编辑后的提示词（覆盖上游）。空 = 透传上游原文
 *   - prepend_platform：是否给每条提示词自动加平台前缀（如"京东 "）
 *   - platform_prefix：平台前缀文本（如"京东"，最终 prompt = "京东 " + 提示词）
 */
export class PromptReceiverNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'prompt_receiver',
    label: '提示词承接',
    category: 'Processing',
    inputs: [
      { id: 'prompt_input', name: '提示词', type: DataType.PROMPT, description: '上游提示词分配/模板节点的单条提示词' },
      { id: 'text_input', name: '文本', type: DataType.TEXT, optional: true, description: '兼容 TEXT 型上游（如无提示词节点时的兜底）' },
    ],
    outputs: [
      { id: 'prompt', name: '提示词', type: DataType.PROMPT, description: '最终下发提示词（编辑后或透传）' },
      { id: 'prompt_text', name: '提示词文本', type: DataType.TEXT, description: '最终下发文本（给 TEXT 型下游）' },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'edit_prompt', label: '编辑提示词', type: 'textarea', default: '', description: '生成效果不好时手动改这里；留空则原样使用上游承接的原文' },
      { key: 'prepend_platform', label: '加平台前缀', type: 'boolean', default: false, description: '勾选后每条提示词前自动拼平台前缀' },
      { key: 'platform_prefix', label: '平台前缀', type: 'string', default: '', description: '如"京东"，最终提示词 = 前缀 + 空格 + 提示词' },
    ],
    icon: '',
    description: '承接上游单条提示词（可视化），可手动编辑后下发：1节点=1条=1张图',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'prompt_receiver', PromptReceiverNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // 1. 承接：PROMPT 口优先，TEXT 口兜底
    const promptIn = ctx.inputs.get('prompt_input');
    const textIn = ctx.inputs.get('text_input');
    const inherited: string = String(promptIn?.value ?? textIn?.value ?? '').trim();

    // 平台/N 透传（供下游 batch_image 跟随平台）：上游提示词的 metadata（PromptAllocNode 输出的 metadata 含 platform/N）
    const upMeta: any = promptIn?.metadata ?? {};
    const upPlatform: string = String(upMeta.platform ?? upMeta.platformKey ?? '');
    const upN: number = Number(upMeta.N ?? 0);
    // 多 SKU 模式透传（阶段 4）：skuAlloc/whiteBgSlot/skuCount 若上游有则原样带到 prompt 口 metadata，
    // 让 batch_image 能标注每张图的 skuName、结果墙按 SKU 分区（原实现只透传 platform/N，skuAlloc 在这丢失）

    const p = ctx.params as Record<string, unknown>;
    const editPrompt = String(p.edit_prompt ?? '').trim();
    const prependPlatform = p.prepend_platform === true;
    const platformPrefix = String(p.platform_prefix ?? '').trim();

    // 2. 编辑：edit_prompt 非空则用编辑版，否则透传承接原文
    const base: string = editPrompt.length > 0 ? editPrompt : inherited;

    // 3. 平台前缀（可选）
    const finalPrompt: string = prependPlatform && platformPrefix
      ? `${platformPrefix} ${base}`.trim()
      : base;

    if (!finalPrompt) {
      throw new Error('PromptReceiverNode: 无提示词可承接（上游未连线且 edit_prompt 为空）');
    }

    // 4. 可视化回传（selfResult 供 UI 展示承接原文 + 编辑状态）
    const nr = new Map<string, NodeResult>();
    nr.set('prompt', {
      portId: 'prompt',
      type: DataType.PROMPT,
      value: finalPrompt,
      metadata: {
        inherited,
        edited: editPrompt.length > 0,
        final: finalPrompt,
        // 透传平台/N：下游 batch_image 据此跟平台规格（N 上限/尺寸/语言）
        platform: upPlatform || String(p.platform_prefix ?? ''),
        N: upN > 0 ? upN : undefined,
        // 多 SKU 模式：透传 skuAlloc / whiteBgSlot / skuCount（单 SKU 时 undefined，不影响原有行为）
        skuAlloc: upMeta.skuAlloc ?? undefined,
        whiteBgSlot: upMeta.whiteBgSlot ?? undefined,
        skuCount: upMeta.skuCount ?? undefined,
      },
    });
    nr.set('prompt_text', {
      portId: 'prompt_text',
      type: DataType.TEXT,
      value: finalPrompt,
    });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });

    console.log(`[PromptReceiverNode] 承接 ${inherited.length} 字${editPrompt ? ' → 已编辑 ' + editPrompt.length + ' 字' : ' → 原样透传'}${prependPlatform ? ' + 前缀"' + platformPrefix + '"' : ''}，最终 ${finalPrompt.length} 字`);
    return nr;
  }
}
