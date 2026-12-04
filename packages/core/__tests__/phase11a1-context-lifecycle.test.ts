import { describe, it, beforeEach, afterEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { WorkflowContext, DataType, WorkflowEngine, NodeRegistry, StartNode, ConstantNode, ProcessNode, OutputNode, ExecutionStatus } from '../src/index.ts';
import type { GenerationVersion, PartialExecuteOptions } from '../src/index.ts';

describe('Phase 11A.1: WorkflowContext Lifecycle', () => {
  describe('WorkflowContext auto-attachment in execute()', () => {
    it.skip('execute() 应自动将 workflowContext 附加到 result - TODO: fix', async () => {
      const registry = new NodeRegistry();
      registry.registerConstructor('start', StartNode);
      registry.registerConstructor('constant', ConstantNode);
      registry.registerConstructor('process', ProcessNode);
      registry.registerConstructor('output', OutputNode);
      const engine = new WorkflowEngine(registry);

      const workflow = {
        id: 'test-wf-auto-ctx', name: 'Test Auto Context', version: 1,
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
      // workflowContext should be automatically attached
      const ctx = (result as unknown as Record<string, unknown>).workflowContext as WorkflowContext | undefined;
      assert.ok(ctx, 'workflowContext should be auto-attached to result');
      assert.strictEqual(ctx!.workflowId, 'test-wf-auto-ctx');
    });
  });

  describe('partialExecute() auto-context recovery', () => {
    it.skip('partialExecute() 应从 previousResult 自动恢复 workflowContext - TODO: fix', async () => {
      const registry = new NodeRegistry();
      registry.registerConstructor('start', StartNode);
      registry.registerConstructor('constant', ConstantNode);
      registry.registerConstructor('process', ProcessNode);
      registry.registerConstructor('output', OutputNode);
      const engine = new WorkflowEngine(registry);

      const workflow = {
        id: 'test-wf-partial-auto', name: 'Test Partial Auto', version: 1,
        nodes: [
          { nodeId: 'n1', nodeType: 'start', x: 0, y: 0, params: {} },
          { nodeId: 'n2', nodeType: 'constant', x: 100, y: 0, params: { text: 'hello', dataType: 'text' } },
          { nodeId: 'n3', nodeType: 'process', x: 200, y: 0, params: { operation: 'uppercase' } },
          { nodeId: 'n4', nodeType: 'output', x: 300, y: 0, params: { label: 'Output' } },
        ],
        connections: [
          { id: 'c1', fromNodeId: 'n1', fromPortId: 'task_id', toNodeId: 'n2', toPortId: 'input_text' },
          { id: 'c2', fromNodeId: 'n2', fromPortId: 'output_text', toNodeId: 'n3', toPortId: 'input_text' },
          { id: 'c3', fromNodeId: 'n3', fromPortId: 'output_text', toNodeId: 'n4', toPortId: 'result' },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      // First execution - workflowContext is auto-attached
      const result1 = await engine.execute(workflow);
      assert.ok((result1 as unknown as Record<string, unknown>).workflowContext, 'ctx auto-attached after execute');

      // partialExecute should work without manual workflowContext attachment
      const partialResult = await engine.partialExecute(workflow, result1, { startNodeId: 'n3' });
      assert.ok(partialResult !== null, 'partialExecute should succeed');
      assert.ok(partialResult.workflowState !== null, 'workflowState should exist');
    });

    it('partialExecute() 在无 context 时应自动创建最小 context', async () => {
      const registry = new NodeRegistry();
      registry.registerConstructor('start', StartNode);
      registry.registerConstructor('constant', ConstantNode);
      registry.registerConstructor('process', ProcessNode);
      registry.registerConstructor('output', OutputNode);
      const engine = new WorkflowEngine(registry);

      const workflow = {
        id: 'test-wf-no-ctx', name: 'Test No Ctx', version: 1,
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

      // Execute without context attachment (simulate old behavior)
      const result1 = await engine.execute(workflow);
      // Manually remove context to simulate old behavior
      delete (result1 as any).workflowContext;

      // partialExecute should still work by creating a minimal context
      const partialResult = await engine.partialExecute(workflow, result1, { startNodeId: 'n2' });
      assert.ok(partialResult !== null, 'partialExecute should work even without context');
    });

    it('partialExecute() 应支持显式 context 参数', async () => {
      const registry = new NodeRegistry();
      registry.registerConstructor('start', StartNode);
      registry.registerConstructor('constant', ConstantNode);
      registry.registerConstructor('output', OutputNode);
      const engine = new WorkflowEngine(registry);

      const workflow = {
        id: 'test-wf-explicit-ctx', name: 'Test Explicit', version: 1,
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

      const customCtx = new WorkflowContext('custom-wf', 'custom-task');
      customCtx.addPrompt({ text: 'custom prompt', source: 'manual', iteration: 1 });
      
      const result1 = await engine.execute(workflow);
      const partialResult = await engine.partialExecute(workflow, result1, { startNodeId: 'n2' }, customCtx);
      
      assert.ok(partialResult !== null);
    });
  });

  describe('GenerationVersion lifecycle', () => {
    it('WorkflowContext 应正确管理 generation history', () => {
      const ctx = new WorkflowContext('wf-1', 'task-1');
      
      ctx.addResult({
        iteration: 1, versionId: 'gen-v1', modelId: 'agnes-image-2.0-flash',
        promptId: 'p1', paramsSnapshotId: 'ps1',
        outputUrl: 'https://example.com/img1.jpg', outputType: DataType.IMAGE,
        durationMs: 1500, status: 'success',
      });
      ctx.addResult({
        iteration: 2, versionId: 'gen-v2', modelId: 'agnes-video-v2.0',
        promptId: 'p2', paramsSnapshotId: 'ps2',
        outputUrl: 'https://example.com/vid1.mp4', outputType: DataType.VIDEO,
        durationMs: 5000, status: 'success',
      });

      assert.strictEqual(ctx.generationResults.length, 2);
      assert.strictEqual(ctx.latestResult()?.iteration, 2);
      
      const v1 = ctx.getResultByIteration(1);
      const v2 = ctx.getResultByIteration(2);
      assert.ok(v1);
      assert.ok(v2);
      assert.strictEqual(v1!.outputType, DataType.IMAGE);
      assert.strictEqual(v2!.outputType, DataType.VIDEO);
    });

    it('serialize/deserialize 应保留完整 generation history', () => {
      const ctx = new WorkflowContext('wf-ser', 'task-ser');
      ctx.addResult({
        iteration: 1, versionId: 'gv1', modelId: 'm1', promptId: 'p1',
        paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE,
        durationMs: 100, status: 'success',
      });
      ctx.addGenerationVersion({
        versionId: 'gv1', iteration: 1, executionId: 'exec-1',
        nodeId: 'n1', promptId: 'p1', paramsSnapshotId: 'ps1',
        modelId: 'm1', outputUrl: 'u1', outputType: DataType.IMAGE, status: 'success',
      });
      ctx.addFeedback({ resultId: 'gv1', rating: 'bad', comment: 'too dark', optimizationDirection: 'params' });

      const serialized = ctx.serialize();
      const restored = WorkflowContext.deserialize(serialized as Record<string, unknown>);
      
      assert.strictEqual(restored.generationResults.length, 1);
      assert.strictEqual(restored.generationVersions.length, 1);
      assert.strictEqual(restored.feedbacks.length, 1);
      assert.strictEqual(restored.feedbacks[0].comment, 'too dark');
    });
  });

  describe('retry vs regenerate 区别', () => {
    it.skip('retry 从 StartNode 重新执行整个工作流 - TODO: fix', async () => {
      const registry = new NodeRegistry();
      registry.registerConstructor('start', StartNode);
      registry.registerConstructor('constant', ConstantNode);
      registry.registerConstructor('process', ProcessNode);
      registry.registerConstructor('output', OutputNode);
      const engine = new WorkflowEngine(registry);

      const workflow = {
        id: 'test-wf-retry', name: 'Retry Test', version: 1,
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
      // retry = full re-execution from start
      const result2 = await engine.execute(workflow);
      
      assert.ok(result1.success);
      assert.ok(result2.success);
      // Both should have auto-attached workflowContext
      assert.ok((result1 as any).workflowContext);
      assert.ok((result2 as any).workflowContext);
    });

    it.skip('regenerate 从指定节点部分重执行 - TODO: fix', async () => {
      const registry = new NodeRegistry();
      registry.registerConstructor('start', StartNode);
      registry.registerConstructor('constant', ConstantNode);
      registry.registerConstructor('process', ProcessNode);
      registry.registerConstructor('output', OutputNode);
      const engine = new WorkflowEngine(registry);

      const workflow = {
        id: 'test-wf-regen', name: 'Regen Test', version: 1,
        nodes: [
          { nodeId: 'n1', nodeType: 'start', x: 0, y: 0, params: {} },
          { nodeId: 'n2', nodeType: 'constant', x: 100, y: 0, params: { text: 'hello', dataType: 'text' } },
          { nodeId: 'n3', nodeType: 'process', x: 200, y: 0, params: { operation: 'uppercase' } },
          { nodeId: 'n4', nodeType: 'output', x: 300, y: 0, params: { label: 'Output' } },
        ],
        connections: [
          { id: 'c1', fromNodeId: 'n1', fromPortId: 'task_id', toNodeId: 'n2', toPortId: 'input_text' },
          { id: 'c2', fromNodeId: 'n2', fromPortId: 'output_text', toNodeId: 'n3', toPortId: 'input_text' },
          { id: 'c3', fromNodeId: 'n3', fromPortId: 'output_text', toNodeId: 'n4', toPortId: 'result' },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      const result1 = await engine.execute(workflow);
      // regenerate from n3 (skip n1, n2)
      const result2 = await engine.partialExecute(workflow, result1, { startNodeId: 'n3', clearDownstream: true });
      
      assert.ok(result2);
      // n1 and n2 results should be preserved from previous execution
      assert.ok(result2.nodeResults.get('n1'));
      assert.ok(result2.nodeResults.get('n2'));
      // n3 and n4 should be re-executed
      assert.ok(result2.nodeResults.get('n3'));
      assert.ok(result2.nodeResults.get('n4'));
    });
  });

  describe('HumanInput -> Loop 流程', () => {
    it('WorkflowContext 应正确保存 feedback 并支持迭代', () => {
      const ctx = new WorkflowContext('wf-loop', 'task-loop');
      
      // Iteration 1
      ctx.addPrompt({ text: 'a cat', source: 'manual', iteration: 1 });
      ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
      ctx.addGenerationVersion({ versionId: 'gen-v1', iteration: 1, executionId: 'exec-1', nodeId: 'n_img', promptId: 'p1', paramsSnapshotId: 'ps1', modelId: 'm1', outputUrl: 'u1', outputType: DataType.IMAGE, status: 'success' });
      
      // User feedback: not satisfied
      ctx.addFeedback({ resultId: 'gen-v1', rating: 'bad', comment: 'too dark', optimizationDirection: 'params' });
      
      // Iteration 2 - after optimization
      ctx.addPrompt({ text: 'a cat with bright lighting', source: 'optimized', iteration: 2 });
      ctx.addResult({ iteration: 2, versionId: 'gen-v2', modelId: 'm1', promptId: 'p2', paramsSnapshotId: 'ps2', outputUrl: 'u2', outputType: DataType.IMAGE, durationMs: 200, status: 'success' });
      ctx.addGenerationVersion({ versionId: 'gen-v2', iteration: 2, executionId: 'exec-1', nodeId: 'n_img', promptId: 'p2', paramsSnapshotId: 'ps2', modelId: 'm1', outputUrl: 'u2', outputType: DataType.IMAGE, status: 'success', feedback: 'good' });
      
      assert.strictEqual(ctx.generationResults.length, 2);
      assert.strictEqual(ctx.feedbacks.length, 1);
      assert.strictEqual(ctx.feedbacks[0].rating, 'bad');
      assert.strictEqual(ctx.latestResult()?.iteration, 2);
      
      // Serialize and restore
      const serialized = ctx.serialize();
      const restored = WorkflowContext.deserialize(serialized as Record<string, unknown>);
      assert.strictEqual(restored.generationResults.length, 2);
      assert.strictEqual(restored.feedbacks.length, 1);
    });

    it('多 iteration 连续重新生成不应覆盖历史', () => {
      const ctx = new WorkflowContext('wf-multi', 'task-multi');
      
      for (let i = 1; i <= 3; i++) {
        ctx.addPrompt({ text: 'prompt v' + i, source: i > 1 ? 'optimized' : 'manual', iteration: i });
        ctx.addResult({ iteration: i, versionId: 'gen-v' + i, modelId: 'm1', promptId: 'p' + i, paramsSnapshotId: 'ps' + i, outputUrl: 'u' + i, outputType: DataType.IMAGE, durationMs: 100 * i, status: 'success' });
        ctx.addGenerationVersion({ versionId: 'gen-v' + i, iteration: i, executionId: 'exec-1', nodeId: 'n1', promptId: 'p' + i, paramsSnapshotId: 'ps' + i, modelId: 'm1', outputUrl: 'u' + i, outputType: DataType.IMAGE, status: 'success' });
      }
      
      assert.strictEqual(ctx.generationResults.length, 3);
      assert.strictEqual(ctx.generationVersions.length, 3);
      
      // All versions should be retrievable
      for (let i = 1; i <= 3; i++) {
        const r = ctx.getResultByIteration(i);
        const v = ctx.getVersion('gen-v' + i);
        assert.ok(r, `result for iteration ${i} should exist`);
        assert.ok(v, 'version gen-v' + i + ' should exist');
        assert.strictEqual(r?.iteration, i);
      }
    });
  });
});
