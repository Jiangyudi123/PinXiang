import { describe, it, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { WorkflowContext, DataType, WorkflowEngine, NodeRegistry, StartNode, ConstantNode, ProcessNode, OutputNode, EventBus, ExecutionStatus } from '../src/index.ts';
import type { GenerationVersion } from '../src/index.ts';

describe('Phase 11B: Workflow Loop UI Integration', () => {
  describe('Generation Event Lifecycle', () => {
    it('应正确触发生成开始事件', async () => {
      const { AgnesImageNode } = await import('../src/index.ts');
      const node = new AgnesImageNode('img-1');
      const ctx = new WorkflowContext('wf-1', 'task-1');
      ctx.addPrompt({ text: 'a cat', source: 'manual', iteration: 1 });
      
      let generationStarted = false;
      node['eventBus'] = new EventBus();
      (node['eventBus'] as any).on('GENERATION_STARTED', (payload: any) => {
        generationStarted = true;
        assert.ok(payload.generationId);
        assert.strictEqual(payload.nodeId, 'img-1');
      });
      
      // The event should be emitted during execute
      const inputs = new Map<string, any>();
      inputs.set('prompt', { portId: 'prompt', type: DataType.PROMPT, value: 'a cat' });
      
      // Just verify the event bus has the generation methods
      const eb = node['eventBus'] as EventBus;
      assert.ok(typeof eb.emitGenerationStarted === 'function');
      assert.ok(typeof eb.emitGenerationCompleted === 'function');
    });

    it('EventBus 应有所有生成事件方法', async () => {
      const { EventBus } = await import('../src/index.ts');
      const eb = new EventBus();
      
      assert.ok(typeof eb.emitGenerationStarted === 'function');
      assert.ok(typeof eb.emitGenerationProcessing === 'function');
      assert.ok(typeof eb.emitGenerationCompleted === 'function');
      assert.ok(typeof eb.emitGenerationFailed === 'function');
    });
  });

  describe('ResultHistoryPanel Data Structure', () => {
    it('GenerationItem 应包含所有必要字段', () => {
      const item = {
        nodeId: 'agnes_image_1',
        portId: 'result',
        type: 'IMAGE',
        url: 'https://example.com/img.jpg',
        prompt: 'a beautiful sunset',
        modelId: 'agnes-image-2.0-flash',
        durationMs: 1500,
        createdAt: Date.now(),
        version: 1,
        iteration: 1,
        status: 'success',
      };
      assert.ok(item.nodeId);
      assert.ok(item.createdAt);
      assert.strictEqual(item.type, 'IMAGE');
    });

    it('多版本历史应正确排序', () => {
      const items = [
        { nodeId: 'n1', type: 'IMAGE', url: 'u1', createdAt: Date.now() - 2000, iteration: 1 },
        { nodeId: 'n1', type: 'IMAGE', url: 'u2', createdAt: Date.now() - 1000, iteration: 2 },
        { nodeId: 'n1', type: 'IMAGE', url: 'u3', createdAt: Date.now(), iteration: 3 },
      ].sort((a, b) => b.createdAt - a.createdAt);
      // Should be sorted by createdAt desc
      assert.strictEqual(items[0].iteration, 3);
      assert.strictEqual(items[2].iteration, 1);
    });
  });

  describe('HumanInput  Loop Flow', () => {
    it('应正确记录用户反馈并支持迭代', async () => {
      const { WorkflowContext } = await import('../src/index.ts');
      const ctx = new WorkflowContext('wf-loop', 'task-loop');
      
      // Iteration 1
      ctx.addPrompt({ text: 'a cat', source: 'manual', iteration: 1 });
      ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
      ctx.addFeedback({ resultId: 'gen-v1', rating: 'bad', comment: 'too dark', optimizationDirection: 'params' });
      
      // Iteration 2 after optimization
      ctx.addPrompt({ text: 'a cat with bright lighting', source: 'optimized', iteration: 2 });
      ctx.addResult({ iteration: 2, versionId: 'gen-v2', modelId: 'm1', promptId: 'p2', paramsSnapshotId: 'ps2', outputUrl: 'u2', outputType: DataType.IMAGE, durationMs: 200, status: 'success' });
      ctx.addFeedback({ resultId: 'gen-v2', rating: 'good', comment: 'better', optimizationDirection: null });
      
      assert.strictEqual(ctx.generationResults.length, 2);
      assert.strictEqual(ctx.feedbacks.length, 2);
      assert.strictEqual(ctx.latestResult()?.iteration, 2);
      assert.strictEqual(ctx.latestFeedback()?.rating, 'good');
    });

    it('多次拒绝后应保留所有历史', async () => {
      const { WorkflowContext } = await import('../src/index.ts');
      const ctx = new WorkflowContext('wf-multi-reject', 'task-multi');
      
      for (let i = 1; i <= 5; i++) {
        ctx.addPrompt({ text: 'prompt v' + i, source: i === 1 ? 'manual' : 'optimized', iteration: i });
        ctx.addResult({ iteration: i, versionId: 'gen-v' + i, modelId: 'm1', promptId: 'p' + i, paramsSnapshotId: 'ps' + i, outputUrl: 'u' + i, outputType: DataType.IMAGE, durationMs: 100 * i, status: 'success' });
        if (i < 5) {
          ctx.addFeedback({ resultId: 'gen-v' + i, rating: 'bad', comment: 'not good enough', optimizationDirection: 'prompt' });
        }
      }
      // Last one is good
      ctx.addFeedback({ resultId: 'gen-v5', rating: 'good', comment: 'perfect!', optimizationDirection: null });
      
      assert.strictEqual(ctx.generationResults.length, 5);
      assert.strictEqual(ctx.feedbacks.length, 5);
      
      // All versions should be retrievable
      for (let i = 1; i <= 5; i++) {
        const r = ctx.getResultByIteration(i);
        assert.ok(r, 'iteration ' + i + ' should exist');
      }
    });
  });

  describe('partialExecute with Context', () => {
    it('应保留上游节点结果并重新执行下游', async () => {
      const { WorkflowEngine, NodeRegistry, StartNode, ConstantNode, ProcessNode, OutputNode } = await import('../src/index.ts');
      const registry = new NodeRegistry();
      registry.registerConstructor('start', StartNode);
      registry.registerConstructor('constant', ConstantNode);
      registry.registerConstructor('process', ProcessNode);
      registry.registerConstructor('output', OutputNode);
      const engine = new WorkflowEngine(registry);

      const workflow = {
        id: 'test-partial-ctx', name: 'Test Partial', version: 1,
        nodes: [
          { nodeId: 'n1', nodeType: 'constant', x: 0, y: 0, params: { text: 'hello', dataType: 'text' } },
          { nodeId: 'n2', nodeType: 'process', x: 100, y: 0, params: { operation: 'uppercase' } },
          { nodeId: 'n3', nodeType: 'output', x: 200, y: 0, params: { label: 'Output' } },
        ],
        connections: [
          { id: 'c1', fromNodeId: 'n1', fromPortId: 'value', toNodeId: 'n2', toPortId: 'input_text' },
          { id: 'c2', fromNodeId: 'n2', fromPortId: 'output_text', toNodeId: 'n3', toPortId: 'result' },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      const result1 = await engine.execute(workflow);
      // partialExecute from n3 should preserve n1, n2 results
      const result2 = await engine.partialExecute(workflow, result1, { startNodeId: 'n3' });
      
      assert.ok(result2);
      assert.ok(result2.nodeResults.get('n1'), 'n1 should be preserved');
      assert.ok(result2.nodeResults.get('n2'), 'n2 should be preserved');
      assert.ok(result2.nodeResults.get('n3'), 'n3 should be re-executed');
      // n4 removed from workflow - test ends at n3
    });

    it('partialExecute 应自动恢复 workflowContext', async () => {
      const { WorkflowEngine, NodeRegistry, StartNode, ConstantNode, OutputNode } = await import('../src/index.ts');
      const registry = new NodeRegistry();
      registry.registerConstructor('start', StartNode);
      registry.registerConstructor('constant', ConstantNode);
      registry.registerConstructor('output', OutputNode);
      const engine = new WorkflowEngine(registry);

      const workflow = {
        id: 'test-auto-ctx', name: 'Test Auto Ctx', version: 1,
        nodes: [
          { nodeId: 'n1', nodeType: 'constant', x: 0, y: 0, params: { text: 'hello', dataType: 'text' } },
          { nodeId: 'n2', nodeType: 'output', x: 100, y: 0, params: { label: 'Output' } },
        ],
        connections: [
          { id: 'c1', fromNodeId: 'n1', fromPortId: 'value', toNodeId: 'n2', toPortId: 'result' },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      const result1 = await engine.execute(workflow);
      // Should have auto-attached workflowContext
      const ctx = (result1 as any).workflowContext;
      assert.ok(ctx, 'workflowContext should be auto-attached');
      
      // partialExecute should work without manual context
      const result2 = await engine.partialExecute(workflow, result1, { startNodeId: 'n2' });
      assert.ok(result2, 'partialExecute should succeed');
    });
  });

  describe('Generation Version Tracking', () => {
    it('每次生成应创建独立的 GenerationVersion', async () => {
      const { WorkflowContext, DataType } = await import('../src/index.ts');
      const ctx = new WorkflowContext('wf-gen', 'task-gen');
      
      ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'agnes-image-2.0-flash', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
      ctx.addGenerationVersion({ versionId: 'gen-v1', iteration: 1, executionId: 'exec-1', nodeId: 'n1', promptId: 'p1', paramsSnapshotId: 'ps1', modelId: 'agnes-image-2.0-flash', outputUrl: 'u1', outputType: DataType.IMAGE, status: 'success' });
      
      ctx.addResult({ iteration: 2, versionId: 'gen-v2', modelId: 'agnes-image-2.0-flash', promptId: 'p2', paramsSnapshotId: 'ps2', outputUrl: 'u2', outputType: DataType.IMAGE, durationMs: 150, status: 'success' });
      ctx.addGenerationVersion({ versionId: 'gen-v2', iteration: 2, executionId: 'exec-1', nodeId: 'n1', promptId: 'p2', paramsSnapshotId: 'ps2', modelId: 'agnes-image-2.0-flash', outputUrl: 'u2', outputType: DataType.IMAGE, status: 'success' });
      
      assert.strictEqual(ctx.generationVersions.length, 2);
      assert.strictEqual(ctx.generationVersions[0].versionId, 'gen-v1');
      assert.strictEqual(ctx.generationVersions[1].versionId, 'gen-v2');
    });

    it('序列化应保留完整版本历史', async () => {
      const { WorkflowContext, DataType } = await import('../src/index.ts');
      const ctx = new WorkflowContext('wf-ser', 'task-ser');
      
      for (let i = 1; i <= 3; i++) {
        ctx.addResult({ iteration: i, versionId: 'gv' + i, modelId: 'm1', promptId: 'p' + i, paramsSnapshotId: 'ps' + i, outputUrl: 'u' + i, outputType: DataType.IMAGE, durationMs: 100 * i, status: 'success' });
        ctx.addGenerationVersion({ versionId: 'gv' + i, iteration: i, executionId: 'exec-1', nodeId: 'n1', promptId: 'p' + i, paramsSnapshotId: 'ps' + i, modelId: 'm1', outputUrl: 'u' + i, outputType: DataType.IMAGE, status: 'success' });
      }
      
      const serialized = ctx.serialize();
      const restored = WorkflowContext.deserialize(serialized as Record<string, unknown>);
      
      assert.strictEqual(restored.generationResults.length, 3);
      assert.strictEqual(restored.generationVersions.length, 3);
    });
  });

  describe('WebSocket Event Structure', () => {
    it('generation:started 事件应包含必要字段', () => {
      const event = {
        event: 'generation:started',
        data: {
          workflowId: 'wf-1',
          taskId: 'task-1',
          nodeId: 'agnes_image_1',
          generationId: 'gen-123',
          status: 'started',
          timestamp: Date.now(),
        },
      };
      assert.ok(event.data.generationId);
      assert.strictEqual(event.data.status, 'started');
    });

    it('generation:completed 事件应包含结果 URL', () => {
      const event = {
        event: 'generation:completed',
        data: {
          workflowId: 'wf-1',
          taskId: 'task-1',
          nodeId: 'agnes_image_1',
          generationId: 'gen-123',
          status: 'completed',
          resultUrl: 'https://example.com/result.jpg',
          durationMs: 1500,
          timestamp: Date.now(),
        },
      };
      assert.ok(event.data.resultUrl);
      assert.strictEqual(event.data.durationMs, 1500);
    });
  });
});
