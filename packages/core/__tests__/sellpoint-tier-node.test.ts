import { describe, it, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { SellPointTierNode, PLATFORM_SHEET, PLATFORM_KEYS } from '../src/index.ts';
import type { NodeExecutionContext } from '../src/nodes/BaseNode.ts';

/** 构建最小执行上下文 */
function makeCtx(params: Record<string, unknown>, inputs: Record<string, unknown> = {}): NodeExecutionContext {
  const inputMap = new Map<string, { value: unknown }>();
  for (const [k, v] of Object.entries(inputs)) {
    inputMap.set(k, { value: v });
  }
  return {
    params,
    inputs: inputMap as any,
    executionState: {
      nodeId: 'sellpoint_tier-test',
      status: 'running',
      startedAt: Date.now(),
      results: new Map(),
    },
    workflowContext: null as any,
    engine: null as any,
  };
}

describe('SellPointTierNode', () => {
  let node: SellPointTierNode;

  beforeEach(() => {
    node = new SellPointTierNode('sellpoint-test-1');
  });

  // ─── DEFINITION ───────────────────────────────────────────────
  it('DEFINITION 有正确 nodeId/label/inputs/outputs/params', () => {
    const def = SellPointTierNode.DEFINITION;
    assert.strictEqual(def.nodeId, 'sellpoint_tier');
    assert.strictEqual(def.label, '卖点分层');
    assert.ok(def.inputs.some(i => i.id === 'platform'));
    assert.ok(def.inputs.some(i => i.id === 'image'));
    assert.ok(def.outputs.some(o => o.id === 'tiered'));
    assert.ok(def.outputs.some(o => o.id === 'tiered'));
    assert.ok(def.outputs.some(o => o.id === 'status'));
    assert.ok(!def.outputs.some(o => o.id === 'prompts'), 'prompts 已拆到 prompt_alloc，本节点不再输出');
    assert.ok(def.params.some(p => p.key === 'platform'));
    assert.ok(def.params.some(p => p.key === 'providerId'));
    assert.ok(def.params.some(p => p.key === 'modelId'));
    assert.ok(def.params.some(p => p.key === 'manualSellpoints'));
  });

  // ─── 规格表 ────────────────────────────────────────────────────
  it('跨境 10 家平台全部在 PLATFORM_SHEET（三期 T3：国内 9 家全删）', () => {
    assert.ok(PLATFORM_KEYS.length === 10, `平台数=${PLATFORM_KEYS.length}，应为 10`);
    for (const k of PLATFORM_KEYS) {
      assert.ok(PLATFORM_SHEET[k], `${k} 在 SHEET 中`);
      assert.ok(typeof PLATFORM_SHEET[k].nMin === 'number');
      assert.ok(PLATFORM_SHEET[k].nMax != null, `${k} nMax 应为 number（非 null）`);
    }
  });

  it('跨境平台 nMax 抽查：Ozon 15，Temu 10，eBay 24，速卖通 6', () => {
    assert.strictEqual(PLATFORM_SHEET['Ozon'].nMax, 15);
    assert.strictEqual(PLATFORM_SHEET['Temu'].nMax, 10);
    assert.strictEqual(PLATFORM_SHEET['eBay'].nMax, 24);
    assert.strictEqual(PLATFORM_SHEET['速卖通'].nMax, 6);
  });

  // ─── 未选平台报错 ──────────────────────────────────────────────
  it('未选平台直接报错', async () => {
    const ctx = makeCtx({ platform: '', providerId: '', modelId: '', manualSellpoints: '' });
    await assert.rejects(node.execute(ctx), /未选平台/);
  });

  it('空字符串 platform 报错', async () => {
    const ctx = makeCtx({ platform: '', providerId: '', modelId: '', manualSellpoints: '' });
    await assert.rejects(node.execute(ctx), /未选平台/);
  });

  // ─── 已删国内平台报错（三期 T3 C2） ───────────────────────────
  it('选了已删的国内平台（淘宝）直接报错', async () => {
    const ctx = makeCtx({ platform: '淘宝', providerId: '', modelId: '', manualSellpoints: '防水,轻便' });
    await assert.rejects(node.execute(ctx), /已停用|C2|淘宝/);
  });

  // ─── manualSellpoints 兜底 ────────────────────────────────────
  it('提供手动卖点即可成功（无 VLM）', async () => {
    const ctx = makeCtx({
      platform: 'Temu',
      providerId: '',
      modelId: '',
      manualSellpoints: '防水透气,轻便折叠,多档调光,Type-C快充,LED护眼,智能触控',
    });
    const result = await node.execute(ctx);

    assert.strictEqual(result.get('status')?.value, 'success');
    const tiered = result.get('tiered')?.value as any;
    assert.ok(tiered.core.length > 0, 'core 非空');
    assert.ok(tiered.ranked.length === 6, 'ranked 含 6 个');
    assert.strictEqual(tiered.N, 10); // Temu nMax=10
    assert.ok(!result.has('prompts'), 'prompts 输出已拆到 prompt_alloc 节点');
  });

  // ─── 识别张数全自动（傻瓜化：N=平台 nMax，无覆盖参数） ─────────
  it('N 自动=平台 nMax（Temu 10）', async () => {
    const ctx = makeCtx({
      platform: 'Temu',
      providerId: '',
      modelId: '',
      manualSellpoints: '防水,轻便,多档,调光,快充,护眼,触控,静音,折叠,轻便收纳',
    });
    const result = await node.execute(ctx);
    const tiered = result.get('tiered')?.value as any;
    assert.strictEqual(tiered.N, 10);
    assert.strictEqual(tiered.gap, 0); // 10 卖点正好 10 张
  });

  it('卖点不足 N（速卖通 nMax=6，给 3 卖点）→ gap=3', async () => {
    const ctx = makeCtx({
      platform: '速卖通',
      providerId: '',
      modelId: '',
      manualSellpoints: '防水,轻便,多档',
    });
    const result = await node.execute(ctx);
    const tiered = result.get('tiered')?.value as any;
    assert.strictEqual(tiered.N, 6);
    assert.strictEqual(tiered.gap, 3); // 6-3=3 缺口
  });

  // ─── sellpoints_raw 输入 ──────────────────────────────────────
  it('sellpoints_raw 作为卖点输入（优先级高于 manualSellpoints）', async () => {
    const ctx = makeCtx(
      { platform: 'Ozon', providerId: '', modelId: '', manualSellpoints: '手动1,手动2' },
      { sellpoints_raw: 'raw1,raw2,raw3,raw4,raw5,raw6' },
    );
    const result = await node.execute(ctx);
    const tiered = result.get('tiered')?.value as any;
    assert.ok(tiered.ranked.includes('raw1'), '使用 raw 卖点而非手动');
    assert.ok(!tiered.ranked.includes('手动1'), '不用手动兜底');
  });

  // ─── 分层比例 ─────────────────────────────────────────────────
  it('N<=3 全核心（速卖通 nMax=6 但卖点 2 个 → N=6 分层 3/3/0）', async () => {
    const ctx = makeCtx({
      platform: '速卖通',
      providerId: '', modelId: '',
      manualSellpoints: 'A,B',
    });
    const tiered = (await node.execute(ctx)).get('tiered')?.value as any;
    assert.strictEqual(tiered.N, 6);
    assert.strictEqual(tiered.tiers.core, 3);
    assert.strictEqual(tiered.tiers.support, 3);
  });

  it('N=9（亚马逊 nMax）→ core=4 support=5，不留长尾', async () => {
    const ctx = makeCtx({
      platform: '亚马逊',
      providerId: '', modelId: '',
      manualSellpoints: 'A,B,C,D,E,F,G,H,I,J',
    });
    const tiered = (await node.execute(ctx)).get('tiered')?.value as any;
    assert.strictEqual(tiered.N, 9);
    assert.strictEqual(tiered.tiers.core, 4);
    assert.strictEqual(tiered.core.length, 4);
    assert.strictEqual(tiered.support.length, 5);
    // 卖点全部分层完毕，没有剩余长尾
    assert.strictEqual(tiered.longtail.length, 0);
  });

  it('N=10（Temu nMax）→ core=4 support=6', async () => {
    const ctx = makeCtx({
      platform: 'Temu',
      providerId: '', modelId: '',
      manualSellpoints: 'A,B,C,D,E,F,G,H,I,J,K,L',
    });
    const tiered = (await node.execute(ctx)).get('tiered')?.value as any;
    assert.strictEqual(tiered.N, 10);
    assert.strictEqual(tiered.tiers.core, 4);
    assert.strictEqual(tiered.tiers.support, 6);
  });

  // ─── 槽位提示词（已拆到 PromptAllocNode，见 prompt-alloc-node.test.ts） ──
});
