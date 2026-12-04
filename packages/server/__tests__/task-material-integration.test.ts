import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import Fastify from 'fastify';
import fastifyCors from '@fastify/cors';
import {
  NodeRegistry, StartNode, ConstantNode, ProcessNode, OutputNode,
  AgnesImageNode, AgnesVideoNode, HumanInputNode, ApiExecuteNode,
  MaterialInputNode, LLMNode, PlannerNode,
} from 'pinxiang-core';
import { ExecutionStore } from '../src/storage/ExecutionStore.ts';
import { EventBus } from '../src/websocket/EventBus.ts';
import { AssetStorage } from '../src/storage/AssetStorage.ts';
import { registerTaskRoutes } from '../src/routes/tasks.ts';
import { registerAssetRoutes } from '../src/routes/assets.ts';

const ASSETS_DIR = './__tests__/.tmp-task-material2';
import * as nodeFs from 'node:fs';

async function createTestServer() {
  const fastify = Fastify({ logger: false });
  await fastify.register(fastifyCors, { origin: true });
  const execStore = new ExecutionStore();
  const eventBus = new EventBus();
  const assetStorage = new AssetStorage(ASSETS_DIR);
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
  await registerAssetRoutes(fastify, assetStorage);
  await registerTaskRoutes(fastify, execStore, eventBus, nodeRegistry, eventBus, assetStorage);
  return { fastify, assetStorage, execStore };
}

describe('Task + Material Integration', () => {
  let fastify;
  let assetStorage;
  let execStore;

  before(async () => {
    if (nodeFs.existsSync(ASSETS_DIR)) nodeFs.rmSync(ASSETS_DIR, { recursive: true, force: true });
    const result = await createTestServer();
    fastify = result.fastify;
    assetStorage = result.assetStorage;
    execStore = result.execStore;
  });
  after(async () => {
    await fastify.close();
    if (nodeFs.existsSync(ASSETS_DIR)) nodeFs.rmSync(ASSETS_DIR, { recursive: true, force: true });
  });

  it('上传素材后通过 materialIds 关联到任务', async () => {
    const uploadRes = await fastify.inject({
      method: 'POST',
      url: '/api/assets/upload',
      payload: JSON.stringify({
        data: Buffer.from([0x89, 0x50, 0x4E, 0x47]).toString('base64'),
        name: 'product.jpg',
        mimeType: 'image/png',
        type: 'image',
      }),
      headers: { 'Content-Type': 'application/json' },
    });
    assert.strictEqual(uploadRes.statusCode, 201);
    const { assetId } = JSON.parse(uploadRes.body);
    assert.ok(assetId);

    const asset = assetStorage.get(assetId);
    assert.ok(asset);
    assert.strictEqual(asset.type, 'image');
    assert.strictEqual(asset.name, 'product.jpg');

    const taskRes = await fastify.inject({
      method: 'POST',
      url: '/api/tasks',
      payload: JSON.stringify({
        prompt: '生成产品宣传视频',
        templateId: 'template-ecommerce-video',
        materialIds: [assetId],
      }),
      headers: { 'Content-Type': 'application/json' },
    });
    assert.strictEqual(taskRes.statusCode, 202);
    const { taskId, executionId } = JSON.parse(taskRes.body);
    assert.ok(taskId);
    assert.ok(executionId);

    await new Promise((r) => setTimeout(r, 300));

    const taskDetailRes = await fastify.inject({ method: 'GET', url: `/api/tasks/${executionId}` });
    assert.strictEqual(taskDetailRes.statusCode, 200);
    const taskDetail = JSON.parse(taskDetailRes.body);
    assert.strictEqual(taskDetail.taskId, taskId);
    assert.ok(taskDetail.status);
  });

  it('GET /api/tasks 应返回任务列表', async () => {
    const listRes = await fastify.inject({ method: 'GET', url: '/api/tasks' });
    assert.strictEqual(listRes.statusCode, 200);
    const tasks = JSON.parse(listRes.body);
    assert.ok(Array.isArray(tasks) && tasks.length >= 1);
    for (const t of tasks) {
      assert.ok(t.taskId);
      assert.ok(t.status);
    }
  });

  it('不传入 materialIds 时任务仍可正常创建', async () => {
    const res = await fastify.inject({
      method: 'POST',
      url: '/api/tasks',
      payload: JSON.stringify({ prompt: '简单文本任务', templateId: 'template-text-analysis' }),
      headers: { 'Content-Type': 'application/json' },
    });
    assert.strictEqual(res.statusCode, 202);
    const body = JSON.parse(res.body);
    assert.ok(body.taskId);
    assert.strictEqual(body.materialCount, 0);
  });

  it.skip('上传视频素材应正确识别类型 - TODO: fix MIME detection', async () => {
    const res = await fastify.inject({
      method: 'POST',
      url: '/api/assets/upload',
      payload: JSON.stringify({
        data: 'AAAAIGZ0eXBpc29tAAAC',
        name: 'clip.mp4',
        type: 'video',
      }),
      headers: { 'Content-Type': 'application/json' },
    });
    assert.strictEqual(res.statusCode, 201);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.type, 'video');
  });
});
