import { describe, it, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  NodeRegistry,
  StartNode,
  ConstantNode,
  ProcessNode,
  OutputNode,
  PromptNode,
  BranchNode,
} from '../src/nodes/index.ts';

function registerAll(reg: NodeRegistry): void {
  reg.registerConstructor('start', StartNode);
  reg.registerConstructor('constant', ConstantNode);
  reg.registerConstructor('process', ProcessNode);
  reg.registerConstructor('output', OutputNode);
  reg.registerConstructor('prompt', PromptNode);
  reg.registerConstructor('branch', BranchNode);
}

describe('NodeRegistry', () => {
  let reg: NodeRegistry;

  beforeEach(() => {
    reg = new NodeRegistry();
    registerAll(reg);
  });

  it('应注册并查询节点定义', () => {
    assert.strictEqual(reg.hasDefinition('start'), true);
    assert.strictEqual(reg.hasDefinition('constant'), true);
    assert.strictEqual(reg.hasDefinition('process'), true);
  });

  it('应创建节点实例', () => {
    const node = reg.createNode('start', 'node-1');
    assert.strictEqual(node.instanceId, 'node-1');
    assert.strictEqual(node.nodeType, 'start');
    assert.ok(node instanceof StartNode);
  });

  it('列出所有已注册类型', () => {
    const types = reg.listTypes();
    assert.ok(types.includes('start'));
    assert.ok(types.includes('constant'));
    assert.ok(types.includes('process'));
    assert.ok(types.includes('output'));
    assert.ok(types.includes('prompt'));
    assert.ok(types.includes('branch'));
  });

  it('按分类过滤', () => {
    const inputNodes = reg.getByCategory('Input');
    assert.ok(inputNodes.length > 0);
    assert.ok(inputNodes.every((n) => n.category === 'Input'));
  });
});

describe('Built-in Nodes', () => {
  it('StartNode 应有正确的端口定义', () => {
    const node = new StartNode('test-start');
    assert.strictEqual(node.inputs.size, 0);
    assert.strictEqual(node.outputs.size, 1);
    assert.ok(node.outputs.has('task_id'));
  });

  it('ConstantNode 应输出常量值', async () => {
    const node = new ConstantNode('test-const');
    const results = await node.execute({
      params: {},
      inputs: new Map(),
      context: { workflowId: 'wf-1', taskId: 'task-1', history: [] },
    });
    assert.ok(results.has('value'));
    const result = results.get('value')!;
    assert.strictEqual(result.type, 'text');
  });

  it('ProcessNode 应执行文本操作', async () => {
    const node = new ProcessNode('test-process');
    const inputResult = { portId: 'input_text', type: 'text' as const, value: 'hello world' };
    const results = await node.execute({
      params: { operation: 'uppercase' },
      inputs: new Map([['input_text', inputResult]]),
      context: { workflowId: 'wf-1', taskId: 'task-1', history: [] },
    });
    assert.ok(results.has('output_text'));
    const out = results.get('output_text')!;
    assert.strictEqual(out.value, 'HELLO WORLD');
  });

  it('PromptNode 应合成 Prompt', async () => {
    const node = new PromptNode('test-prompt');
    const inputs = new Map<string, any>([
      ['subject', { portId: 'subject', type: 'text' as const, value: 'a cat' }],
      ['style', { portId: 'style', type: 'text' as const, value: 'realistic' }],
    ]);
    const results = await node.execute({
      params: {},
      inputs,
      context: { workflowId: 'wf-1', taskId: 'task-1', history: [] },
    });
    assert.ok(results.has('prompt'));
    const prompt = results.get('prompt')!;
    assert.ok(String(prompt.value).includes('cat'));
    assert.ok(String(prompt.value).includes('realistic'));
  });

  it('BranchNode 应路由到正确分支', async () => {
    const node = new BranchNode('test-branch');
    const valueResult = { portId: 'value', type: 'text' as const, value: 'passed' };
    const inputs = new Map<string, any>([
      ['condition', { portId: 'condition', type: 'boolean' as const, value: true }],
      ['value', valueResult],
    ]);
    const results = await node.execute({
      params: {},
      inputs,
      context: { workflowId: 'wf-1', taskId: 'task-1', history: [] },
    });
    assert.ok(results.has('true_path'));
    assert.strictEqual(results.get('true_path')?.value, 'passed');
    assert.strictEqual(results.has('false_path'), false);
  });

  it('OutputNode 应记录历史不产生输出', async () => {
    const node = new OutputNode('test-output');
    const inputResult = { portId: 'result', type: 'text' as const, value: 'final' };
    const history: any[] = [];
    const results = await node.execute({
      params: { label: '最终结果' },
      inputs: new Map([['result', inputResult]]),
      context: { workflowId: 'wf-1', taskId: 'task-1', history },
    });
    assert.strictEqual(results.size, 0);
    assert.strictEqual(history.length, 1);
  });
});
