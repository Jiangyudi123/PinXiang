import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import Fastify from 'fastify';
import fastifyCors from '@fastify/cors';
import { NodeRegistry, StartNode, ConstantNode, ProcessNode, OutputNode, LLMNode } from 'pinxiang-core';
import { ExecutionStore } from '../src/storage/ExecutionStore.ts';
import { EventBus } from '../src/websocket/EventBus.ts';
import { registerTaskRoutes } from '../src/routes/tasks.ts';

describe('Task API Debug', () => {
  it('should create and cancel task', async () => {
    const fastify = Fastify({ logger: false });
    await fastify.register(fastifyCors, { origin: true });
    const execStore = new ExecutionStore();
    const eventBus = new EventBus();
    const nodeRegistry = new NodeRegistry();
    nodeRegistry.registerConstructor('start', StartNode);
    nodeRegistry.registerConstructor('constant', ConstantNode);
    nodeRegistry.registerConstructor('process', ProcessNode);
    nodeRegistry.registerConstructor('output', OutputNode);
    nodeRegistry.registerConstructor('llm', LLMNode);
    await registerTaskRoutes(fastify, execStore, eventBus, nodeRegistry, eventBus);
    
    // Create task
    const createRes = await fastify.inject({ method: 'POST', url: '/api/tasks', body: { prompt: 'test', templateId: 'template-text-analysis' } });
    const body = JSON.parse(createRes.body);
    console.log('CREATE status:', createRes.statusCode, 'executionId:', body.executionId, 'taskId:', body.taskId);
    
    // Wait for completion
    await new Promise(r => setTimeout(r, 300));
    
    // Check status
    const statusRes = await fastify.inject({ method: 'GET', url: '/api/tasks/' + body.executionId });
    console.log('STATUS status:', statusRes.statusCode, 'body:', statusRes.body);
    
    // Try cancel
    const cancelRes = await fastify.inject({ method: 'POST', url: '/api/tasks/' + body.executionId + '/cancel' });
    console.log('CANCEL status:', cancelRes.statusCode, 'body:', cancelRes.body);
    
    // List tasks
    const listRes = await fastify.inject({ method: 'GET', url: '/api/tasks' });
    console.log('LIST status:', listRes.statusCode, 'body:', listRes.body);
    
    await fastify.close();
    assert.ok(true);
  });
});
