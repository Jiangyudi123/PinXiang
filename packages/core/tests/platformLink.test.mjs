// 平台联动专项单测：prompt_receiver_group 槽位数 / batch_image 尺寸·出图数 默认跟上游平台
// 直接 import core dist 的编译产物（dist 是 .js ESM）
import assert from 'node:assert';
import { PromptReceiverGroupNode } from '../dist/nodes/builtins/PromptReceiverGroupNode.js';
import { BatchImageNode } from '../dist/nodes/builtins/BatchImageNode.js';
import { PLATFORM_SHEET } from '../dist/nodes/builtins/platformSheet.js';
import { ProviderRegistry } from '../dist/providers/ProviderRegistry.js';
import { DataType } from '../dist/types/data-types.js';

// 产品的假模型已移除；此处仅在测试内注册一个桩 provider（不出网，返回固定 URL）
class StubProvider {
  providerId = 'stub';
  name = 'Stub（仅测试）';
  async execute(inputs = {}) {
    const modelConfig = inputs.modelConfig || {};
    const modelId = modelConfig.modelId ?? 'stub';
    const url = 'http://127.0.0.1:1/stub.jpg';
    return {
      success: true,
      result: {
        output: {
          type: DataType.IMAGE,
          value: { url, prompt: String(inputs.prompt ?? ''), modelId, mock: true },
          metadata: { modelId, durationMs: 0, modelEchoed: modelId, echoSource: 'mock', mock: true },
        },
      },
    };
  }
}

// 注册测试桩 provider（BatchImageNode 走真实 provider.execute，不注册则报"不可用"）
{
  const reg = ProviderRegistry.getInstance();
  if (!reg.get('stub')) reg.register(new StubProvider());
}

function makeCtx(inputs, params) {
  const inputMap = new Map(Object.entries(inputs).map(([k, v]) => [k, { value: v }]));
  return {
    params,
    inputs: inputMap,
    context: {},
  };
}

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('✓ ' + name); };

// ── 1. PromptReceiverGroupNode：slot_count 手填 → 用手填值 ──
check('prompt_receiver_group 手填 slot_count=8 优先', () => {
  const n = new PromptReceiverGroupNode('g1');
  const ctx = makeCtx(
    { prompts: 'a\nb\nc\nd', platform: 'Ozon' },
    { slot_count: 8, edits: '' },
  );
  n.execute(ctx).then((out) => {
    const v = out.get('prompts').value;
    assert.strictEqual(String(v).split('\n').length, 4, '上游 4 条 < slot_count 8 → 出 4 条');
    console.log('✓ (async) slot_count 手填优先');
  });
});

// ── 2. PromptReceiverGroupNode：slot_count 留空 → 跟上游 sellpoint_tier 的执行结果 N ──
check('prompt_receiver_group slot_count 留空 → 跟上游 tiered N（Ozon nMax=15）', () => {
  const ozon = PLATFORM_SHEET['Ozon'];
  assert.strictEqual(ozon.nMax, 15);
  // 模拟：上游 tiered.N=15，本节点 slot_count 未填（undefined）
  const n = new PromptReceiverGroupNode('g2');
  const prompts = Array.from({ length: 15 }, (_, i) => `p${i + 1}`).join('\n');
  n.execute(makeCtx({ prompts, platform: 'Ozon' }, { slot_count: undefined, edits: '' })).then((out) => {
    const meta = out.get('prompts').metadata;
    assert.strictEqual(meta.count, 15, 'slot_count 留空 → 出上游全部 15 条（= 平台 nMax）');
    assert.strictEqual(meta.slotCount, 15, 'metadata.slotCount 默认 15');
    console.log('✓ (async) slot_count 留空自动跟平台 N=15');
  });
});

// ── 3. BatchImageNode：size 留空 → 跟平台规格表 Ozon 900x1200 ──
check('batch_image size 留空 → 跟平台 Ozon 900x1200', () => {
  const spec = PLATFORM_SHEET['Ozon'];
  assert.strictEqual(spec.size, '900x1200');
  assert.strictEqual(spec.nMax, 15);
  // execute() 会真实调 provider（stub 可跑通）。用 stub 验证 size/n 跟随
  const n = new BatchImageNode('b1');
  n.execute(makeCtx(
    { prompts: Array.from({ length: 15 }, (_, i) => `p${i + 1}`).join('\n') },
    { providerId: 'stub', modelId: 'stub-image', size: '', platformKey: 'Ozon', consistencyCheck: false, langCheck: false },
  )).then((out) => {
    const v = out.get('result').value;
    assert.strictEqual(v.size, '900x1200', 'size 未填 → 用平台 Ozon 900x1200');
    assert.strictEqual(v.total, 15, 'n 未填 → 按平台 nMax=15 出图');
    assert.strictEqual(v.sizeSource, 'platform', 'sizeSource 标记 platform');
    console.log('✓ (async) batch_image size/n 跟 Ozon 平台（900x1200 / 15 张）');
  });
});

// ── 4. BatchImageNode：size 手填 → 优先手填，不用平台值 ──
check('batch_image size 手填 1024x1024 优先于平台 900x1200', () => {
  const n = new BatchImageNode('b2');
  n.execute(makeCtx(
    { prompts: 'a\nb' },
    { providerId: 'stub', modelId: 'stub-image', size: '1024x1024', platformKey: 'Ozon', consistencyCheck: false, langCheck: false },
  )).then((out) => {
    const v = out.get('result').value;
    assert.strictEqual(v.size, '1024x1024', '手填 size 优先');
    assert.strictEqual(v.sizeSource, 'manual');
    console.log('✓ (async) batch_image 手填 size 优先');
  });
});

// ── 5. 各平台规格表完整性（10 家全有 nMax/size）──
check('platformSheet 10 家跨境全有 nMax + size（Ozon/Temu 特例除外）', () => {
  for (const [k, s] of Object.entries(PLATFORM_SHEET)) {
    assert.ok(typeof s.nMax === 'number', `${k} nMax 缺失`);
    assert.ok(s.size, `${k} size 缺失`);
    assert.strictEqual(s.region, 'cross', `${k} region 应为 cross`);
  }
  assert.strictEqual(Object.keys(PLATFORM_SHEET).length, 10, '平台数应为 10');
  console.log('✓ 平台规格表 10 家完整');
});

console.log(`\n—— 同步断言全通过（异步断言随 promise 输出）——`);
await new Promise((r) => setTimeout(r, 2500));
console.log('ALL DONE');
