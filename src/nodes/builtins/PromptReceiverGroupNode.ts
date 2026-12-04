import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * PromptReceiverGroupNode — 提示词承接·多槽位（方案 B：1 节点 = N 槽位）
 *
 * 定位：把"15 个提示词承接节点"压成 1 个。节点内部是 N 行槽位列表，
 * 每槽位承接上游 1 条提示词，用户可逐条编辑（改哪条只影响哪条）：
 *   - 输入 prompts：上游 prompt_alloc/图像批量生成前的 N 条提示词（换行分隔）
 *   - 输入 platform：上游 sellpoint_tier 传来的平台（可选，用于平台前缀）
 *   - 参数 edits：JSON map { "0": "改后的提示词" }——只存改过的槽位，没改=透传上游
 *   - 输出 prompts：N 条最终提示词（编辑覆盖后，换行分隔）→ 喂 图像批量生成
 *
 * 核心约束：
 *   - 纯承接 + 编辑覆盖，不生成、不拆分（生成职责在 sellpoint_tier/prompt_expand）
 *   - 未编辑的槽位原样透传上游，不留空
 *   - slot_count 决定槽位上限（默认 15，= 平台主图 N）
 */
export class PromptReceiverGroupNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'prompt_receiver_group',
    label: '提示词承接',
    category: 'Model',
    inputs: [
      { id: 'prompts', name: '提示词列表', type: DataType.PROMPT, optional: true, description: '上游 N 条提示词（换行分隔）' },
      { id: 'platform', name: '上游平台', type: DataType.TEXT, optional: true, description: 'sellpoint_tier 传来的平台 key（用于平台前缀，可选）' },
      { id: 'tiered', name: '分层卖点', type: DataType.RESULT, optional: true, description: 'sellpoint_tier 的 tiered 输出（取 N=平台 nMax；槽位数不填时自动跟随）' },
    ],
    outputs: [
      { id: 'prompts', name: '最终提示词', type: DataType.PROMPT, description: 'N 条最终提示词（编辑覆盖后，换行分隔，喂图像批量生成）' },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'slot_count', label: '槽位数（= 图数，不填=自动跟平台 N；填了以填的为准）', type: 'number', default: '' },
      { key: 'edits', label: '槽位编辑', type: 'string', default: '' },
      { key: 'prepend_platform', label: '加平台前缀', type: 'boolean', default: false },
      { key: 'platform_prefix', label: '平台前缀', type: 'string', default: '' },
    ],
    icon: '',
    description: '提示词承接·多槽位：1 节点内部 N 行承接 N 条提示词，逐条可编辑，替代 N 个承接节点',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'prompt_receiver_group', PromptReceiverGroupNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // 1. 收上游提示词（换行分隔 → N 条）
    const promptsIn = ctx.inputs.get('prompts');
    const raw: string[] = String(promptsIn?.value ?? '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    // 2. 槽位数：手填优先；不填 = 自动跟上游平台 N（上游 sellpoint_tier 按平台规格算好的出图数，平台 N_max）
    //    上游没给 N（独立用本节点）→ 退回上游提示词实际条数；再没有 → 兜底 15
    const rawSlotCount = String(ctx.params.slot_count ?? '').trim();
    const upPlatform: string = String(ctx.inputs.get('platform')?.value ?? '');
    const upTiered: any = ctx.inputs.get('tiered')?.value ?? null;
    const upN: number = Number(upTiered?.N ?? 0);
    let slotCount: number;
    if (rawSlotCount !== '' && Number.isFinite(Number(rawSlotCount))) {
      slotCount = Math.max(1, Number(rawSlotCount));
    } else if (upN > 0) {
      slotCount = upN; // 跟上游平台联动（sellpoint_tier 按 PLATFORM_SHEET[platform].nMax 算的 N）
    } else if (raw.length > 0) {
      slotCount = raw.length; // 独立用：上游几条提示词就出几张
    } else {
      slotCount = 15; // 兜底
    }
    const n = Math.min(raw.length, slotCount);

    // 2. 编辑覆盖：params.edits = JSON map { slotIndex: text }（没改=透传）
    let edits: Record<string, string> = {};
    const editsRaw = String(ctx.params.edits ?? '');
    if (editsRaw) {
      try {
        const parsed = JSON.parse(editsRaw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) edits = parsed as Record<string, string>;
      } catch {
        /* 编辑 JSON 损坏 → 全部透传 */
      }
    }

    // 3. 平台前缀（可选）
    const prependPlatform = String(ctx.params.prepend_platform ?? 'false') === 'true';
    const platformPrefix = String(ctx.params.platform_prefix ?? '') || String(ctx.inputs.get('platform')?.value ?? '');
    const prefix = prependPlatform && platformPrefix ? `${platformPrefix} ` : '';

    // 4. 合成 N 条最终提示词（编辑覆盖 + 前缀）
    const final: string[] = [];
    for (let i = 0; i < n; i++) {
      const edited = edits[String(i)];
      const base = edited !== undefined && edited !== '' ? edited : (raw[i] ?? '');
      final.push(prefix + base);
    }
    // 编辑了但上游缺条目的槽位（slot_count 补齐位）：仅当有编辑值时补
    for (let i = n; i < slotCount; i++) {
      const edited = edits[String(i)];
      if (edited !== undefined && edited !== '') final.push(prefix + edited);
    }

    const editedCount = final.length - final.filter((f, i) => f === (prefix + (raw[i] ?? ''))).length;

    const nr = new Map<string, NodeResult>();
    nr.set('prompts', {
      portId: 'prompts',
      type: DataType.PROMPT,
      value: final.join('\n'),
      metadata: { count: final.length, edited: editedCount, slotCount, raw: raw.length },
    });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });

    console.log(`[PromptReceiverGroupNode] 槽位=${final.length} 编辑=${editedCount} 上游条数=${raw.length}`);
    return nr;
  }
}
