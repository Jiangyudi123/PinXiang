import { describe, it, beforeEach, afterEach } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { FileSystemStore } from '../src/storage/FileSystemStore.ts';
import type { Workflow } from 'pinxiang-core';

function makeWorkflow(overrides: Partial<Workflow> = {}): Workflow {
  return {
    id: 'wf-test-' + Date.now(),
    name: '测试工作流',
    version: 1,
    nodes: [],
    connections: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe('FileSystemStore', () => {
  const testDir = path.join(process.cwd(), '__tests__', '.tmp-store');

  beforeEach(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true });
    }
  });

  afterEach(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true });
    }
  });

  it('应保存并加载工作流', () => {
    const store = new FileSystemStore(testDir);
    const wf = makeWorkflow({ id: 'wf-1', name: 'My Workflow' });
    const id = store.save(wf);
    assert.strictEqual(id, wf.id);

    const loaded = store.load(id);
    assert.ok(loaded !== null);
    assert.strictEqual(loaded!.name, 'My Workflow');
  });

  it('应列出所有工作流', () => {
    const store = new FileSystemStore(testDir);
    store.save(makeWorkflow({ id: 'a', name: 'A' }));
    store.save(makeWorkflow({ id: 'b', name: 'B' }));
    store.save(makeWorkflow({ id: 'c', name: 'C' }));

    const list = store.list();
    assert.strictEqual(list.length, 3);
  });

  it('应更新工作流', () => {
    const store = new FileSystemStore(testDir);
    const wf = makeWorkflow({ id: 'up-1', name: 'Original' });
    store.save(wf);

    const updated = store.update('up-1', { name: 'Updated' });
    assert.ok(updated !== null);
    assert.strictEqual(updated!.name, 'Updated');

    const reloaded = store.load('up-1');
    assert.strictEqual(reloaded!.name, 'Updated');
  });

  it('应删除工作流', () => {
    const store = new FileSystemStore(testDir);
    const wf = makeWorkflow({ id: 'del-1', name: 'ToDelete' });
    store.save(wf);
    assert.strictEqual(store.load('del-1')?.name, 'ToDelete');

    const deleted = store.delete('del-1');
    assert.strictEqual(deleted, true);
    assert.strictEqual(store.load('del-1'), null);
  });

  it('搜索应按名称匹配', () => {
    const store = new FileSystemStore(testDir);
    store.save(makeWorkflow({ id: 's1', name: '图片生成' }));
    store.save(makeWorkflow({ id: 's2', name: '视频剪辑' }));
    store.save(makeWorkflow({ id: 's3', name: '文本处理' }));

    const results = store.search('图片');
    assert.strictEqual(results.length, 1);
    assert.strictEqual(results[0].name, '图片生成');
  });

  it('加载不存在的 ID 应返回 null', () => {
    const store = new FileSystemStore(testDir);
    assert.strictEqual(store.load('nonexistent'), null);
  });
});
