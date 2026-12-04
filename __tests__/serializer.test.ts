import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { WorkflowSerializer } from '../src/serializer/WorkflowSerializer.ts';
import type { Workflow } from '../src/types/workflow-types.ts';

describe('WorkflowSerializer', () => {
  it('序列化应包含 schemaVersion', () => {
    const wf: Workflow = {
      id: 'wf-1',
      name: '测试',
      version: 1,
      nodes: [],
      connections: [],
      createdAt: 1000,
      updatedAt: 2000,
    };
    const serialized = WorkflowSerializer.serialize(wf);
    assert.strictEqual(serialized.schemaVersion, 1);
    assert.strictEqual(serialized.id, 'wf-1');
    assert.strictEqual(serialized.name, '测试');
  });

  it('反序列化应使用默认值', () => {
    const json = { id: 'wf-2' };
    const wf = WorkflowSerializer.deserialize(json as any);
    assert.strictEqual(wf.id, 'wf-2');
    assert.ok(wf.name.length > 0); // 默认名称
    assert.ok(wf.nodes.length === 0);
    assert.ok(wf.connections.length === 0);
  });

  it('高版本 schema 应抛出错误', () => {
    const json = { schemaVersion: 99, id: 'wf-x' };
    assert.throws(() => WorkflowSerializer.deserialize(json as any));
  });
});
