import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { ApiExecuteNode } from '../src/nodes/builtins/ApiExecuteNode.ts';
import { WorkflowContext } from '../src/types/workflow-context.ts';
import { ProviderRegistry } from '../src/providers/ProviderRegistry.ts';
import type { IApiProvider } from '../src/providers/types.ts';

/** 模拟 Provider */
class MockProvider implements IApiProvider {
  readonly providerId = 'mock';
  readonly name = 'Mock Provider';

  async execute(_inputs: Record<string, unknown>, _options?: any) {
    return {
      success: true,
      result: {
        output: { type: 'image' as const, value: { url: 'https://mock.ai/generated.jpg' } },
      },
      rawResponse: { status: 'ok' },
      durationMs: 1200,
    };
  }

  async queryStatus(_taskId: string) {
    return { taskId: _taskId, status: 'completed' as const };
  }
}

describe('ApiExecuteNode', () => {
  it('未注册 Provider 时应返回 mock 结果', async () => {
    const node = new ApiExecuteNode('api-1');
    const ctx = new WorkflowContext('wf-1', 'task-1');

    const promptResult = { portId: 'prompt', type: 'prompt' as const, value: 'a beautiful sunset' };
    const results = await node.execute({
      params: { providerId: '', modelId: '' },
      inputs: new Map([['prompt', promptResult]]),
      context: ctx,
    });

    assert.ok(results.has('result'));
    assert.strictEqual(results.get('status')?.value, 'success (mock)');
  });

  it('已注册 Provider 时应调用 Provider', async () => {
    const providerReg = ProviderRegistry.getInstance();
    providerReg.register(new MockProvider());

    const node = new ApiExecuteNode('api-2');
    const ctx = new WorkflowContext('wf-1', 'task-1');

    const promptResult = { portId: 'prompt', type: 'prompt' as const, value: 'test prompt' };
    const results = await node.execute({
      params: { providerId: 'mock', modelId: 'mock-model' },
      inputs: new Map([['prompt', promptResult]]),
      context: ctx,
    });

    assert.ok(results.has('result'));
    assert.ok(results.get('status')?.value === 'success' || results.get('status')?.value === 'success (mock)');
    assert.ok(ctx.generationResults.length > 0);

    // 清理
    providerReg.unregister('mock');
  });

  it('缺少 prompt 输入应抛出错误', async () => {
    const node = new ApiExecuteNode('api-3');
    const ctx = new WorkflowContext('wf-1', 'task-1');

    try {
      await node.execute({
        params: {},
        inputs: new Map(),
        context: ctx,
      });
      assert.fail('Should have thrown');
    } catch (err: any) {
      assert.ok(err.message.includes('missing required input "prompt"'));
    }
  });

  it('应支持带图片输入的调用', async () => {
    const node = new ApiExecuteNode('api-4');
    const ctx = new WorkflowContext('wf-1', 'task-1');

    const inputs = new Map([
      ['prompt', { portId: 'prompt', type: 'prompt' as const, value: 'refined prompt' }],
      ['image', { portId: 'image', type: 'image' as const, value: 'https://example.com/ref.jpg' }],
    ]);

    const results = await node.execute({
      params: { providerId: '', modelId: '' },
      inputs,
      context: ctx,
    });

    assert.ok(results.has('result'));
  });
});

