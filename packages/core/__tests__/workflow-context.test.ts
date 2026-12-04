import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { WorkflowContext } from '../src/types/workflow-context.ts';
import { DataType } from '../src/types/data-types.ts';

describe('WorkflowContext', () => {
  it('应初始化为空状态', () => {
    const ctx = new WorkflowContext('wf-1', 'task-1');
    assert.strictEqual(ctx.workflowId, 'wf-1');
    assert.strictEqual(ctx.taskId, 'task-1');
    assert.strictEqual(ctx.materials.length, 0);
    assert.strictEqual(ctx.promptHistory.length, 0);
    assert.strictEqual(ctx.generationResults.length, 0);
    assert.strictEqual(ctx.currentModel, null);
  });

  it('应添加素材', () => {
    const ctx = new WorkflowContext('wf-1', 'task-1');
    const material = ctx.addMaterial({
      type: DataType.IMAGE,
      name: '参考图.jpg',
      url: 'https://example.com/img.jpg',
    });
    assert.strictEqual(ctx.materials.length, 1);
    assert.strictEqual(material.name, '参考图.jpg');
    assert.ok(material.id.length > 0);
    assert.ok(material.uploadedAt > 0);
  });

  it('应添加并查询 Prompt 历史', () => {
    const ctx = new WorkflowContext('wf-1', 'task-1');
    ctx.addPrompt({ text: 'a cat', source: 'manual', iteration: 1 });
    ctx.addPrompt({ text: 'a cat in space', source: 'optimized', iteration: 2 });

    assert.strictEqual(ctx.promptHistory.length, 2);
    assert.strictEqual(ctx.latestPrompt()?.text, 'a cat in space');
    assert.strictEqual(ctx.getPromptByIteration(1)?.text, 'a cat');
  });

  it('应添加参数快照', () => {
    const ctx = new WorkflowContext('wf-1', 'task-1');
    const snap = ctx.addParams({
      iteration: 1,
      modelId: 'model-a',
      params: { width: 1024, height: 1024 },
    });
    assert.strictEqual(ctx.paramsHistory.length, 1);
    assert.strictEqual(snap.modelId, 'model-a');
    assert.strictEqual(ctx.latestParams()?.modelId, 'model-a');
  });

  it('应记录生成结果', () => {
    const ctx = new WorkflowContext('wf-1', 'task-1');
    const result = ctx.addResult({
      iteration: 1,
      modelId: 'model-a',
      promptId: 'p-1',
      paramsSnapshotId: 's-1',
      outputUrl: 'https://example.com/out.jpg',
      outputType: DataType.IMAGE,
      durationMs: 5000,
      status: 'success',
    });
    assert.strictEqual(ctx.generationResults.length, 1);
    assert.strictEqual(result.status, 'success');
    assert.strictEqual(ctx.latestResult()?.outputUrl, 'https://example.com/out.jpg');
  });

  it('应记录用户反馈', () => {
    const ctx = new WorkflowContext('wf-1', 'task-1');
    const fb = ctx.addFeedback({
      resultId: 'r-1',
      rating: 'bad',
      comment: '风格不对',
      optimizationDirection: 'prompt',
    });
    assert.strictEqual(ctx.feedbacks.length, 1);
    assert.strictEqual(fb.rating, 'bad');
  });

  it('应设置当前模型', () => {
    const ctx = new WorkflowContext('wf-1', 'task-1');
    ctx.setCurrentModel({ modelId: 'model-x', providerId: 'qwen', selectedAt: Date.now() });
    assert.strictEqual(ctx.currentModel?.modelId, 'model-x');
  });

  it('serialize/deserialize 应保留数据', () => {
    const ctx = new WorkflowContext('wf-1', 'task-1');
    ctx.addMaterial({ type: DataType.IMAGE, name: 'test.jpg', url: 'https://x.com/a.jpg' });
    ctx.addPrompt({ text: 'hello', source: 'manual', iteration: 1 });
    ctx.addResult({
      iteration: 1, modelId: 'm1', promptId: 'p1', paramsSnapshotId: 's1',
      outputUrl: 'https://x.com/out.jpg', outputType: DataType.IMAGE,
      durationMs: 1000, status: 'success',
    });

    const serialized = ctx.serialize();
    const restored = WorkflowContext.deserialize(serialized as any);

    assert.strictEqual(restored.workflowId, 'wf-1');
    assert.strictEqual(restored.materials.length, 1);
    assert.strictEqual(restored.promptHistory.length, 1);
    assert.strictEqual(restored.generationResults.length, 1);
  });
});
