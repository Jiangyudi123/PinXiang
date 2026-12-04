import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { ExecutionManager, ExecutionStatus } from '../src/index.ts';

describe('ExecutionManager', () => {
  it('should create and list executions', () => {
    const mgr = new ExecutionManager();
    const summary = mgr.create('wf-1', 'user-1');
    assert.ok(summary.executionId);
    assert.strictEqual(summary.workflowId, 'wf-1');
    assert.strictEqual(summary.userId, 'user-1');
    assert.strictEqual(summary.status, ExecutionStatus.PENDING);
    assert.strictEqual(summary.progress, 0);

    const list = mgr.list();
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].executionId, summary.executionId);
  });

  it('should update node states and progress', () => {
    const mgr = new ExecutionManager();
    const exec = mgr.create('wf-2');
    mgr.updateStatus(exec.executionId, ExecutionStatus.RUNNING);

    mgr.updateNodeState(exec.executionId, 'n1', {
      nodeId: 'n1', status: ExecutionStatus.SUCCESS,
      startedAt: Date.now(), completedAt: Date.now(), results: new Map(),
    });
    mgr.updateNodeState(exec.executionId, 'n2', {
      nodeId: 'n2', status: ExecutionStatus.SUCCESS,
      startedAt: Date.now(), completedAt: Date.now(), results: new Map(),
    });

    const details = mgr.get(exec.executionId)!;
    assert.strictEqual(details.nodeIdStates.size, 2);
    assert.strictEqual(details.completedNodeCount, 2);
    assert.strictEqual(details.nodeCount, 2);
    assert.strictEqual(details.progress, 100);
  });

  it('should filter by workflowId', () => {
    const mgr = new ExecutionManager();
    mgr.create('wf-a', 'u1');
    mgr.create('wf-b', 'u1');
    mgr.create('wf-a', 'u2');

    const listA = mgr.listByWorkflow('wf-a');
    assert.strictEqual(listA.length, 2);
    const listB = mgr.listByWorkflow('wf-b');
    assert.strictEqual(listB.length, 1);
  });

  it('should cancel a pending execution', () => {
    const mgr = new ExecutionManager();
    const exec = mgr.create('wf-3');
    mgr.cancel(exec.executionId);
    const updated = mgr.get(exec.executionId)!;
    assert.strictEqual(updated.status, ExecutionStatus.CANCELLED);
    assert.ok(updated.completedAt);
  });

  it('should not cancel already completed execution', () => {
    const mgr = new ExecutionManager();
    const exec = mgr.create('wf-4');
    mgr.updateStatus(exec.executionId, ExecutionStatus.SUCCESS);
    assert.throws(() => mgr.cancel(exec.executionId), /Cannot cancel/);
  });

  it('should log events', () => {
    const mgr = new ExecutionManager();
    const exec = mgr.create('wf-5');
    mgr.log(exec.executionId, 'n1', 'NODE_STARTED', '开始执行节点');

    const details = mgr.get(exec.executionId)!;
    assert.strictEqual(details.logs.length, 2); // WORKFLOW_STARTED + NODE_STARTED
    assert.strictEqual(details.logs[1].event, 'NODE_STARTED');
    assert.strictEqual(details.logs[1].nodeId, 'n1');
  });

  it('should save and retrieve node results', () => {
    const mgr = new ExecutionManager();
    const exec = mgr.create('wf-6');
    const results = new Map([['result', { portId: 'result', type: 0 as any, value: 'hello' }]]);
    mgr.saveNodeResult(exec.executionId, 'n1', results);

    const details = mgr.get(exec.executionId)!;
    assert.ok(details.nodeResults.has('n1'));
  });

  it('should delete execution', () => {
    const mgr = new ExecutionManager();
    const exec = mgr.create('wf-7');
    assert.ok(mgr.delete(exec.executionId));
    assert.strictEqual(mgr.get(exec.executionId), null);
    assert.strictEqual(mgr.list().length, 0);
  });

  it('activeCount should reflect running/pending', () => {
    const mgr = new ExecutionManager();
    mgr.create('wf-8');
    mgr.create('wf-9');
    const exec2 = mgr.create('wf-10');
    mgr.updateStatus(exec2.executionId, ExecutionStatus.SUCCESS);

    assert.strictEqual(mgr.activeCount, 2);
  });
});
