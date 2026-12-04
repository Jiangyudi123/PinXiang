import { describe, it, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { WorkflowContext, DataType } from '../src/index.ts';
import type { GenerationVersion } from '../src/index.ts';

describe('GenerationVersion & Iteration System', () => {
  let ctx: WorkflowContext;
  beforeEach(() => { ctx = new WorkflowContext('test-wf-1', 'test-task-1'); });

  it('应初始化为空状态', () => {
    assert.strictEqual(ctx.generationResults.length, 0);
    assert.strictEqual(ctx.generationVersions.length, 0);
  });

  it('应添加生成结果并自动设置 iteration', () => {
    const result = ctx.addResult({
      iteration: 1, versionId: 'gen-v1', modelId: 'agnes-image-2.0-flash',
      promptId: 'prompt-1', paramsSnapshotId: 'params-1',
      outputUrl: 'https://example.com/img1.jpg', outputType: DataType.IMAGE,
      durationMs: 1500, status: 'success',
    });
    assert.ok(result.id);
    assert.strictEqual(result.iteration, 1);
    assert.strictEqual(result.versionId, 'gen-v1');
    assert.strictEqual(ctx.generationResults.length, 1);
  });

  it('应添加生成版本详情', () => {
    const version = ctx.addGenerationVersion({
      versionId: 'gen-v1', iteration: 1, executionId: 'exec-1',
      nodeId: 'agnes_image_1', promptId: 'prompt-1', paramsSnapshotId: 'params-1',
      modelId: 'agnes-image-2.0-flash', outputUrl: 'https://example.com/img1.jpg',
      outputType: DataType.IMAGE, status: 'success',
    });
    assert.ok(version.id);
    assert.strictEqual(version.versionId, 'gen-v1');
    assert.strictEqual(ctx.generationVersions.length, 1);
  });

  it('应支持多迭代生成', () => {
    ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
    ctx.addResult({ iteration: 2, versionId: 'gen-v2', modelId: 'm1', promptId: 'p2', paramsSnapshotId: 'ps2', outputUrl: 'u2', outputType: DataType.IMAGE, durationMs: 200, status: 'success' });
    assert.strictEqual(ctx.generationResults.length, 2);
    assert.strictEqual(ctx.latestResult()?.iteration, 2);
  });

  it('应通过 iteration 查询历史', () => {
    ctx.addPrompt({ text: 'prompt v1', source: 'manual', iteration: 1 });
    ctx.addPrompt({ text: 'prompt v2', source: 'optimized', iteration: 2 });
    ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
    ctx.addResult({ iteration: 2, versionId: 'gen-v2', modelId: 'm1', promptId: 'p2', paramsSnapshotId: 'ps2', outputUrl: 'u2', outputType: DataType.IMAGE, durationMs: 200, status: 'success' });
    ctx.addGenerationVersion({ versionId: 'gen-v1', iteration: 1, executionId: 'exec-1', nodeId: 'n1', promptId: 'p1', paramsSnapshotId: 'ps1', modelId: 'm1', outputUrl: 'u1', outputType: DataType.IMAGE, status: 'success' });
    ctx.addGenerationVersion({ versionId: 'gen-v2', iteration: 2, executionId: 'exec-1', nodeId: 'n1', promptId: 'p2', paramsSnapshotId: 'ps2', modelId: 'm1', outputUrl: 'u2', outputType: DataType.IMAGE, status: 'success' });

    const p1 = ctx.getPromptByIteration(1);
    const r1 = ctx.getResultByIteration(1);
    const v1 = ctx.getVersion('gen-v1');
    assert.ok(p1);
    assert.ok(r1);
    assert.ok(v1, 'v1 should exist');
    assert.strictEqual(r1?.iteration, 1);
    assert.strictEqual(v1?.versionId, 'gen-v1');
  });

  it('应记录 Prompt 历史', () => {
    ctx.addPrompt({ text: 'a beautiful sunset', source: 'manual', iteration: 1 });
    ctx.addPrompt({ text: 'a beautiful sunset with golden light', source: 'optimized', iteration: 2, feedback: 'bad' });
    assert.strictEqual(ctx.promptHistory.length, 2);
    assert.strictEqual(ctx.latestPrompt()?.iteration, 2);
  });

  it('应记录参数快照', () => {
    ctx.addParams({ iteration: 1, modelId: 'm1', params: { size: '1024x1024' } });
    ctx.addParams({ iteration: 2, modelId: 'm1', params: { size: '1344x768', detail: 'high' } });
    assert.strictEqual(ctx.paramsHistory.length, 2);
    assert.deepStrictEqual(ctx.latestParams()?.params, { size: '1344x768', detail: 'high' });
  });

  it('应记录用户反馈', () => {
    const fb = ctx.addFeedback({ resultId: 'gen-v1', rating: 'bad', comment: 'too dark', optimizationDirection: 'params' });
    assert.ok(fb.id);
    assert.strictEqual(fb.rating, 'bad');
  });

  it('serialize/deserialize 应保留 generation 数据', () => {
    ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
    ctx.addResult({ iteration: 2, versionId: 'gen-v2', modelId: 'm1', promptId: 'p2', paramsSnapshotId: 'ps2', outputUrl: 'u2', outputType: DataType.IMAGE, durationMs: 200, status: 'success' });
    ctx.addGenerationVersion({ versionId: 'gen-v1', iteration: 1, executionId: 'exec-1', nodeId: 'n1', promptId: 'p1', paramsSnapshotId: 'ps1', modelId: 'm1', outputUrl: 'u1', outputType: DataType.IMAGE, status: 'success' });
    ctx.addGenerationVersion({ versionId: 'gen-v2', iteration: 2, executionId: 'exec-1', nodeId: 'n1', promptId: 'p2', paramsSnapshotId: 'ps2', modelId: 'm1', outputUrl: 'u2', outputType: DataType.IMAGE, status: 'success' });
    const serialized = ctx.serialize();
    assert.strictEqual((serialized.generationResults as any[]).length, 2);
    assert.strictEqual((serialized.generationVersions as any[]).length, 2);
    const restored = WorkflowContext.deserialize(serialized as Record<string, unknown>);
    assert.strictEqual(restored.generationResults.length, 2);
    assert.strictEqual(restored.generationVersions.length, 2);
  });

  it('generation 不应被新结果覆盖', () => {
    ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
    ctx.addResult({ iteration: 2, versionId: 'gen-v2', modelId: 'm1', promptId: 'p2', paramsSnapshotId: 'ps2', outputUrl: 'u2', outputType: DataType.VIDEO, durationMs: 5000, status: 'success' });
    assert.strictEqual(ctx.generationResults.length, 2);
    const oldResult = ctx.getResultByIteration(1);
    assert.ok(oldResult);
    assert.strictEqual(oldResult?.outputType, DataType.IMAGE);
  });
});

describe('OptimizationNode', () => {
  it('应有正确的 DEFINITION', async () => {
    const { OptimizationNode } = await import('../src/index.ts');
    assert.strictEqual(OptimizationNode.DEFINITION.nodeId, 'optimization');
    assert.strictEqual(OptimizationNode.DEFINITION.label, '优化调整');
    assert.ok(OptimizationNode.DEFINITION.inputs);
    assert.ok(OptimizationNode.DEFINITION.outputs);
  });

  it('应输出修改后的 prompt 和 params', async () => {
    const { OptimizationNode } = await import('../src/index.ts');
    const node = new OptimizationNode('opt-1');
    const ctx = new WorkflowContext('wf-opt', 'task-opt');
    ctx.addPrompt({ text: 'a cat', source: 'manual', iteration: 1 });
    ctx.addParams({ iteration: 1, modelId: 'test', params: { size: '1024x1024' } });
    // Add a generation result so next iteration = 2
    ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });

    const inputs = new Map<string, any>();
    inputs.set('prompt', { portId: 'prompt', type: DataType.PROMPT, value: 'a cat' });
    inputs.set('params', { portId: 'params', type: DataType.PARAMS, value: { size: '1024x1024' } });
    inputs.set('feedback', { portId: 'feedback', type: DataType.TEXT, value: 'more detailed' });

    const results = await node.execute({ params: {}, inputs, context: ctx });
    const newPrompt = results.get('new_prompt')!.value as string;
    assert.ok(newPrompt.includes('more detailed'));
    const iteration = results.get('iteration')!.value as number;
    assert.strictEqual(iteration, 2, 'iteration should be 2 after first generation');
  });

  it('无反馈时应直接传递当前值', async () => {
    const { OptimizationNode } = await import('../src/index.ts');
    const node = new OptimizationNode('opt-2');
    const ctx = new WorkflowContext('wf-opt2', 'task-opt2');
    ctx.addPrompt({ text: 'original prompt', source: 'manual', iteration: 1 });
    const inputs = new Map<string, any>();
    inputs.set('prompt', { portId: 'prompt', type: DataType.PROMPT, value: 'original prompt' });
    inputs.set('params', { portId: 'params', type: DataType.PARAMS, value: {} });
    const results = await node.execute({ params: {}, inputs, context: ctx });
    assert.strictEqual(results.get('new_prompt')!.value, 'original prompt');
    assert.strictEqual(results.get('approved')!.value, true);
  });
});

