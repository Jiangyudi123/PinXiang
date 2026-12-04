/**
 * 最小可跑示例：start → constant → output
 *
 * 不依赖任何外部 API，clone 后执行：
 *   npm install && npm run build
 *   node examples/minimal-workflow.mjs
 */
import {
  WorkflowEngine,
  NodeRegistry,
  EventBus,
  WorkflowEvent,
  StartNode,
  ConstantNode,
  OutputNode,
} from '../dist/index.js';

const registry = new NodeRegistry();
registry.registerConstructor('start', StartNode);
registry.registerConstructor('constant', ConstantNode);
registry.registerConstructor('output', OutputNode);

const eventBus = new EventBus();

eventBus.on(WorkflowEvent.WORKFLOW_STARTED, () => console.log('工作流开始'));
eventBus.on(WorkflowEvent.NODE_STARTED, (p) => console.log(`  执行节点 ${p.nodeType}`));
eventBus.on(WorkflowEvent.NODE_COMPLETED, (p) =>
  console.log(`  节点完成 ${p.nodeType}（${p.durationMs ?? 0}ms）`),
);
eventBus.on(WorkflowEvent.NODE_ERROR, (p) => console.log(`  节点失败 ${p.nodeType}: ${p.error}`));

const engine = new WorkflowEngine(registry, eventBus);

const workflow = {
  id: 'demo-minimal',
  name: '最小工作流',
  version: 1,
  nodes: [
    { nodeId: 'c', nodeType: 'constant', x: 200, y: 0, params: { text: '一件奶白色托特包' } },
    { nodeId: 'out', nodeType: 'output', x: 520, y: 0, params: {} },
  ],
  connections: [
    { id: 'e1', fromNodeId: 'c', fromPortId: 'value', toNodeId: 'out', toPortId: 'result' },
  ],
  createdAt: Date.now(),
  updatedAt: Date.now(),
};

const result = await engine.execute(workflow);

console.log('');
console.log(result.success ? '执行成功' : '执行失败');
console.log('状态:', result.workflowState.status);
console.log('执行顺序:', engine.getExecutionOrder(workflow)?.join(' → '));

if (!result.success) {
  console.error('错误:', result.errors);
  process.exit(1);
}
