// 电商一体化工作流全链路测试（localmock provider 跑通数据流，agnes 留桌面真跑）
// 在 core 侧直接用 WorkflowEngine + LocalMockProvider 执行 9 节点链路
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

import {
  NodeRegistry,
  WorkflowEngine,
  ProviderRegistry,
  DataType,
  SellPointTierNode,
  PromptAllocNode,
  PromptReceiverNode,
  PromptExpandNode,
  BatchImageNode,
  ImageBgRemoveNode,
  MaterialInputNode,
} from './dist/index.js';
import { LocalMockProvider } from './dist/providers/adapters/LocalMockProvider.js';

function ensureLocalMock() {
  const reg = ProviderRegistry.getInstance();
  if (!reg.has('localmock')) reg.register(new LocalMockProvider());
}

describe('电商一体化全链路（localmock）', () => {
  test('9 节点 8 连线跑通，卖点/提示词真实落到各节点', async (t) => {
    ensureLocalMock();
    const registry = NodeRegistry.getInstance();
    // 确保电商节点已注册（registerConstructor 幂等）
    for (const [id, Ctor] of [
      ['material_input', MaterialInputNode],
      ['image_bg_remove', ImageBgRemoveNode],
      ['sellpoint_tier', SellPointTierNode],
      ['prompt_expand', PromptExpandNode],
      ['prompt_alloc', PromptAllocNode],
      ['prompt_receiver', PromptReceiverNode],
      ['batch_image', BatchImageNode],
    ]) {
      if (!registry.hasDefinition(id)) registry.registerConstructor(id, Ctor);
    }

    // 素材图由环境变量传入，仓库里不写本机路径、也不放产品原图
    const imgPath = process.env.PINXIANG_SAMPLE_IMAGE ?? '';
    if (!imgPath || !fs.existsSync(imgPath)) {
      t.skip('未提供素材图，跳过该链路（用法：PINXIANG_SAMPLE_IMAGE=<产品图路径> node ecommerce_chain_test.mjs）');
      return;
    }

    const workflow = {
      id: 'wf-ecom-test',
      name: '电商一体化测试',
      nodes: [
        { nodeId: 'n1', nodeType: 'material_input', params: { materialUrl: imgPath, materialName: '分格儿童餐盘', materialType: 'image' } },
        { nodeId: 'n2', nodeType: 'image_bg_remove', params: { providerId: 'localmock', modelId: 'mock-image-1', size: '1024x1024' } },
        { nodeId: 'n3', nodeType: 'sellpoint_tier', params: { platform: 'Ozon', providerId: 'localmock', modelId: 'mock-vlm', manualSellpoints: '分格设计 酱料不串味, 可微波可洗碗机, 哑光PP材质, 多色可选, 易清洗, 便携折叠' } },
        { nodeId: 'n4', nodeType: 'prompt_expand', params: { providerId: 'localmock', modelId: 'mock-vlm', product_identity: '多彩分格儿童餐盘，方形带圆角，带独立酱料小杯', style_hint: '电商白底主图，柔和棚拍光' } },
        { nodeId: 'n5', nodeType: 'prompt_alloc', params: {} },
        { nodeId: 'n6', nodeType: 'prompt_receiver', params: {} },
        { nodeId: 'n7', nodeType: 'batch_image', params: { providerId: 'localmock', modelId: 'mock-image-1', platform: 'Ozon' } },
      ],
      connections: [
        { id: 'c01', fromNodeId: 'n1', fromPortId: 'material', toNodeId: 'n2', toPortId: 'image' },
        { id: 'c02', fromNodeId: 'n1', fromPortId: 'params', toNodeId: 'n3', toPortId: 'image' },
        { id: 'c03', fromNodeId: 'n2', fromPortId: 'result', toNodeId: 'n4', toPortId: 'image' },
        { id: 'c04', fromNodeId: 'n2', fromPortId: 'result', toNodeId: 'n7', toPortId: 'image' },
        { id: 'c05', fromNodeId: 'n3', fromPortId: 'tiered', toNodeId: 'n4', toPortId: 'tiered' },
        { id: 'c06', fromNodeId: 'n3', fromPortId: 'tiered', toNodeId: 'n5', toPortId: 'tiered' },
        { id: 'c09', fromNodeId: 'n4', fromPortId: 'prompts', toNodeId: 'n5', toPortId: 'prompts' },
        { id: 'c07', fromNodeId: 'n5', fromPortId: 'prompts', toNodeId: 'n6', toPortId: 'prompt_input' },
        { id: 'c08', fromNodeId: 'n6', fromPortId: 'prompt', toNodeId: 'n7', toPortId: 'prompts' },
      ],
    };

    const engine = new WorkflowEngine(registry);
    const result = await engine.execute(workflow);
    console.log('\n=== 执行状态 ===', result.success ? 'success' : 'failed', 'errors:', result.errors);
    assert.ok(result.success, `链路无错: ${JSON.stringify(result.errors)}`);

    // nodeResults 是 Map<nodeId, Map<portId, NodeResult>>
    const outs = new Map(result.nodeResults);
    const out = (nid, port) => {
      const m = outs.get(nid);
      if (!m) return undefined;
      const r = m.get(port);
      return r ? r.value : undefined;
    };

    // 1. 素材输入 → 抠图
    const cut = out('n2', 'result');
    console.log('\n[n2 抠图]', JSON.stringify(cut).slice(0, 400));
    assert.ok(cut, 'n2 有结果');
    const cutUrl = String(cut.url ?? '');
    assert.ok(cutUrl.length > 0, '抠图有 URL');
    assert.equal(String(cut.providerId), 'localmock', '抠图走 localmock（不静默 agnes）');

    // 2. 卖点分层（手动卖点兜底，localmock VLM）
    const tiered = out('n3', 'tiered');
    console.log('\n[n3 卖点分层]', JSON.stringify(tiered).slice(0, 600));
    assert.ok(tiered, 'n3 有结果');
    assert.ok(tiered.core?.length > 0, '有核心卖点');
    assert.ok(tiered.N >= 1, 'N 已算出');
    // N = min(Ozon nMax=15, 6 条卖点) = 6
    assert.equal(tiered.N, 6, 'N 应为 min(平台N, 卖点数)=6（不造假卖点）');
    assert.equal(tiered.core.length + tiered.support.length, 6, '核心+支撑=卖点数 6');

    // 3. 提示词生成（localmock 扩写）
    const promptsStr = String(out('n4', 'prompts') ?? '');
    console.log('\n[n4 提示词生成]', promptsStr.slice(0, 800));
    assert.ok(promptsStr.length > 0, '扩写出 N 条提示词');
    const promptCount = promptsStr.split('\n').filter(Boolean).length;
    assert.ok(promptCount >= 1, `提示词条数 ${promptCount}`);

    // 4. 提示词分配（tiered 定槽位结构 + 扩写 prompts 覆盖槽位文案）
    const allocSlots = out('n5', 'slots');
    console.log('\n[n5 提示词分配]', JSON.stringify(allocSlots).slice(0, 800));
    assert.ok(allocSlots, 'n5 有结果');
    const slots = allocSlots?.slots ?? allocSlots;
    assert.ok(Array.isArray(slots) && slots.length >= 1, '槽位数 >= 1');
    // 扩写已覆盖：final ≠ default（localmock 下 final=扩写文案，default=平台默认）
    const covered = slots.filter(s => s.overridden).length;
    assert.equal(covered, slots.length, '所有槽位已被扩写覆盖');
    assert.ok(slots[0].final.includes('身份') || slots[0].final.includes('卖点'), '槽位 final 是扩写文案');

    // 5. 提示词承接
    const recvPrompt = out('n6', 'prompt');
    console.log('\n[n6 提示词承接]', JSON.stringify(recvPrompt).slice(0, 400));
    assert.ok(recvPrompt, 'n6 有结果');

    // 6. 批量生成
    const batch = out('n7', 'result');
    console.log('\n[n7 批量主图]', JSON.stringify(batch).slice(0, 800));
    assert.ok(batch, 'n7 有结果');
    assert.ok(Array.isArray(batch.images) && batch.images.length >= 1, '出图 >= 1 张');
    assert.equal(String(batch.providerId), 'localmock', '出图走 localmock');
    assert.ok(batch.images.length >= 1, `出图 ${batch.images.length} 张`);
    assert.ok(batch.images[0].name.length > 0, '第 1 张有命名');

    console.log(`\n✅ 全链路跑通：抠图(${cutUrl.slice(0, 50)}...) → 分层(N=${tiered.N}, 核心${tiered.core.length}) → 扩写(${promptCount}条) → 分配(${slots.length}槽) → 承接(${String(recvPrompt).length}字) → 出图(${batch.images.length}张, provider=localmock)`);
  });
});
