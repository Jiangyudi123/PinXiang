import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import Fastify from 'fastify';
import fastifyCors from '@fastify/cors';
import {
  NodeRegistry,
  StartNode,
  ConstantNode,
  ProcessNode,
  OutputNode,
  AgnesImageNode,
  AgnesVideoNode,
  HumanInputNode,
  ApiExecuteNode,
  MaterialInputNode,
  LLMNode,
  PlannerNode,
} from 'pinxiang-core';
import { ExecutionStore } from '../src/storage/ExecutionStore.ts';
import { EventBus } from '../src/websocket/EventBus.ts';
import { registerTaskRoutes } from '../src/routes/tasks.ts';
import { FileSystemStore } from '../src/storage/FileSystemStore.ts';

async function createTestServer() {
  const fastify = Fastify({ logger: false });
  await fastify.register(fastifyCors, { origin: true });
  const store = new FileSystemStore('./__tests__/.tmp-tasks');
  const execStore = new ExecutionStore();
  const eventBus = new EventBus();
  const nodeRegistry = new NodeRegistry();
  nodeRegistry.registerConstructor('start', StartNode);
  nodeRegistry.registerConstructor('constant', ConstantNode);
  nodeRegistry.registerConstructor('process', ProcessNode);
  nodeRegistry.registerConstructor('output', OutputNode);
  nodeRegistry.registerConstructor('agnes_image', AgnesImageNode);
  nodeRegistry.registerConstructor('agnes_video', AgnesVideoNode);
  nodeRegistry.registerConstructor('human_input', HumanInputNode);
  nodeRegistry.registerConstructor('material_input', MaterialInputNode);
  nodeRegistry.registerConstructor('llm', LLMNode);
  nodeRegistry.registerConstructor('planner', PlannerNode);
  await registerTaskRoutes(fastify, execStore, eventBus, nodeRegistry, eventBus);
  (fastify as any).__execStore = execStore;
  return fastify;
}

describe('Task API Routes', () => {
  let fastify: Awaited<ReturnType<typeof createTestServer>>;
  before(async () => { fastify = await createTestServer(); });
  after(async () => { await fastify.close(); });

  it('GET /api/templates 应返回内置模板列表', async () => {
    const res = await fastify.inject({ method: 'GET', url: '/api/templates' });
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(Array.isArray(body) && body.length >= 3);
    const ids = body.map((t: { id: string }) => t.id);
    assert.ok(ids.includes('template-ecommerce-video'));
    assert.ok(ids.includes('template-image-gen'));
  });

  it('GET /api/templates/:id 应返回完整模板', async () => {
    const res = await fastify.inject({ method: 'GET', url: '/api/templates/template-ecommerce-video' });
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.id, 'template-ecommerce-video');
    assert.ok(body.workflow?.nodes?.length >= 6);
  });

  it('GET /api/templates/nonexistent 应返回 404', async () => {
    const res = await fastify.inject({ method: 'GET', url: '/api/templates/nonexistent' });
    assert.strictEqual(res.statusCode, 404);
  });

  it('POST /api/tasks 无 prompt 应返回 400', async () => {
    const res = await fastify.inject({ method: 'POST', url: '/api/tasks', body: {} });
    assert.strictEqual(res.statusCode, 400);
  });

  it('POST /api/tasks 指定模板应返回 202 和 executionId', async () => {
    const res = await fastify.inject({ method: 'POST', url: '/api/tasks', body: { prompt: '生成电商视频', templateId: 'template-ecommerce-video' } });
    assert.strictEqual(res.statusCode, 202);
    const body = JSON.parse(res.body);
    assert.ok(body.taskId);
    assert.ok(body.executionId);
    assert.strictEqual(body.status, 'pending');
  });

  it('POST /api/tasks 不存在的模板应返回 404', async () => {
    const res = await fastify.inject({ method: 'POST', url: '/api/tasks', body: { prompt: 'test', templateId: 'nope' } });
    assert.strictEqual(res.statusCode, 404);
  });

  it('GET /api/tasks/:id 应返回任务状态', async () => {
    const createRes = await fastify.inject({ method: 'POST', url: '/api/tasks', body: { prompt: 'test', templateId: 'template-text-analysis' } });
    const { executionId } = JSON.parse(createRes.body);
    const res = await fastify.inject({ method: 'GET', url: `/api/tasks/${executionId}` });
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(JSON.parse(res.body).executionId, executionId);
  });

  it('GET /api/tasks/nonexistent 应返回 404', async () => {
    const res = await fastify.inject({ method: 'GET', url: '/api/tasks/nonexistent-id' });
    assert.strictEqual(res.statusCode, 404);
  });

  it('POST /api/tasks/:id/cancel 对已完成任务应返回 400', async () => {
    const createRes = await fastify.inject({ method: 'POST', url: '/api/tasks', body: { prompt: 'test', templateId: 'template-text-analysis' } });
    const { executionId } = JSON.parse(createRes.body);
    const execStore = (fastify as any).__execStore;
    assert.ok(execStore, 'execStore should be available');
    execStore.update(executionId, (r: any) => { r.status = 'success'; r.completedAt = Date.now(); });
    const cancelRes = await fastify.inject({ method: 'POST', url: `/api/tasks/${executionId}/cancel` });
    assert.strictEqual(cancelRes.statusCode, 400);
  });

  it('POST /api/tasks/:id/cancel 对不存在的任务应返回 404', async () => {
    const res = await fastify.inject({ method: 'POST', url: '/api/tasks/nonexistent/cancel' });
    assert.strictEqual(res.statusCode, 404);
  });

  it('GET /api/tasks 应返回任务列表', async () => {
    const createRes = await fastify.inject({ method: 'POST', url: '/api/tasks', body: { prompt: 'test task list', templateId: 'template-text-analysis' } });
    assert.strictEqual(createRes.statusCode, 202);
    const { executionId } = JSON.parse(createRes.body);
    assert.ok(executionId, 'Should have executionId');
    // Task is created synchronously, list should return it immediately
    const res = await fastify.inject({ method: 'GET', url: '/api/tasks' });
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(Array.isArray(body), '任务列表应为数组');
    assert.ok(body.length >= 1, '任务列表不应为空');
    const found = body.find((t: { taskId: string }) => t.taskId);
    assert.ok(found, '应能找到创建的任务');
    assert.ok(found.taskId, '任务应有 taskId');
    assert.ok(found.status, '任务应有 status');
  });
});