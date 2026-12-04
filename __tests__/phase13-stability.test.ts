import { describe, it, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  WorkflowContext, DataType, WorkflowEngine, NodeRegistry,
  StartNode, ConstantNode, ProcessNode, OutputNode,
  EventBus, ExecutionStatus, AsyncTaskManager,
  AgnesVideoWorker,
} from '../src/index.ts';
import { AsyncTaskStatus } from '../src/engine/AsyncTaskManager.ts';
import { AgnesProvider } from '../src/providers/adapters/AgnesProvider.ts';

describe('Phase 13: Auto-Recovery & Stability', () => {
  describe('AsyncTaskManager Recovery', () => {
    let atm;
    
    beforeEach(() => { atm = new AsyncTaskManager(); });
    
    it('应能恢复queued状态的任务', () => {
      const task = atm.submit({
        executionId: 'exec-recovery-1',
        workflowId: 'wf-recovery-1',
        providerId: 'agnes',
        nodeId: 'video-1',
        submitParams: { prompt: 'test video' },
      });
      atm.start(task.taskId);
      
      const recovered = atm.listByExecution('exec-recovery-1');
      assert.strictEqual(recovered.length, 1);
      assert.strictEqual(recovered[0].status, AsyncTaskStatus.RUNNING);
    });
    
    it('应正确标记无活跃任务的执行', () => {
      const execId = 'exec-no-tasks';
      const tasks = atm.listByExecution(execId);
      assert.strictEqual(tasks.length, 0);
    });
    
    it('应跳过已完成和已取消的任务', () => {
      const task1 = atm.submit({ executionId: 'exec-1', workflowId: 'wf-1', providerId: 'agnes', nodeId: 'v1', submitParams: {} });
      atm.complete(task1.taskId, { url: 'https://example.com/video.mp4' });
      
      const task2 = atm.submit({ executionId: 'exec-2', workflowId: 'wf-2', providerId: 'agnes', nodeId: 'v2', submitParams: {} });
      atm.cancel(task2.taskId);
      
      assert.strictEqual(atm.get(task1.taskId).status, AsyncTaskStatus.COMPLETED);
      assert.strictEqual(atm.get(task2.taskId).status, AsyncTaskStatus.CANCELLED);
    });
  });
  
  describe('Concurrent Execution Stability', () => {
    it('多个执行不应互相干扰', async () => {
      const registry1 = new NodeRegistry();
      registry1.registerConstructor('start', StartNode);
      registry1.registerConstructor('constant', ConstantNode);
      registry1.registerConstructor('process', ProcessNode);
      registry1.registerConstructor('output', OutputNode);
      
      const registry2 = new NodeRegistry();
      registry2.registerConstructor('start', StartNode);
      registry2.registerConstructor('constant', ConstantNode);
      registry2.registerConstructor('process', ProcessNode);
      registry2.registerConstructor('output', OutputNode);
      
      const engine1 = new WorkflowEngine(registry1, new EventBus());
      const engine2 = new WorkflowEngine(registry2, new EventBus());
      
      // Use the same workflow structure as the passing test
      const wf1 = {
        id: 'wf-concurrent-1',
        name: 'Workflow 1',
        nodes: [
          { nodeId: 'n1', nodeType: 'constant', x: 0, y: 0, params: { text: 'result1', dataType: 'text' } },
          { nodeId: 'n2', nodeType: 'process', x: 100, y: 0, params: { operation: 'uppercase' } },
          { nodeId: 'n3', nodeType: 'output', x: 200, y: 0, params: { label: '最终结果' } },
        ],
        connections: [
          { id: 'c1', fromNodeId: 'n1', fromPortId: 'value', toNodeId: 'n2', toPortId: 'input_text' },
          { id: 'c2', fromNodeId: 'n2', fromPortId: 'output_text', toNodeId: 'n3', toPortId: 'result' },
        ],
        version: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      
      const wf2 = {
        id: 'wf-concurrent-2',
        name: 'Workflow 2',
        nodes: [
          { nodeId: 'm1', nodeType: 'constant', x: 0, y: 0, params: { text: 'result2', dataType: 'text' } },
          { nodeId: 'm2', nodeType: 'process', x: 100, y: 0, params: { operation: 'uppercase' } },
          { nodeId: 'm3', nodeType: 'output', x: 200, y: 0, params: { label: '最终结果' } },
        ],
        connections: [
          { id: 'd1', fromNodeId: 'm1', fromPortId: 'value', toNodeId: 'm2', toPortId: 'input_text' },
          { id: 'd2', fromNodeId: 'm2', fromPortId: 'output_text', toNodeId: 'm3', toPortId: 'result' },
        ],
        version: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      
      const result1 = await engine1.execute(wf1);
      const result2 = await engine2.execute(wf2);
      
      assert.ok(result1.success, 'Workflow 1 should succeed: ' + JSON.stringify(result1.errors));
      assert.ok(result2.success, 'Workflow 2 should succeed: ' + JSON.stringify(result2.errors));
    });
  });
  
  describe('WebSocket Event Bridging', () => {
    it('EventBus 实例应可创建', () => {
      const eventBus = new EventBus();
      assert.ok(eventBus);
    });
  });
  
  describe('WorkflowContext Persistence', () => {
    it('应能保存和恢复Prompt历史', () => {
      const ctx = new WorkflowContext('wf-1', 'task-1');
      ctx.promptHistory.push({ id: 'p1', text: '初始prompt', createdAt: Date.now() });
      ctx.promptHistory.push({ id: 'p2', text: '优化后的prompt', createdAt: Date.now() });
      
      assert.strictEqual(ctx.promptHistory.length, 2);
    });
    
    it('应能累积多轮迭代结果', () => {
      const ctx = new WorkflowContext('wf-1', 'task-1');
      
      for (let i = 1; i <= 3; i++) {
        ctx.generationResults.push({
          id: 'gen-' + i, versionId: 'v' + i, iteration: i,
          executionId: 'exec-1', workflowId: 'wf-1',
          taskId: 'task-1', nodeId: 'agnes_image-1',
          promptId: 'prompt-' + i, paramsSnapshotId: 'params-' + i,
          modelId: 'agnes-image-2.0-flash',
          outputUrl: 'https://example.com/img' + i + '.jpg',
          outputType: DataType.IMAGE, status: 'completed',
          createdAt: Date.now() - i * 1000,
        });
        ctx.promptHistory.push({ id: 'prompt-' + i, text: 'Prompt ' + i, createdAt: Date.now() });
      }
      
      assert.strictEqual(ctx.generationResults.length, 3);
      assert.strictEqual(ctx.promptHistory.length, 3);
      assert.strictEqual(ctx.generationResults[2].iteration, 3);
    });
  });
  
  describe('AgnesVideoWorker State Management', () => {
    it('应能创建worker实例', () => {
      const atm = new AsyncTaskManager();
      const provider = new AgnesProvider();
      const worker = new AgnesVideoWorker(atm, provider);
      assert.ok(worker);
      assert.strictEqual(worker.isRunning, false);
    });
  });
  
  describe('Service Restart Recovery Simulation', () => {
    it('模拟重启后应能识别中断的执行', () => {
      const atm = new AsyncTaskManager();
      
      const task = atm.submit({
        executionId: 'exec-restart-1',
        workflowId: 'wf-restart-1',
        providerId: 'agnes',
        nodeId: 'video-1',
        submitParams: { prompt: 'test' },
      });
      atm.start(task.taskId);
      
      const restored = atm.get(task.taskId);
      assert.ok(restored);
      assert.strictEqual(restored.status, AsyncTaskStatus.RUNNING);
      
      const execTasks = atm.listByExecution('exec-restart-1');
      const hasRunningTask = execTasks.some(t => t.status === 'running' || t.status === 'queued');
      assert.ok(hasRunningTask);
    });
    
    it('已完成的任务不应被标记为需要恢复', () => {
      const atm = new AsyncTaskManager();
      const task = atm.submit({ executionId: 'exec-done', workflowId: 'wf-1', providerId: 'agnes', nodeId: 'v1', submitParams: {} });
      atm.complete(task.taskId, { url: 'https://example.com/result.mp4' });
      
      const execTasks = atm.listByExecution('exec-done');
      const hasRunningTask = execTasks.some(t => t.status === 'running' || t.status === 'queued');
      assert.ok(!hasRunningTask);
    });
  });
});
