import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { AssetStorage } from '../src/storage/AssetStorage.ts';
import type { IAssetStorage } from 'pinxiang-core';

const TEST_DIR = path.join(process.cwd(), '__tests__', '.tmp-assets');

function cleanup() {
  if (fs.existsSync(TEST_DIR)) {
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
  }
}

describe('AssetStorage', () => {
  let storage: IAssetStorage;

  before(async () => { cleanup(); fs.mkdirSync(TEST_DIR, { recursive: true }); storage = new AssetStorage(TEST_DIR); await Promise.resolve(); });
  after(() => { cleanup(); });

  it('应实现 IAssetStorage 接口', () => {
    assert.ok(typeof storage.upload === 'function');
    assert.ok(typeof storage.get === 'function');
    assert.ok(typeof storage.list === 'function');
    assert.ok(typeof storage.delete === 'function');
    assert.ok(typeof storage.getFilePath === 'function');
  });

  it('upload 应保存图片并返回正确信息', () => {
    const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4E, 0x47]); // PNG magic bytes
    const result = storage.upload({
      buffer: PNG_HEADER,
      name: 'test.png',
      mimeType: 'image/png',
      type: 'image',
    });
    assert.ok(result.assetId);
    assert.ok(result.url.startsWith('/api/assets/'));
    assert.strictEqual(result.type, 'image');
    assert.strictEqual(result.mimeType, 'image/png');
    assert.strictEqual(result.size, 4);
    assert.ok(result.createdAt > 0);

    const asset = storage.get(result.assetId);
    assert.ok(asset);
    assert.strictEqual(asset.name, 'test.png');
    assert.strictEqual(asset.type, 'image');
  });

  it('upload 应自动推断 MIME 类型', () => {
    const result = storage.upload({
      buffer: Buffer.from([0xFF, 0xD8, 0xFF]),
      name: 'photo.jpg',
    });
    assert.strictEqual(result.mimeType, 'image/jpeg');
    assert.strictEqual(result.type, 'image');
  });

  it('list 应返回所有资产', () => {
    const list = storage.list();
    assert.ok(Array.isArray(list));
    assert.ok(list.length >= 1);
  });

  it('listByType 应按类型过滤', () => {
    const images = storage.listByType('image');
    assert.ok(Array.isArray(images));
    assert.ok(images.length >= 1);
    for (const a of images) assert.strictEqual(a.type, 'image');
  });

  it('delete 应删除资产和文件', () => {
    const result = storage.upload({
      buffer: Buffer.from('test content'),
      name: 'to-delete.txt',
      type: 'file',
    });
    assert.ok(storage.get(result.assetId));
    const deleted = storage.delete(result.assetId);
    assert.ok(deleted);
    assert.strictEqual(storage.get(result.assetId), null);
  });

  it('delete 不存在的 ID 应返回 false', () => {
    assert.strictEqual(storage.delete('nonexistent-id'), false);
  });

  it('getFilePath 应返回有效路径', () => {
    const result = storage.upload({
      buffer: Buffer.from([0x89, 0x50]),
      name: 'path-test.png',
      type: 'image',
    });
    const filePath = storage.getFilePath(result.assetId);
    assert.ok(filePath);
    assert.ok(fs.existsSync(filePath));
  });
});



