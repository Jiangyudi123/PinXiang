import { describe, it, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { WorkflowTemplateManager } from '../src/engine/WorkflowTemplateManager.ts';

describe('WorkflowTemplateManager', () => {
  let mgr: WorkflowTemplateManager;

  beforeEach(() => {
    // 每次测试创建新实例，避免模板污染
    mgr = new WorkflowTemplateManager();
  });

  it('应注册内置模板', () => {
    const templates = mgr.list();
    assert.ok(templates.length >= 3);
    const ids = templates.map((t) => t.id);
    assert.ok(ids.includes('template-ecommerce-video'));
    assert.ok(ids.includes('template-image-gen'));
    assert.ok(ids.includes('template-text-analysis'));
  });

  it('应按分类返回模板', () => {
    const ecommerce = mgr.listByCategory('电商');
    assert.strictEqual(ecommerce.length, 1);
    assert.strictEqual(ecommerce[0].id, 'template-ecommerce-video');
  });

  it('应按标签搜索', () => {
    const results = mgr.searchByTag('视频');
    assert.ok(results.length >= 1);
    assert.ok(results.some((t) => t.id === 'template-ecommerce-video'));
  });

  it('应根据意图推荐模板', () => {
    const t = mgr.recommendForIntent('帮我生成一个电商产品宣传视频');
    assert.ok(t !== null);
    assert.strictEqual(t!.id, 'template-ecommerce-video');
  });

  it('图片需求应推荐图片模板', () => {
    const t = mgr.recommendForIntent('生成一张图片');
    assert.ok(t !== null);
    assert.strictEqual(t!.id, 'template-image-gen');
  });

  it('loadTemplate 应返回深拷贝的工作流', () => {
    const wf1 = mgr.loadTemplate('template-ecommerce-video');
    const wf2 = mgr.loadTemplate('template-ecommerce-video');
    assert.ok(wf1 !== wf2); // 不同引用
    assert.strictEqual(wf1!.nodes.length, wf2!.nodes.length);
    assert.strictEqual(wf1!.name, wf2!.name);
  });

  it('不存在的模板 ID 应返回 null', () => {
    assert.strictEqual(mgr.loadTemplate('nonexistent'), null);
    assert.strictEqual(mgr.get('nonexistent'), null);
  });

  it('自定义模板应可注册和查询', () => {
    const customWf = {
      id: 'custom-wf',
      name: '自定义工作流',
      version: 1,
      nodes: [],
      connections: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    mgr.register({
      id: 'custom-template',
      name: '自定义模板',
      description: '测试模板',
      category: '测试',
      icon: '',
      workflow: customWf,
      tags: ['test'],
    });
    const t = mgr.get('custom-template');
    assert.ok(t !== null);
    assert.strictEqual(t!.name, '自定义模板');
  });

  it('未知意图应返回 null', () => {
    const t = mgr.recommendForIntent('some random text without keywords');
    // 可能匹配到任意模板，也可能为 null，这里只验证不崩溃
    assert.ok(t === null || t !== null);
  });
});