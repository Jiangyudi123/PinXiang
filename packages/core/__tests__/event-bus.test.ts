import { describe, it, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { EventBus, WorkflowEvent } from '../src/index.ts';

describe('EventBus', () => {
  let bus: EventBus;

  beforeEach(() => {
    bus = new EventBus();
  });

  it('应订阅并触发事件', () => {
    const received: unknown[] = [];
    bus.on(WorkflowEvent.NODE_STARTED, (payload) => received.push(payload));
    bus.emit({ type: WorkflowEvent.NODE_STARTED, payload: { workflowId: 'wf', taskId: 't', nodeId: 'n1', nodeType: 'test', status: 'running' as const, timestamp: Date.now() } });
    assert.strictEqual(received.length, 1);
    assert.deepStrictEqual((received[0] as Record<string, unknown>).nodeId, 'n1');
  });

  it('once 应只触发一次', () => {
    const received: unknown[] = [];
    bus.once(WorkflowEvent.NODE_STARTED, (payload) => received.push(payload));
    bus.emit({ type: WorkflowEvent.NODE_STARTED, payload: { i: 1 } });
    bus.emit({ type: WorkflowEvent.NODE_STARTED, payload: { i: 2 } });
    assert.strictEqual(received.length, 1);
    assert.deepStrictEqual(received[0], { i: 1 });
  });

  it('取消订阅应停止接收事件', () => {
    const received: unknown[] = [];
    const off = bus.on('SUB_EVENT', (payload) => received.push(payload));
    off();
    bus.emit({ type: WorkflowEvent.NODE_STARTED, payload: { x: 1 } });
    assert.strictEqual(received.length, 0);
  });

  it('便捷方法 emitWorkflowStarted', () => {
    const events: unknown[] = [];
    bus.on(WorkflowEvent.WORKFLOW_STARTED, (p) => events.push(p));
    bus.emitWorkflowStarted('wf-1', 'task-1');
    assert.strictEqual(events.length, 1);
    const p = events[0] as Record<string, unknown>;
    assert.strictEqual(p.workflowId, 'wf-1');
    assert.strictEqual(p.taskId, 'task-1');
  });

  it('便捷方法 emitNodeStarted/Completed/Error', () => {
    const started: unknown[] = [];
    const completed: unknown[] = [];
    const errored: unknown[] = [];
    bus.on(WorkflowEvent.NODE_STARTED, (p) => started.push(p));
    bus.on(WorkflowEvent.NODE_COMPLETED, (p) => completed.push(p));
    bus.on(WorkflowEvent.NODE_ERROR, (p) => errored.push(p));
    bus.emitNodeStarted('wf-1', 't-1', 'n-1', 'start');
    bus.emitNodeCompleted('wf-1', 't-1', 'n-1', 'start', 100);
    bus.emitNodeError('wf-1', 't-1', 'n-1', 'start', 'boom');
    assert.strictEqual(started.length, 1);
    assert.strictEqual(completed.length, 1);
    assert.strictEqual(errored.length, 1);
  });

  it('便捷方法 emitWorkflowFinished', () => {
    const events: unknown[] = [];
    bus.on(WorkflowEvent.WORKFLOW_FINISHED, (p) => events.push(p));
    bus.emitWorkflowFinished('wf-1', 't-1', true, 500);
    assert.strictEqual(events.length, 1);
    const p = events[0] as Record<string, unknown>;
    assert.strictEqual(p.success, true);
    assert.strictEqual(p.durationMs, 500);
  });

  it('便捷方法 emitWorkflowPaused', () => {
    const events: unknown[] = [];
    bus.on(WorkflowEvent.WORKFLOW_PAUSED, (p) => events.push(p));
    bus.emitWorkflowPaused('wf-1', 't-1', { inputKey: 'prompt' });
    assert.strictEqual(events.length, 1);
    const p = events[0] as Record<string, unknown>;
    assert.ok(p.pauseInfo !== null);
  });

  it('listenerCount 应返回正确数量', () => {
    assert.strictEqual(bus.listenerCount('TEST'), 0);
    bus.on('TEST', () => {});
    assert.strictEqual(bus.listenerCount('TEST'), 1);
  });

  it('clear 应清空所有监听器', () => {
    bus.on('A', () => {});
    bus.once('B', () => {});
    bus.clear();
    assert.strictEqual(bus.listenerCount('A'), 0);
    assert.strictEqual(bus.listenerCount('B'), 0);
  });
});
