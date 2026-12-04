import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { DataFlowManager } from '../src/engine/DataFlow.ts';
import { DataType } from '../src/types/data-types.ts';
import type { NodeResult, Connection } from '../src/index.ts';

describe('DataFlowManager', () => {
  it('应记录并查询节点结果', () => {
    const dfm = new DataFlowManager();
    const result: NodeResult = {
      portId: 'out_1',
      type: DataType.TEXT,
      value: 'hello',
    };
    dfm.recordResult('node-1', new Map([['out_1', result]]));

    const retrieved = dfm.getNodeOutput('node-1', 'out_1');
    assert.ok(retrieved !== null);
    assert.strictEqual(retrieved!.value, 'hello');
  });

  it('collectInputs 应从连接收集数据', () => {
    const dfm = new DataFlowManager();
    dfm.recordResult('src', new Map([
      ['port_a', { portId: 'port_a', type: DataType.TEXT, value: 'data' }],
    ]));

    const conns: Connection[] = [
      { id: 'c1', fromNodeId: 'src', fromPortId: 'port_a', toNodeId: 'dst', toPortId: 'input_1' },
    ];
    const inputs = dfm.collectInputs('dst', conns);
    assert.strictEqual(inputs.size, 1);
    assert.strictEqual(inputs.get('input_1')?.value, 'data');
  });

  it('reset 应清空所有数据', () => {
    const dfm = new DataFlowManager();
    dfm.recordResult('n1', new Map([['p1', { portId: 'p1', type: DataType.TEXT, value: 'x' }]]));
    dfm.reset();
    assert.strictEqual(dfm.getNodeResults('n1'), undefined);
  });
});
