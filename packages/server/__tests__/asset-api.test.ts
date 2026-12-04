import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import Fastify from 'fastify';
import fastifyCors from '@fastify/cors';
import { registerAssetRoutes } from '../src/routes/assets.ts';
import { AssetStorage } from '../src/storage/AssetStorage.ts';

import * as path from 'node:path';
const TEST_DIR = path.join(import.meta.dirname ?? '.', '.tmp-asset-api2');
import * as nodeFs from 'node:fs';

async function createTestServer() {
  const fastify = Fastify({ logger: false });
  await fastify.register(fastifyCors, { origin: true });
  const storage = new AssetStorage(TEST_DIR);
  await registerAssetRoutes(fastify, storage);
  return { fastify, storage };
}

describe('Asset API Routes', () => {
  let fastify;
  let storage;

  before(async () => {
    if (nodeFs.existsSync(TEST_DIR)) nodeFs.rmSync(TEST_DIR, { recursive: true, force: true });
    const result = await createTestServer();
    fastify = result.fastify;
    storage = result.storage;
  });
  after(async () => {
    await fastify.close();
    if (nodeFs.existsSync(TEST_DIR)) nodeFs.rmSync(TEST_DIR, { recursive: true, force: true });
  });

  it('POST /api/assets/upload 应上传 PNG 图片', async () => {
    const res = await fastify.inject({
      method: 'POST',
      url: '/api/assets/upload',
      payload: JSON.stringify({
        data: Buffer.from([0x89, 0x50, 0x4E, 0x47]).toString('base64'),
        name: 'test.png',
        mimeType: 'image/png',
        type: 'image',
      }),
      headers: { 'Content-Type': 'application/json' },
    });
    assert.strictEqual(res.statusCode, 201);
    const body = JSON.parse(res.body);
    assert.ok(body.assetId);
    assert.ok(body.url.startsWith('/api/assets/'));
    assert.strictEqual(body.type, 'image');
    assert.strictEqual(body.mimeType, 'image/png');
    assert.strictEqual(body.name, 'test.png');
  });

  it('POST /api/assets/upload 无数据应返回 400', async () => {
    const res = await fastify.inject({
      method: 'POST',
      url: '/api/assets/upload',
      payload: JSON.stringify({}),
      headers: { 'Content-Type': 'application/json' },
    });
    assert.strictEqual(res.statusCode, 400);
  });

  it('GET /api/assets 应列出所有资产', async () => {
    await fastify.inject({
      method: 'POST',
      url: '/api/assets/upload',
      payload: JSON.stringify({ data: 'dGVzdA==', name: 'x.txt', type: 'file' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await fastify.inject({ method: 'GET', url: '/api/assets' });
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(Array.isArray(body) && body.length >= 1);
  });

  it('GET /api/assets?type=image 应按类型过滤', async () => {
    const res = await fastify.inject({ method: 'GET', url: '/api/assets?type=image' });
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(Array.isArray(body));
    for (const a of body) assert.strictEqual(a.type, 'image');
  });

  it('GET /api/assets/:id 应返回资产详情', async () => {
    const uploadRes = await fastify.inject({
      method: 'POST',
      url: '/api/assets/upload',
      payload: JSON.stringify({ data: 'aGVsbG8=', name: 'hello.png', type: 'image', mimeType: 'image/png' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const { assetId } = JSON.parse(uploadRes.body);
    const res = await fastify.inject({ method: 'GET', url: `/api/assets/${assetId}` });
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.id, assetId);
    assert.strictEqual(body.name, 'hello.png');
  });

  it('GET /api/assets/nonexistent 应返回 404', async () => {
    const res = await fastify.inject({ method: 'GET', url: '/api/assets/nonexistent-id' });
    assert.strictEqual(res.statusCode, 404);
  });

  it('DELETE /api/assets/:id 应删除资产', async () => {
    const uploadRes = await fastify.inject({
      method: 'POST',
      url: '/api/assets/upload',
      payload: JSON.stringify({ data: 'eA==', name: 'del.png', type: 'image', mimeType: 'image/png' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const { assetId } = JSON.parse(uploadRes.body);
    const delRes = await fastify.inject({ method: 'DELETE', url: `/api/assets/${assetId}` });
    assert.strictEqual(delRes.statusCode, 204);
    const getRes = await fastify.inject({ method: 'GET', url: `/api/assets/${assetId}` });
    assert.strictEqual(getRes.statusCode, 404);
  });

  it('DELETE /api/assets/nonexistent 应返回 404', async () => {
    const res = await fastify.inject({ method: 'DELETE', url: '/api/assets/nonexistent' });
    assert.strictEqual(res.statusCode, 404);
  });
});
