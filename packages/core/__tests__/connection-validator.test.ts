import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { NodeRegistry } from '../src/nodes/NodeRegistry.ts';
import { StartNode, ConstantNode, ProcessNode, OutputNode } from '../src/nodes/builtins/index.ts';
import { ConnectionValidator } from '../src/connections/ConnectionValidator.ts';
import type { Connection } from '../src/types/workflow-types.ts';

function makeConn(id: string, from: string, fromPort: string, to: string, toPort: string): Connection {
  return { id, fromNodeId: from, fromPortId: fromPort, toNodeId: to, toPortId: toPort };
}

function setupRegistry(): NodeRegistry {
  const reg = new NodeRegistry();
  reg.registerConstructor('start', StartNode);
  reg.registerConstructor('constant', ConstantNode);
  reg.registerConstructor('process', ProcessNode);
  reg.registerConstructor('output', OutputNode);
  return reg;
}

describe('ConnectionValidator', () => {
  it('应拒绝自连接', () => {
    const reg = setupRegistry();
    const validator = new ConnectionValidator(reg);
    const conn = makeConn('c1', 'nodeA', 'out_1', 'nodeA', 'in_1');
    const errors = validator.validate(conn);
    assert.ok(errors.length > 0, 'Should reject self-connection');
  });

  it('应拒绝连接到不存在的节点', () => {
    const reg = setupRegistry();
    const validator = new ConnectionValidator(reg);
    const conn = makeConn('c1', 'nodeA', 'out_1', 'nonexistent', 'in_1');
    const errors = validator.validate(conn);
    assert.ok(errors.length > 0);
  });
});

describe('ConnectionValidator with instances', () => {
  it('应检测端口类型不兼容', () => {
    const reg = setupRegistry();
    const validator = new ConnectionValidator(reg);
    const nodeMap = new Map<string, { nodeType: string }>([
      ['nodeA', { nodeType: 'start' }],
      ['nodeB', { nodeType: 'constant' }],
    ]);
    // start.task_id (TASK_ID)  constant.value (TEXT)  incompatible
    const conn = makeConn('c1', 'nodeA', 'task_id', 'nodeB', 'value');
    const errors = validator.validateWithInstances(conn, nodeMap);
    assert.ok(errors.length > 0, 'Should detect type mismatch');
  });

  it('应允许相同类型的端口连接', () => {
    const reg = setupRegistry();
    const validator = new ConnectionValidator(reg);
    const nodeMap = new Map<string, { nodeType: string }>([
      ['nodeA', { nodeType: 'process' }],
      ['nodeB', { nodeType: 'process' }],
    ]);
    // process.output_text (TEXT)  process.input_text (TEXT) = compatible
    const conn = makeConn('c1', 'nodeA', 'output_text', 'nodeB', 'input_text');
    const errors = validator.validateWithInstances(conn, nodeMap);
    assert.strictEqual(errors.length, 0);
  });
});
