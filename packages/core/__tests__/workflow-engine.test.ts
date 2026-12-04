import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { NodeRegistry, StartNode, ConstantNode, ProcessNode, OutputNode, WorkflowEngine } from '../src/index.ts';
import type { Workflow, NodeInstance, Connection } from '../src/types/workflow-types.ts';
import { WorkflowSerializer } from '../src/serializer/WorkflowSerializer.ts';
import { ExecutionStatus } from '../src/types/execution-types.ts';

function createTestWorkflow(): Workflow {
  const n1: NodeInstance = { nodeId: 'n1', nodeType: 'constant', x: 0, y: 0, params: { text: 'Hello AI', dataType: 'text' } };
  const n2: NodeInstance = { nodeId: 'n2', nodeType: 'process', x: 100, y: 0, params: { operation: 'uppercase' } };
  const n3: NodeInstance = { nodeId: 'n3', nodeType: 'output', x: 200, y: 0, params: { label: '最终结果' } };

  const c1: Connection = { id: 'c1', fromNodeId: 'n1', fromPortId: 'value', toNodeId: 'n2', toPortId: 'input_text' };
  const c2: Connection = { id: 'c2', fromNodeId: 'n2', fromPortId: 'output_text', toNodeId: 'n3', toPortId: 'result' };

  return {
    id: 'wf-test-001',
    name: '测试工作流',
    version: 1,
    nodes: [n1, n2, n3],
    connections: [c1, c2],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function setupRegistry(): NodeRegistry {
  const reg = new NodeRegistry();
  reg.registerConstructor('start', StartNode);
  reg.registerConstructor('constant', ConstantNode);
  reg.registerConstructor('process', ProcessNode);
  reg.registerConstructor('output', OutputNode);
  return reg;
}

describe('WorkflowEngine', () => {
  it('应执行线性工作流', async () => {
    const reg = setupRegistry();
    const engine = new WorkflowEngine(reg);
    const workflow = createTestWorkflow();

    // 构建节点映射用于验证
    const nodeMap = new Map(workflow.nodes.map((n) => [n.nodeId, { nodeType: n.nodeType }]));
    const validation = engine.validateWithNodes(workflow, nodeMap);
    if (!validation.valid) {
      console.log('Validation errors:', validation.errors);
    }
    assert.strictEqual(validation.valid, true, `Workflow validation failed: ${validation.errors.join(', ')}`);

    // 执行
    const result = await engine.execute(workflow);
    assert.strictEqual(result.success, true, `Execution failed: ${result.errors.join(', ')}`);
    assert.strictEqual(result.workflowState.status, ExecutionStatus.SUCCESS);
  });

  it('应检测循环依赖', async () => {
    const reg = setupRegistry();
    const engine = new WorkflowEngine(reg);

    const n1: NodeInstance = { nodeId: 'a', nodeType: 'constant', x: 0, y: 0, params: { text: 'x', dataType: 'text' } };
    const n2: NodeInstance = { nodeId: 'b', nodeType: 'process', x: 100, y: 0, params: {} };
    const c1: Connection = { id: 'c1', fromNodeId: 'a', fromPortId: 'value', toNodeId: 'n2', toPortId: 'input_text' };
    const c2: Connection = { id: 'c2', fromNodeId: 'n2', fromPortId: 'output_text', toNodeId: 'a', toPortId: 'value' };

    const workflow: Workflow = {
      id: 'wf-cycle',
      name: '循环工作流',
      version: 1,
      nodes: [n1, n2],
      connections: [c1, c2],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const result = await engine.execute(workflow);
    assert.strictEqual(result.success, false);
    assert.strictEqual(result.workflowState.status, ExecutionStatus.ERROR);
    assert.ok(result.errors.length > 0);
  });

  it('应支持参数覆盖', async () => {
    const reg = setupRegistry();
    const engine = new WorkflowEngine(reg);
    const workflow = createTestWorkflow();

    const result = await engine.execute(workflow, {
      n2: { operation: 'lowercase' },
    });
    assert.strictEqual(result.success, true);
  });

  it('validate 应报告工作流结构问题', async () => {
    const reg = setupRegistry();
    const engine = new WorkflowEngine(reg);

    // 空工作流
    const emptyWorkflow: Workflow = {
      id: 'wf-empty',
      name: '空工作流',
      version: 1,
      nodes: [],
      connections: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const validation = engine.validate(emptyWorkflow);
    assert.strictEqual(validation.valid, false);
    assert.ok(validation.errors.length > 0);
  });
});

describe('WorkflowSerializer', () => {
  it('应序列化并反序列化工作流', () => {
    const workflow = createTestWorkflow();
    const json = WorkflowSerializer.toJSON(workflow);
    const restored = WorkflowSerializer.fromJSON(json);

    assert.strictEqual(restored.id, workflow.id);
    assert.strictEqual(restored.name, workflow.name);
    assert.strictEqual(restored.nodes.length, workflow.nodes.length);
    assert.strictEqual(restored.connections.length, workflow.connections.length);
  });

  it('clone 应产生独立副本', () => {
    const workflow = createTestWorkflow();
    const cloned = WorkflowSerializer.clone(workflow);

    assert.strictEqual(cloned.id, workflow.id);
    assert.notStrictEqual(cloned, workflow);
    cloned.nodes[0].x = 999;
    assert.strictEqual(workflow.nodes[0].x, 0);
  });
});