describe('Partial Execution', () => {
  it('应支持从指定节点开始重执行', async () => {
    const { WorkflowEngine, NodeRegistry, ConstantNode, ProcessNode, OutputNode, WorkflowContext } = await import('../src/index.ts');
    const registry = new NodeRegistry();
    registry.registerConstructor('constant', ConstantNode);
    registry.registerConstructor('process', ProcessNode);
    registry.registerConstructor('output', OutputNode);
    const engine = new WorkflowEngine(registry);

    const workflow = {
      id: 'test-wf-partial', name: 'Test', version: 1,
      nodes: [
        { nodeId: 'n1', nodeType: 'constant', x: 0, y: 0, params: { text: 'hello', dataType: 'text' } },
        { nodeId: 'n2', nodeType: 'process', x: 100, y: 0, params: { operation: 'uppercase' } },
        { nodeId: 'n3', nodeType: 'output', x: 200, y: 0, params: { label: '最终结果' } },
      ],
      connections: [
        { id: 'c1', fromNodeId: 'n1', fromPortId: 'value', toNodeId: 'n2', toPortId: 'input_text' },
        { id: 'c2', fromNodeId: 'n2', fromPortId: 'output_text', toNodeId: 'n3', toPortId: 'result' },
      ],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const result1 = await engine.execute(workflow);
    // partialExecute should work regardless of first execution result
    (result1 as any).workflowContext = new WorkflowContext('test-wf-partial', 'task-partial');
    const partialResult = await engine.partialExecute(workflow, result1, { startNodeId: 'n2', clearDownstream: true });
    assert.ok(partialResult !== null);
    assert.ok(partialResult.workflowState !== null);
  });
});

describe('Generation Version Data Structure', () => {
  it('GenerationVersion 应包含所有必要字段', () => {
    const v: GenerationVersion = {
      id: 'test-1', versionId: 'gen-v1', iteration: 1, executionId: 'exec-1',
      nodeId: 'agnes_image_1', promptId: 'prompt-1', paramsSnapshotId: 'params-1',
      modelId: 'agnes-image-2.0-flash', outputUrl: 'https://example.com/img.jpg',
      outputType: DataType.IMAGE, status: 'success', createdAt: Date.now(),
    };
    assert.strictEqual(v.iteration, 1);
    assert.strictEqual(v.modelId, 'agnes-image-2.0-flash');
  });

  it('GenerationResult 应包含 versionId 引用', () => {
    const ctx = new WorkflowContext('wf', 'task');
    const r = ctx.addResult({ iteration: 1, versionId: 'gen-v1', modelId: 'm1', promptId: 'p1', paramsSnapshotId: 'ps1', outputUrl: 'u1', outputType: DataType.IMAGE, durationMs: 100, status: 'success' });
    assert.ok(r.versionId);
    assert.strictEqual(r.iteration, 1);
  });
});
