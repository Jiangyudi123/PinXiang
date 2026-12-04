import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { DAGDetector } from '../src/connections/DAGDetector.ts';
import type { Connection } from '../src/types/workflow-types.ts';

const makeConn = (from: string, to: string): Connection => ({
  id: `${from}-${to}`,
  fromNodeId: from,
  fromPortId: 'out',
  toNodeId: to,
  toPortId: 'in',
});

describe('DAGDetector.topologicalSort', () => {
  it('线性链应返回正确顺序', () => {
    const nodes = ['A', 'B', 'C'];
    const conns: Connection[] = [
      makeConn('A', 'B'),
      makeConn('B', 'C'),
    ];
    const result = DAGDetector.topologicalSort(nodes, conns);
    assert.ok(result !== null);
    assert.deepStrictEqual(result, ['A', 'B', 'C']);
  });

  it('分支结构应正确排序', () => {
    const nodes = ['Start', 'Proc1', 'Proc2', 'End'];
    const conns: Connection[] = [
      makeConn('Start', 'Proc1'),
      makeConn('Start', 'Proc2'),
      makeConn('Proc1', 'End'),
      makeConn('Proc2', 'End'),
    ];
    const result = DAGDetector.topologicalSort(nodes, conns);
    assert.ok(result !== null);
    const idx = (name: string) => result!.indexOf(name);
    assert.ok(idx('Start') < idx('Proc1'));
    assert.ok(idx('Start') < idx('Proc2'));
    assert.ok(idx('Proc1') < idx('End'));
    assert.ok(idx('Proc2') < idx('End'));
  });

  it('循环依赖应返回 null', () => {
    const nodes = ['A', 'B', 'C'];
    const conns: Connection[] = [
      makeConn('A', 'B'),
      makeConn('B', 'C'),
      makeConn('C', 'A'),
    ];
    const result = DAGDetector.topologicalSort(nodes, conns);
    assert.strictEqual(result, null);
  });
});

describe('DAGDetector.detectCycle', () => {
  it('无环图应返回 null', () => {
    const nodes = ['A', 'B', 'C'];
    const conns: Connection[] = [
      makeConn('A', 'B'),
      makeConn('B', 'C'),
    ];
    const result = DAGDetector.detectCycle(nodes, conns);
    assert.strictEqual(result, null);
  });

  it('有环图应返回循环路径', () => {
    const nodes = ['A', 'B', 'C'];
    const conns: Connection[] = [
      makeConn('A', 'B'),
      makeConn('B', 'C'),
      makeConn('C', 'A'),
    ];
    const result = DAGDetector.detectCycle(nodes, conns);
    assert.ok(result !== null);
    assert.ok(result!.length >= 3);
  });
});
