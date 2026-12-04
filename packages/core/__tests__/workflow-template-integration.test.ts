import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { WorkflowBuilder } from '../src/engine/WorkflowBuilder.ts';
import { WorkflowTemplateManager } from '../src/engine/WorkflowTemplateManager.ts';

describe('WorkflowTemplateManager integration with WorkflowBuilder', () => {
  it('电商模板应包含所有必要节点', () => {
    const mgr = new WorkflowTemplateManager();
    const wf = mgr.loadTemplate('template-ecommerce-video');
    assert.ok(wf !== null);
    assert.ok(wf!.nodes.length >= 6);
    const types = wf!.nodes.map((n) => n.nodeType);
    assert.ok(types.includes('start'));
    assert.ok(types.includes('material_input'));
    assert.ok(types.includes('llm'));
    // 多 Provider 改造后，节点已从固定的 agnes_* 改为通用节点
    assert.ok(types.includes('image_gen'));
    assert.ok(types.includes('video_gen'));
    assert.ok(types.includes('human_input'));
    assert.ok(types.includes('output'));
    assert.ok(wf!.connections.length >= 6);
  });

  it('模板节点应有正确坐标布局', () => {
    const mgr = new WorkflowTemplateManager();
    const wf = mgr.loadTemplate('template-image-gen');
    assert.ok(wf !== null);
    // X 坐标应递增（从左到右排列）
    const xs = wf!.nodes.map((n) => n.x);
    for (let i = 1; i < xs.length; i++) {
      assert.ok(xs[i] >= xs[i - 1], `节点 ${i} X 坐标应 >= 节点 ${i-1}`);
    }
  });

  it('WorkflowBuilder.fromIntent 应生成视频流程', () => {
    const wf = WorkflowBuilder.fromIntent('生成产品宣传视频');
    assert.ok(wf.nodes.length >= 5);
    const types = wf.nodes.map((n) => n.nodeType);
    assert.ok(types.includes('video_gen'));
    assert.ok(types.includes('start'));
    assert.ok(types.includes('output'));
  });
});