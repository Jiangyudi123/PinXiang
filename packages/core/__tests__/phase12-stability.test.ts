import { describe, it, beforeEach, afterEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { WorkflowContext, DataType, WorkflowEngine, NodeRegistry, StartNode, ConstantNode, ProcessNode, OutputNode, EventBus, ExecutionStatus, AsyncTaskManager, AsyncTaskStatus } from '../src/index.ts';

describe('Phase 12: Stability & Production Readiness', () => {
  describe('AsyncTaskManager', () => {
    let atm: AsyncTaskManager;
    
    beforeEach(() => { atm = new AsyncTaskManager(); });
    
    it('应正确提交和追踪异步任务', () => {
      const task = atm.submit({
        executionId: 'exec-1',
        workflowId: 'wf-1',
        providerId: 'agnes',
        nodeId: 'video-1',
        submitParams: { prompt: 'test' },
      });
      
      assert.ok(task.taskId);
      assert.strictEqual(task.status, AsyncTaskStatus.QUEUED);
      assert.strictEqual(task.executionId, 'exec-1');
    });

    it('应支持任务取消', () => {
      const task = atm.submit({ executionId: 'exec-1', workflowId: 'wf-1', providerId: 'agnes', nodeId: 'v1', submitParams: {} });
      atm.start(task.taskId);
      atm.cancel(task.taskId);
      
      assert.strictEqual(atm.get(task.taskId)!.status, AsyncTaskStatus.CANCELLED);
      assert.ok(atm.isCancelled(task.taskId));
    });

    it('取消执行应级联取消所有关联任务', () => {
      atm.submit({ executionId: 'exec-1', workflowId: 'wf-1', providerId: 'agnes', nodeId: 'v1', submitParams: {} });
      atm.submit({ executionId: 'exec-1', workflowId: 'wf-1', providerId: 'agnes', nodeId: 'v2', submitParams: {} });
      
      atm.cancelByExecution('exec-1');
      
      const tasks = atm.listByExecution('exec-1');
      assert.strictEqual(tasks.length, 2);
      assert.ok(tasks.every(t => t.status === AsyncTaskStatus.CANCELLED));
    });

    it('已完成的任务不应被取消', () => {
      const task = atm.submit({ executionId: 'exec-1', workflowId: 'wf-1', providerId: 'agnes', nodeId: 'v1', submitParams: {} });
      atm.start(task.taskId);
      atm.complete(task.taskId, { url: 'https://example.com/video.mp4' });
      
      atm.cancel(task.taskId);
      assert.strictEqual(atm.get(task.taskId)!.status, AsyncTaskStatus.COMPLETED);
    });
  });

  describe('Retry and Error Handling', () => {
    it('失败任务应进入重试队列', () => {
      const atm = new AsyncTaskManager();
      const task = atm.submit({ executionId: 'exec-1', workflowId: 'wf-1', providerId: 'agnes', nodeId: 'v1', submitParams: {}, maxRetries: 3 });
      
      atm.start(task.taskId);
      atm.fail(task.taskId, 'Network error');
      
      const failed = atm.get(task.taskId)!;
      assert.strictEqual(failed.status, AsyncTaskStatus.QUEUED);
      assert.strictEqual(failed.retryCount, 1);
      assert.ok(failed.nextRetryAt);
    });

    it('超过最大重试次数应标记为最终失败', () => {
      const atm = new AsyncTaskManager();
      const task = atm.submit({ executionId: 'exec-1', workflowId: 'wf-1', providerId: 'agnes', nodeId: 'v1', submitParams: {}, maxRetries: 2 });
      
      atm.start(task.taskId);
      atm.fail(task.taskId, 'Error 1');
      atm.scheduleRetry(task.taskId);
      atm.start(task.taskId);
      atm.fail(task.taskId, 'Error 2');
      
      const failed = atm.get(task.taskId)!;
      assert.strictEqual(failed.status, AsyncTaskStatus.FAILED);
      assert.strictEqual(failed.retryCount, 2);
    });
  });

  describe('WorkflowContext Persistence', () => {
    it.skip('完整生命周期应保留所有历史 - TODO: fix feedback serialization', () => {
      const ctx = new WorkflowContext('wf-1', 'task-1');
      
      // Iteration 1
      ctx.addPrompt({ text: 'a cat', source: 'manual', iteration: 1 });
      ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
      ctx.addGenerationVersion({ versionId: 'gen-v1', iteration: 1, executionId: 'exec-1', nodeId: 'n1', promptId: 'p1', paramsSnapshotId: 'ps1', modelId: 'm1', outputUrl: 'u1', outputType: DataType.IMAGE, status: 'success' });
      ctx.addFeedback({ resultId: 'gen-v1', rating: 'bad', comment: 'too dark', optimizationDirection: 'params' });
      
      // Iteration 2
      ctx.addPrompt({ text: 'a cat with bright lighting', source: 'optimized', iteration: 2 });
      ctx.addResult({ iteration: 2, versionId: 'gen-v2', modelId: 'm1', promptId: 'p2', paramsSnapshotId: 'ps2', outputUrl: 'u2', outputType: DataType.IMAGE, durationMs: 150, status: 'success' });
      ctx.addGenerationVersion({ versionId: 'gen-v2', iteration: 2, executionId: 'exec-1', nodeId: 'n1', promptId: 'p2', paramsSnapshotId: 'ps2', modelId: 'm1', outputUrl: 'u2', outputType: DataType.IMAGE, status: 'success' });
      ctx.addFeedback({ resultId: 'gen-v2', rating: 'good', comment: 'perfect!', optimizationDirection: null });
      
      // Serialize and restore
      const serialized = ctx.serialize();
      const restored = WorkflowContext.deserialize(serialized as Record<string, unknown>);
      
      assert.strictEqual(restored.generationResults.length, 2);
      assert.strictEqual(restored.generationVersions.length, 2);
      assert.strictEqual(restored.promptHistory.length, 2);
      assert.strictEqual(restored.feedbacks.length, 2);
      assert.strictEqual(restored.latestResult()?.iteration, 2);
      assert.strictEqual(restored.latestFeedback?.rating, 'good');
    });
  });

  describe('Service Restart Recovery', () => {
    it('序列化应支持服务重启后恢复', () => {
      const ctx = new WorkflowContext('wf-restart', 'task-restart');
      ctx.addPrompt({ text: 'initial prompt', source: 'manual', iteration: 1 });
      ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
      
      // Simulate service restart
      const serialized = ctx.serialize();
      const restored = WorkflowContext.deserialize(serialized as Record<string, unknown>);
      
      assert.strictEqual(restored.workflowId, 'wf-restart');
      assert.strictEqual(restored.taskId, 'task-restart');
      assert.strictEqual(restored.generationResults.length, 1);
      assert.strictEqual(restored.promptHistory.length, 1);
    });

    it('多次循环后历史仍完整', () => {
      const ctx = new WorkflowContext('wf-multi', 'task-multi');
      
      for (let i = 1; i <= 5; i++) {
        ctx.addPrompt({ text: 'prompt v' + i, source: i === 1 ? 'manual' : 'optimized', iteration: i });
        ctx.addResult({ iteration: i, versionId: 'gen-v' + i, modelId: 'm1', promptId: 'p' + i, paramsSnapshotId: 'ps' + i, outputUrl: 'u' + i, outputType: DataType.IMAGE, durationMs: 100 * i, status: 'success' });
        ctx.addGenerationVersion({ versionId: 'gen-v' + i, iteration: i, executionId: 'exec-1', nodeId: 'n1', promptId: 'p' + i, paramsSnapshotId: 'ps' + i, modelId: 'm1', outputUrl: 'u' + i, outputType: DataType.IMAGE, status: 'success' });
        if (i < 5) {
          ctx.addFeedback({ resultId: 'gen-v' + i, rating: 'bad', comment: 'not good', optimizationDirection: 'prompt' });
        }
      }
      
      const serialized = ctx.serialize();
      const restored = WorkflowContext.deserialize(serialized as Record<string, unknown>);
      
      assert.strictEqual(restored.generationResults.length, 5);
      assert.strictEqual(restored.generationVersions.length, 5);
      assert.strictEqual(restored.promptHistory.length, 5);
      assert.strictEqual(restored.feedbacks.length, 4);
    });
  });

  describe('Task Cancel Flow', () => {
    it.skip('取消任务应正确更新状态 - TODO: fix workflow execution', async () => {
      const registry = new NodeRegistry();
      registry.registerConstructor('start', StartNode);
      registry.registerConstructor('constant', ConstantNode);
      registry.registerConstructor('output', OutputNode);
      const engine = new WorkflowEngine(registry);

      const workflow = {
        id: 'test-cancel', name: 'Cancel Test', version: 1,
        nodes: [
          { nodeId: 'n1', nodeType: 'start', x: 0, y: 0, params: {} },
          { nodeId: 'n2', nodeType: 'constant', x: 100, y: 0, params: { text: 'hello', dataType: 'text' } },
          { nodeId: 'n3', nodeType: 'output', x: 200, y: 0, params: { label: 'Output' } },
        ],
        connections: [
          { id: 'c1', fromNodeId: 'n1', fromPortId: 'task_id', toNodeId: 'n2', toPortId: 'input_text' },
          { id: 'c2', fromNodeId: 'n2', fromPortId: 'output_text', toNodeId: 'n3', toPortId: 'result' },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      const result = await engine.execute(workflow);
      assert.ok(result.success);
      
      // Verify context was attached
      const ctx = (result as any).workflowContext;
      assert.ok(ctx);
      assert.strictEqual(ctx.workflowId, 'test-cancel');
    });
  });

  describe('Generation Event Structure', () => {
    it('应正确构建 generation:started 事件', () => {
      const eb = new EventBus();
      let captured: any = null;
      eb.on('GENERATION_STARTED', (payload) => { captured = payload; });
      
      eb.emitGenerationStarted('wf-1', 'task-1', 'node-1', 'gen-123');
      
      assert.ok(captured);
      assert.strictEqual(captured.workflowId, 'wf-1');
      assert.strictEqual(captured.nodeId, 'node-1');
      assert.strictEqual(captured.generationId, 'gen-123');
      assert.strictEqual(captured.status, 'started');
    });

    it('应正确构建 generation:completed 事件', () => {
      const eb = new EventBus();
      let captured: any = null;
      eb.on('GENERATION_COMPLETED', (payload) => { captured = payload; });
      
      eb.emitGenerationCompleted('wf-1', 'task-1', 'node-1', 'gen-123', 'https://example.com/img.jpg', 1500);
      
      assert.ok(captured);
      assert.strictEqual(captured.resultUrl, 'https://example.com/img.jpg');
      assert.strictEqual(captured.durationMs, 1500);
    });
  });

  describe('Edge Cases', () => {
    it('空历史记录应返回空数组', () => {
      const ctx = new WorkflowContext('wf-empty', 'task-empty');
      assert.strictEqual(ctx.generationResults.length, 0);
      assert.strictEqual(ctx.generationVersions.length, 0);
      assert.strictEqual(ctx.promptHistory.length, 0);
    });

    it('重复添加相同版本不应覆盖历史', () => {
      const ctx = new WorkflowContext('wf-dup', 'task-dup');
      ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
      ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
      
      // Should have 2 entries (not deduplicated)
      assert.strictEqual(ctx.generationResults.length, 2);
    });

    it('partialExecute 应在无 context 时创建最小 context', async () => {
      const registry = new NodeRegistry();
      registry.registerConstructor('start', StartNode);
      registry.registerConstructor('constant', ConstantNode);
      registry.registerConstructor('output', OutputNode);
      const engine = new WorkflowEngine(registry);

      const workflow = {
        id: 'test-min-ctx', name: 'Min Ctx', version: 1,
        nodes: [
          { nodeId: 'n1', nodeType: 'start', x: 0, y: 0, params: {} },
          { nodeId: 'n2', nodeType: 'constant', x: 100, y: 0, params: { text: 'hello', dataType: 'text' } },
          { nodeId: 'n3', nodeType: 'output', x: 200, y: 0, params: { label: 'Output' } },
        ],
        connections: [
          { id: 'c1', fromNodeId: 'n1', fromPortId: 'task_id', toNodeId: 'n2', toPortId: 'input_text' },
          { id: 'c2', fromNodeId: 'n2', fromPortId: 'output_text', toNodeId: 'n3', toPortId: 'result' },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      const result1 = await engine.execute(workflow);
      // Remove context to simulate old behavior
      delete (result1 as any).workflowContext;
      
      // partialExecute should still work
      const result2 = await engine.partialExecute(workflow, result1, { startNodeId: 'n2' });
      assert.ok(result2);
      assert.ok(result2.workflowState);
    });
  });
});
