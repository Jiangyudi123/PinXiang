import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  WorkflowEngine,
  NodeRegistry,
  EventBus,
  ExecutionStatus,
  StartNode,
  ConstantNode,
  MaterialInputNode,
  OutputNode,
} from '../src/index.ts';
import type { Workflow } from '../src/index.ts';

function makeEngine(): WorkflowEngine {
  const registry = new NodeRegistry();
  registry.registerConstructor('start', StartNode);
  registry.registerConstructor('constant', ConstantNode);
  registry.registerConstructor('material_input', MaterialInputNode);
  registry.registerConstructor('output', OutputNode);
  return new WorkflowEngine(registry, new EventBus());
}

function buildWorkflow(
  nodes: Workflow['nodes'],
  connections: Workflow['connections'],
): Workflow {
  return {
    id: `smoke-${Date.now()}`,
    name: 'engine-smoke',
    version: 1,
    nodes,
    connections,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

describe('引擎冒烟测试', () => {
  it('常量节点可直接驱动输出节点', async () => {
    const engine = makeEngine();
    const workflow = buildWorkflow(
      [
        { nodeId: 'c', nodeType: 'constant', x: 0, y: 0, params: { text: '一件奶白色托特包' } },
        { nodeId: 'out', nodeType: 'output', x: 260, y: 0, params: {} },
      ],
      [{ id: 'e1', fromNodeId: 'c', fromPortId: 'value', toNodeId: 'out', toPortId: 'result' }],
    );

    const result = await engine.execute(workflow);

    assert.equal(result.success, true, `执行失败: ${result.errors.join('; ')}`);
    assert.equal(result.workflowState.status, ExecutionStatus.SUCCESS);
  });

  it('开始节点可把任务 ID 透传给素材节点', async () => {
    const engine = makeEngine();
    const workflow = buildWorkflow(
      [
        { nodeId: 'start', nodeType: 'start', x: 0, y: 0, params: {} },
        {
          nodeId: 'mat',
          nodeType: 'material_input',
          x: 260,
          y: 0,
          params: { materialType: 'image', materialName: '主图素材' },
        },
        { nodeId: 'out', nodeType: 'output', x: 520, y: 0, params: {} },
      ],
      [
        { id: 'e1', fromNodeId: 'start', fromPortId: 'task_id', toNodeId: 'mat', toPortId: 'url' },
        { id: 'e2', fromNodeId: 'mat', fromPortId: 'material', toNodeId: 'out', toPortId: 'result' },
      ],
    );

    const result = await engine.execute(workflow);

    assert.equal(result.success, true, `执行失败: ${result.errors.join('; ')}`);
    assert.deepEqual(engine.getExecutionOrder(workflow), ['start', 'mat', 'out']);
  });

  it('接错端口应在执行前被校验拦下', async () => {
    const engine = makeEngine();
    const workflow = buildWorkflow(
      [
        { nodeId: 'c', nodeType: 'constant', x: 0, y: 0, params: { text: 'hello' } },
        { nodeId: 'out', nodeType: 'output', x: 260, y: 0, params: {} },
      ],
      [{ id: 'e1', fromNodeId: 'c', fromPortId: 'value', toNodeId: 'out', toPortId: 'result' }],
    );
    // constant 节点没有输入端口，这条连接必须被拒绝
    workflow.connections.push({
      id: 'bad',
      fromNodeId: 'c',
      fromPortId: 'value',
      toNodeId: 'c',
      toPortId: 'not_exist',
    });

    const result = await engine.execute(workflow);

    assert.equal(result.success, false);
    assert.equal(result.workflowState.status, ExecutionStatus.ERROR);
    assert.ok(
      result.errors.some((e) => e.includes('not_exist')),
      `期望报错包含端口名，实际: ${result.errors.join('; ')}`,
    );
  });
});
