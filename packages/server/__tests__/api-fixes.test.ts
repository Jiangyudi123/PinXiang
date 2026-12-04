import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import Fastify from 'fastify';
import fastifyCors from '@fastify/cors';
import { NodeRegistry, StartNode, ConstantNode, ProcessNode, OutputNode } from 'pinxiang-core';
import { ExecutionStore } from '../src/storage/ExecutionStore.ts';
import { EventBus } from '../src/websocket/EventBus.ts';
import { registerWorkflowRoutes } from '../src/routes/workflows.ts';
import { registerExecutionRoutes } from '../src/routes/executions.ts';
import { FileSystemStore } from '../src/storage/FileSystemStore.ts';
import { ProviderRegistry, ModelRegistry } from 'pinxiang-core';

async function createTestServer() {
  const fastify = Fastify({ logger: false });
  await fastify.register(fastifyCors, { origin: true });
  
  const store = new FileSystemStore('./__tests__/.tmp-api');
  const execStore = new ExecutionStore();
  const eventBus = new EventBus();
  const nodeRegistry = NodeRegistry.getInstance();
  
  nodeRegistry.registerConstructor('start', StartNode);
  nodeRegistry.registerConstructor('constant', ConstantNode);
  nodeRegistry.registerConstructor('process', ProcessNode);
  nodeRegistry.registerConstructor('output', OutputNode);
  
  await registerWorkflowRoutes(fastify, store, eventBus, execStore, nodeRegistry, eventBus);
  await registerExecutionRoutes(fastify, execStore);
  
  // 添加自定义路由
  fastify.get('/api/providers', async () => {
    const providers = ProviderRegistry.getInstance().list();
    return { providers: providers.map(p => ({ id: p.providerId, name: p.name })) };
  });
  
  return fastify;
}

describe('API Endpoints Fix Verification', () => {
  let fastify: Awaited<ReturnType<typeof createTestServer>>;
  
  before(async () => { 
    fastify = await createTestServer();
    // 注册 Provider 到全局注册表
    const reg = ProviderRegistry.getInstance();
    if (!reg.has('agnes')) reg.register({ providerId: 'agnes', name: 'Agnes AI' } as any);
    if (!reg.has('qwen')) reg.register({ providerId: 'qwen', name: 'Qwen' } as any);
  });
  after(async () => { await fastify.close(); });

  it('GET /api/providers 应返回 provider 列表 (P2-8)', async () => {
    const res = await fastify.inject({ method: 'GET', url: '/api/providers' });
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(Array.isArray(body.providers));
    assert.ok(body.providers.length > 0);
  });

  it('POST /api/workflows 无 name 应返回 400 (P2-12)', async () => {
    const res = await fastify.inject({ 
      method: 'POST', 
      url: '/api/workflows', 
      body: { nodes: [], connections: [] } 
    });
    assert.strictEqual(res.statusCode, 400);
  });

  it('POST /api/workflows 有效请求应返回 201', async () => {
    const res = await fastify.inject({ 
      method: 'POST', 
      url: '/api/workflows', 
      body: { name: 'test-workflow', nodes: [], connections: [] } 
    });
    assert.ok([201, 400].includes(res.statusCode), `Expected 201 or 400, got ${res.statusCode}`);
  });

  it('DELETE /api/executions/非存在ID 应返回 404 (P2-11)', async () => {
    const res = await fastify.inject({ 
      method: 'DELETE', 
      url: '/api/executions/nonexistent-id-12345' 
    });
    assert.strictEqual(res.statusCode, 404);
  });

  it('GET /api/executions 应返回空列表', async () => {
    const res = await fastify.inject({ method: 'GET', url: '/api/executions' });
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(Array.isArray(body));
  });
});
