import { describe, it, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { PromptAllocNode, SellPointTierNode, PLATFORM_SHEET } from '../src/index.ts';
import type { NodeExecutionContext } from '../src/nodes/BaseNode.ts';

function makeCtx(params: Record<string, unknown>, inputs: Record<string, unknown> = {}): NodeExecutionContext {
  const inputMap = new Map<string, { value: unknown }>();
  for (const [k, v] of Object.entries(inputs)) {
    inputMap.set(k, { value: v });
  }
  return {
    params,
    inputs: inputMap as any,
    executionState: {
      nodeId: 'prompt-alloc-test',
      status: 'running',
      startedAt: Date.now(),
      results: new Map(),
    },
    workflowContext: null as any,
    engine: null as any,
  };
}

/** 跑一遍 SellPointTierNode 拿到 tiered 输出 */
async function runSellpoint(platform: string, manual: string) {
  const node = new SellPointTierNode('sp-test');
  const result = await node.execute(makeCtx({
    platform,
    providerId: '', modelId: '', manualSellpoints: manual,
  }));
  return result.get('tiered')?.value as any;
}

describe('PromptAllocNode', () => {
  let node: PromptAllocNode;

  beforeEach(() => {
    node = new PromptAllocNode('pa-test-1');
  });

  // ─── DEFINITION ───────────────────────────────────────────────
  it('DEFINITION 有正确 nodeId/label/inputs/outputs', () => {
    const def = PromptAllocNode.DEFINITION;
    assert.strictEqual(def.nodeId, 'prompt_alloc');
    assert.strictEqual(def.label, '提示词分配');
    assert.ok(def.inputs.some(i => i.id === 'tiered'));
    assert.ok(def.outputs.some(o => o.id === 'slots'));
    assert.ok(def.outputs.some(o => o.id === 'prompts'));
    assert.ok(def.outputs.some(o => o.id === 'status'));
    assert.ok(def.params.some(p => p.key === 'overrides'));
  });

  // ─── 缺 tiered 输入报错 ──────────────────────────────────────
  it('缺 tiered 输入直接报错', async () => {
    await assert.rejects(node.execute(makeCtx({ overrides: '' })), /缺少分层卖点输入/);
  });

  // ─── 基本分配：按 tiered.N 出条 ──────────────────────────────
  it('显式 N=5 → 5 条单条提示词，首条白底正面主图', async () => {
    const tiered = await runSellpoint('亚马逊', '防水透气,轻便折叠,多档调光,Type-C快充,LED护眼,智能触控');
    tiered.N = 5; // 上游指定出图数，覆盖平台默认规格
    const result = await node.execute(makeCtx({ overrides: '' }, { tiered }));

    assert.strictEqual(result.get('status')?.value, 'success');
    const slots = (result.get('slots')?.value as any).slots;
    assert.strictEqual(slots.length, 5, `slots 应=5，实际 ${slots.length}`);
    assert.ok(slots[0].default.includes('纯白'), '第 0 槽位白底主图');
    assert.ok(slots[0].default.includes('正面'), '第 0 槽位正面');
    const prompts = String(result.get('prompts')?.value).split('\n').filter(Boolean);
    assert.strictEqual(prompts.length, 5, 'prompts 条数=N');
    // 每条提示词都是完整可执行的画面描述
    for (const p of prompts) assert.ok(p.includes('产品与参考图 100% 一致'), '每条提示词含一致性约束');
  });

  // ─── 走平台默认规格 ─────────────────────────────────────────
  it('亚马逊未指定 N 时按平台规格出满 9 条，且互不重复', async () => {
    const tiered = await runSellpoint('亚马逊', '防水,轻便,多档,快充,护眼,智能');
    const result = await node.execute(makeCtx({ overrides: '' }, { tiered }));
    const slots = (result.get('slots')?.value as any).slots;
    assert.strictEqual(slots.length, 9, '亚马逊 nMax=9');
    assert.strictEqual(new Set(slots.map(s => s.default)).size, 9, '9 条槽位默认提示词互不相同');
  });

  // ─── 槽位覆盖：用户只改第 2 张图 ─────────────────────────────
  it('overrides 第 2 条覆盖后，其余槽位不变', async () => {
    const tiered = await runSellpoint('亚马逊', '防水,轻便,多档,快充,护眼,智能');
    tiered.N = 5;
    const base = await node.execute(makeCtx({ overrides: '' }, { tiered }));
    const baseSlots = (base.get('slots')?.value as any).slots;

    // 覆盖第 3 槽位（idx=2）
    const arr = baseSlots.map((s: any, i: number) => i === 2 ? '场景图：海边旅行特写' : '');
    const result = await node.execute(makeCtx({ overrides: JSON.stringify(arr) }, { tiered }));
    const slots = (result.get('slots')?.value as any).slots;
    assert.ok(slots[2].overridden, '第 3 槽位标记 overridden');
    assert.strictEqual(slots[2].final, '场景图：海边旅行特写');
    assert.strictEqual(slots[0].final, baseSlots[0].default, '未覆盖槽位保持默认');
    assert.strictEqual(slots[4].final, baseSlots[4].default, '未覆盖槽位保持默认');
    assert.strictEqual((result.get('slots')?.value as any).overriddenCount, 1);
  });

  // ─── overrides 非 JSON 兼容（换行分隔） ─────────────────────
  it('overrides 非 JSON 时按换行分隔兜底', async () => {
    const tiered = await runSellpoint('亚马逊', 'A,B,C');
    tiered.N = 4;
    const result = await node.execute(
      makeCtx({ overrides: '主图：纯白底\n场景图：桌面办公' }, { tiered }),
    );
    const slots = (result.get('slots')?.value as any).slots;
    assert.strictEqual(slots[0].final, '主图：纯白底');
    assert.strictEqual(slots[1].final, '场景图：桌面办公');
  });

  // ─── platform 兜底输入 ───────────────────────────────────────
  it('tiered 缺 platformKey 时用 platform 输入兜底', async () => {
    const tiered = await runSellpoint('亚马逊', '防水,轻便,多档,快充,护眼,智能');
    delete tiered.platformKey; // 模拟旧数据无 platformKey
    const result = await node.execute(makeCtx({ overrides: '' }, { tiered, platform: '亚马逊' }));
    const slots = (result.get('slots')?.value as any).slots;
    // 亚马逊 nMax=9，兜底成功后应按平台规格出满 9 条
    assert.strictEqual(slots.length, 9, `应按亚马逊规格出 9 条，实际 ${slots.length}`);
    for (const s of slots) assert.ok(s.default && s.default.length > 0, '每个槽位都有可用提示词');
  });

  // ─── 完全无平台信息时回退默认值 ──────────────────────────────
  it('tiered 无 N 且无平台时回退到默认 5 张', async () => {
    const result = await node.execute(makeCtx({ overrides: '' }, { tiered: { core: [], support: [] } }));
    const slots = (result.get('slots')?.value as any).slots;
    assert.strictEqual(slots.length, 5, '无平台信息时默认 5 张');
  });
});
