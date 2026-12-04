import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { HumanInputNode } from '../src/nodes/builtins/HumanInputNode.ts';
import { WorkflowContext } from '../src/types/workflow-context.ts';

describe('HumanInputNode', () => {
  it('应在无用户输入时抛出 WORKFLOW_PAUSED', async () => {
    const node = new HumanInputNode('input-1');
    const ctx = new WorkflowContext('wf-1', 'task-1');

    try {
      await node.execute({
        params: {},
        inputs: new Map(),
        context: ctx,
      });
      assert.fail('Should have thrown WORKFLOW_PAUSED');
    } catch (err: any) {
      assert.strictEqual(err.message, HumanInputNode.WORKFLOW_PAUSED);
      assert.ok(err.pauseInfo !== null);
      assert.strictEqual(err.pauseInfo.inputKey, 'user_input');
    }
  });

  it('应在用户已输入时返回结果', async () => {
    const node = new HumanInputNode('input-1');
    const ctx = new WorkflowContext('wf-1', 'task-1');

    // 模拟用户已通过 pendingInputs 输入
    ctx.pendingInputs.set('my_key', '用户修改后的 Prompt');

    const results = await node.execute({
      params: { inputKey: 'my_key' },
      inputs: new Map(),
      context: ctx,
    });

    assert.ok(results.has('output'));
    assert.strictEqual(results.get('output')?.value, '用户修改后的 Prompt');
    assert.strictEqual(results.get('paused')?.value, false);
    // 输入值应被清除
    assert.strictEqual(ctx.pendingInputs.has('my_key'), false);
  });

  it('resolvePause 应写入 pendingInputs', () => {
    const ctx = new WorkflowContext('wf-1', 'task-1');
    HumanInputNode.resolvePause(ctx, 'prompt_edit', '新的 Prompt 文本');
    assert.strictEqual(ctx.pendingInputs.get('prompt_edit'), '新的 Prompt 文本');
  });

  it('应使用自定义参数', async () => {
    const node = new HumanInputNode('input-2');
    const ctx = new WorkflowContext('wf-1', 'task-1');

    try {
      await node.execute({
        params: { inputKey: 'custom_key', description: '请调整参数', timeoutMs: 60000 },
        inputs: new Map(),
        context: ctx,
      });
      assert.fail('Should have thrown');
    } catch (err: any) {
      assert.strictEqual(err.message, HumanInputNode.WORKFLOW_PAUSED);
      assert.strictEqual(err.pauseInfo.inputKey, 'custom_key');
      assert.strictEqual(err.pauseInfo.description, '请调整参数');
    }
  });
});
