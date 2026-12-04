import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { PlannerNode, WorkflowBuilder, NodeRegistry, ProviderRegistry } from '../src/index.ts';
import { DataType } from '../src/types/data-types.ts';
import type { NodeExecutionContext } from '../src/nodes/BaseNode.ts';
import { WorkflowContext } from '../src/types/workflow-context.ts';

// Mock LLM Provider for testing
class MockLLMProvider {
  readonly providerId = 'bad-mock-qwen';
  responseText = JSON.stringify({
    name: '跨境电商产品宣传视频',
    nodes: [
      { type: 'start', params: {}, label: '开始' },
      { type: 'material_input', params: { materialType: 'image' }, label: '素材输入' },
      { type: 'llm', params: { providerId: 'bad-mock-qwen' }, label: 'LLM分析' },
      { type: 'agnes_image', params: { modelId: 'agnes-image-2.0-flash' }, label: '图片生成' },
      { type: 'agnes_video', params: { modelId: 'agnes-video-v2.0' }, label: '视频生成' },
      { type: 'human_input', params: { inputKey: 'approval' }, label: '人工审核' },
      { type: 'output', params: {}, label: '输出' },
    ],
    connections: [
      { from: 0, fromPort: 'task_id', to: 1, toPort: 'url' },
      { from: 1, fromPort: 'url', to: 2, toPort: 'prompt' },
      { from: 2, fromPort: 'text', to: 3, toPort: 'prompt' },
      { from: 3, fromPort: 'result', to: 4, toPort: 'image' },
      { from: 4, fromPort: 'result', to: 5, toPort: 'context' },
      { from: 5, fromPort: 'output', to: 6, toPort: 'result' },
    ],
  });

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

describe('PlannerNode', () => {
  it('should have correct DEFINITION', () => {
    assert.strictEqual(PlannerNode.DEFINITION.nodeId, 'planner');
    assert.strictEqual(PlannerNode.DEFINITION.label, 'AI 任务规划');
    assert.strictEqual(PlannerNode.DEFINITION.category, 'Processing');
    assert.ok(PlannerNode.DEFINITION.inputs.length > 0);
    assert.ok(PlannerNode.DEFINITION.outputs.length > 0);
  });

  it('should throw error when goal is missing', async () => {
    const node = new PlannerNode('planner-1');
    const ctx: NodeExecutionContext = {
      params: {},
      inputs: new Map(),
      context: new WorkflowContext('test', 'task-1'),
    };

    await assert.rejects(node.execute(ctx), /missing required input.*goal/);
  });

  it('should parse mock LLM response and return workflow', async () => {
    const provReg = ProviderRegistry.getInstance();
    try { provReg.register(new MockLLMProvider() as any); } catch {}

    const node = new PlannerNode('planner-2');
    node.applyParams({ providerId: 'qwen', modelId: 'qwen-test' });

    const ctx: NodeExecutionContext = {
      params: { providerId: 'bad-mock-qwen', modelId: 'qwen-test' },
      inputs: new Map([
        ['goal', { portId: 'goal', type: DataType.TEXT, value: '生成一个产品宣传视频' }],
      ]),
      context: new WorkflowContext('test', 'task-2'),
    };

    const results = await node.execute(ctx);
    assert.ok(results.has('workflow'), 'Should have workflow output');
    assert.ok(results.has('plan_json'), 'Should have plan_json output');
    assert.ok(results.has('text'), 'Should have text output');

    const workflow = results.get('workflow')?.value;
    assert.ok(workflow, 'Workflow should not be null');
    if (workflow) {
      const wf = workflow as any;
      assert.ok(wf.nodes, 'Workflow should have nodes');
      assert.ok(wf.connections, 'Workflow should have connections');
      assert.ok(wf.nodes.length > 0, 'Workflow should have at least one node');
    }
  });

  it('should handle unparsed LLM response gracefully', async () => {
    class BadMockProvider {
      readonly providerId = 'bad-mock-qwen';
      async execute() {
        return {
          success: true,
          result: { output: { type: 'text', value: 'This is not valid JSON' } },
          durationMs: 10,
        };
      }
      async queryStatus() { return { status: 'unsupported' }; }
      async cancel() {}
    }

    const provReg = ProviderRegistry.getInstance();
    try { provReg.register(new BadMockProvider() as any); } catch {}

    const node = new PlannerNode('planner-3');
    node.applyParams({ providerId: 'bad-mock-qwen' });

    const ctx: NodeExecutionContext = {
      params: { providerId: 'bad-mock-qwen' },
      inputs: new Map([
        ['goal', { portId: 'goal', type: DataType.TEXT, value: 'test' }],
      ]),
      context: new WorkflowContext('test', 'task-3'),
    };

    const results = await node.execute(ctx);
    assert.ok(results.has('text'), 'Should still return text');
    assert.ok(results.has('plan_json'), 'Should return plan_json');
    const planJson = results.get('plan_json')?.value as any;
    assert.ok(planJson, 'plan_json should exist');
  });
});

describe('WorkflowBuilder', () => {
  it('should build a simple workflow', () => {
    const wf = WorkflowBuilder.create('Test Workflow')
      .addNode('start', {}, { x: 50, y: 200 })
      .addNode('output', {}, { x: 300, y: 200 })
      .connect('node-1', 'task_id', 'node-2', 'result')
      .build();

    assert.strictEqual(wf.name, 'Test Workflow');
    assert.strictEqual(wf.nodes.length, 2);
    assert.strictEqual(wf.connections.length, 1);
    assert.ok(wf.id);
    assert.ok(wf.createdAt);
  });

  it('should build from intent', () => {
    const wf = WorkflowBuilder.fromIntent('生成一个产品宣传视频');

    assert.ok(wf.nodes.length >= 3, 'Should have multiple nodes');
    assert.ok(wf.connections.length > 0, 'Should have connections');
    assert.ok(wf.name.includes('AI') || wf.name.includes('生成'), 'Should have descriptive name');

    // Check for key node types
    const nodeTypes = wf.nodes.map((n) => n.nodeType);
    assert.ok(nodeTypes.includes('start'), 'Should have start node');
    assert.ok(nodeTypes.includes('output'), 'Should have output node');
  });

  it('should build from intent for image generation', () => {
    const wf = WorkflowBuilder.fromIntent('生成一张产品图片');

    const nodeTypes = wf.nodes.map((n) => n.nodeType);
    assert.ok(nodeTypes.includes('start'), 'Should have start node');
    assert.ok(nodeTypes.includes('output'), 'Should have output node');
  });

  it('fromPlan should create workflow from JSON', () => {
    const plan = {
      name: 'Test Plan',
      nodes: [
        { type: 'start', params: {}, label: '开始' },
        { type: 'output', params: {}, label: '输出' },
      ],
      connections: [
        { from: 0, fromPort: 'task_id', to: 1, toPort: 'result' },
      ],
    };

    const wf = WorkflowBuilder.fromPlan(plan);
    assert.strictEqual(wf.name, 'Test Plan');
    assert.strictEqual(wf.nodes.length, 2);
    assert.strictEqual(wf.connections.length, 1);
  });
});
