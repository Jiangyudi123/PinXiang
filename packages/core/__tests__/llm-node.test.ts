import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { LLMNode, NodeRegistry, ProviderRegistry, ConfigProvider } from '../src/index.ts';
import { DataType } from '../src/types/data-types.ts';
import type { NodeExecutionContext } from '../src/nodes/BaseNode.ts';

// Mock QwenProvider for testing
class MockQwenProvider {
  readonly providerId = 'qwen';
  responseText = 'This is a mock response';
  
  async execute(inputs: Record<string, unknown>) {
    const prompt = String(inputs.prompt ?? '');
    if (prompt.includes('error')) {
      return { success: false, error: 'Mock error', durationMs: 10 };
    }
    return {
      success: true,
      result: { output: { type: 'text', value: this.responseText } },
      durationMs: 50,
    };
  }
  
  async queryStatus(_id: string) { return { status: 'unsupported' }; }
  async cancel(_id: string) {}
}

describe('LLMNode', () => {
  it('should generate text from prompt', async () => {
    const reg = new NodeRegistry();
    const provReg = ProviderRegistry.getInstance();
    try { provReg.register(new MockQwenProvider() as any); } catch {}
    
    const node = new LLMNode('llm-1');
    node.applyParams({ providerId: 'qwen', modelId: 'qwen-test' });
    
    const mockCtx: NodeExecutionContext = {
      params: { providerId: 'qwen', modelId: 'qwen-test' },
      inputs: new Map([
        ['prompt', { portId: 'prompt', type: DataType.PROMPT, value: 'Hello world' }],
      ]),
      context: {
        workflowId: 'test',
        taskId: 'task-1',
        history: [],
        materials: [],
        promptHistory: [],
        paramsHistory: [],
        currentModel: null,
        generationResults: [],
        feedbacks: [],
        pendingInputs: new Map(),
        addMaterial: () => ({ id: 'm1', type: DataType.TEXT, name: 'test', url: '', uploadedAt: Date.now() } as any),
        addPrompt: () => ({ id: 'p1', text: '', source: 'manual', iteration: 1, createdAt: Date.now() } as any),
        addParams: () => ({ id: 'pm1', iteration: 1, modelId: '', params: {}, createdAt: Date.now() } as any),
        setCurrentModel: () => {},
        addResult: () => ({ id: 'r1', iteration: 1, modelId: '', promptId: '', paramsSnapshotId: '', outputUrl: '', outputType: DataType.TEXT, durationMs: 0, status: 'success', createdAt: Date.now() } as any),
        addFeedback: () => ({ id: 'f1', resultId: '', rating: 'good', createdAt: Date.now() } as any),
        latestPrompt: () => undefined,
        latestParams: () => undefined,
        latestResult: () => undefined,
        getPromptByIteration: () => undefined,
        serialize: () => ({}),
      deserialize: () => new (require('../src/types/workflow-context.ts').WorkflowContext)('test', 'task') as any,
    } as any,
    };
    
    // Use a real WorkflowContext
    const { WorkflowContext } = await import('../src/types/workflow-context.ts');
    const ctx2: NodeExecutionContext = {
      params: { providerId: 'qwen', modelId: 'qwen-test' },
      inputs: new Map([
        ['prompt', { portId: 'prompt', type: DataType.PROMPT, value: 'Hello world' }],
      ]),
      context: new WorkflowContext('test', 'task-1'),
    };
    
    const results = await node.execute(ctx2);
    assert.ok(results.has('text'), 'Should have text output');
    assert.ok(results.has('result'), 'Should have result output');
    
    const textResult = results.get('text')!;
    assert.strictEqual(textResult.type, DataType.TEXT);
    assert.ok(typeof textResult.value === 'string', 'Text should be a string');
  });

  it('should throw error when prompt is missing', async () => {
    const node = new LLMNode('llm-2');
    const { WorkflowContext } = await import('../src/types/workflow-context.ts');
    const ctx: NodeExecutionContext = {
      params: {},
      inputs: new Map(),
      context: new WorkflowContext('test', 'task-2'),
    };
    
    await assert.rejects(
      node.execute(ctx),
      /missing required input.*prompt/
    );
  });

  it('should include context in prompt', async () => {
    const reg = new NodeRegistry();
    const provReg = ProviderRegistry.getInstance();
    try { provReg.register(new MockQwenProvider() as any); } catch {}
    
    const node = new LLMNode('llm-3');
    node.applyParams({ providerId: 'qwen' });
    
    const { WorkflowContext } = await import('../src/types/workflow-context.ts');
    const ctx: NodeExecutionContext = {
      params: { providerId: 'qwen' },
      inputs: new Map([
        ['prompt', { portId: 'prompt', type: DataType.PROMPT, value: 'Generate text' }],
        ['context', { portId: 'context', type: DataType.TEXT, value: 'Background info here' }],
      ]),
      context: new WorkflowContext('test', 'task-3'),
    };
    
    const results = await node.execute(ctx);
    assert.ok(results.has('text'));
  });

  it('should have correct DEFINITION', () => {
    assert.strictEqual(LLMNode.DEFINITION.nodeId, 'llm');
    assert.strictEqual(LLMNode.DEFINITION.label, 'LLM 文本生成');
    assert.strictEqual(LLMNode.DEFINITION.category, 'Processing');
    assert.ok(LLMNode.DEFINITION.inputs.length > 0);
    assert.ok(LLMNode.DEFINITION.outputs.length > 0);
    assert.ok(LLMNode.DEFINITION.params.length > 0);
  });
});
