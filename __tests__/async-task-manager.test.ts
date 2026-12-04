import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { AsyncTaskManager, AsyncTaskStatus } from '../src/engine/AsyncTaskManager.ts';

describe('AsyncTaskManager', () => {
  it('should submit and retrieve a task', () => {
    const mgr = new AsyncTaskManager();
    const task = mgr.submit({
      executionId: 'exec-1',
      workflowId: 'wf-1',
      providerId: 'agnes',
      nodeId: 'video-1',
      submitParams: { prompt: 'test' },
    });
    assert.ok(task.taskId);
    assert.strictEqual(task.status, AsyncTaskStatus.QUEUED);
    assert.strictEqual(task.executionId, 'exec-1');
    assert.strictEqual(task.progress, 0);

    const retrieved = mgr.get(task.taskId);
    assert.ok(retrieved);
    assert.strictEqual(retrieved!.taskId, task.taskId);
  });

  it('should transition through statuses', () => {
    const mgr = new AsyncTaskManager();
    const task = mgr.submit({
      executionId: 'exec-2',
      workflowId: 'wf-1',
      providerId: 'agnes',
      nodeId: 'video-1',
      submitParams: {},
    });

    mgr.start(task.taskId);
    assert.strictEqual(task.status, AsyncTaskStatus.RUNNING);
    assert.ok(task.startedAt);

    mgr.complete(task.taskId, { url: 'https://example.com/video.mp4' });
    assert.strictEqual(task.status, AsyncTaskStatus.COMPLETED);
    assert.ok(task.completedAt);
    assert.strictEqual(task.progress, 100);
  });

  it('should handle failures and retries', () => {
    const mgr = new AsyncTaskManager();
    const task = mgr.submit({
      executionId: 'exec-3',
      workflowId: 'wf-1',
      providerId: 'agnes',
      nodeId: 'video-1',
      submitParams: {},
      maxRetries: 2,
    });

    mgr.start(task.taskId);
    mgr.fail(task.taskId, 'Network error');
    // retryCount=1 < maxRetries=2  enters retry queue (QUEUED)
    assert.strictEqual(task.status, AsyncTaskStatus.QUEUED);
    assert.ok(task.error);
    assert.strictEqual(task.retryCount, 1);
    assert.ok(task.nextRetryAt! > 0); // backoff scheduled

    // scheduleRetry resets for another attempt
    mgr.scheduleRetry(task.taskId);
    assert.strictEqual(task.status, AsyncTaskStatus.QUEUED);
    assert.ok(!task.error);
    assert.ok(!task.nextRetryAt);

    // second failure exceeds maxRetries  FAILED
    mgr.start(task.taskId);
    mgr.fail(task.taskId, 'Still failing');
    assert.strictEqual(task.status, AsyncTaskStatus.FAILED);
    assert.strictEqual(task.retryCount, 2);
  });

  it('should fail immediately when max retries exceeded', () => {
    const mgr = new AsyncTaskManager();
    const task = mgr.submit({
      executionId: 'exec-4',
      workflowId: 'wf-1',
      providerId: 'agnes',
      nodeId: 'video-1',
      submitParams: {},
      maxRetries: 1,
    });

    mgr.start(task.taskId);
    mgr.fail(task.taskId, 'err1');
    // retryCount=1 >= maxRetries=1  immediately FAILED
    assert.strictEqual(task.status, AsyncTaskStatus.FAILED);
    assert.strictEqual(task.retryCount, 1);
    assert.ok(task.completedAt);
  });

  it('should list by execution and workflow', () => {
    const mgr = new AsyncTaskManager();
    const t1 = mgr.submit({ executionId: 'e1', workflowId: 'wf1', providerId: 'agnes', nodeId: 'v1', submitParams: {} });
    const t2 = mgr.submit({ executionId: 'e1', workflowId: 'wf1', providerId: 'agnes', nodeId: 'v2', submitParams: {} });
    const t3 = mgr.submit({ executionId: 'e2', workflowId: 'wf2', providerId: 'agnes', nodeId: 'v1', submitParams: {} });

    const byExec = mgr.listByExecution('e1');
    assert.strictEqual(byExec.length, 2);

    const byWf = mgr.listByWorkflow('wf1');
    assert.strictEqual(byWf.length, 2);

    const byWf2 = mgr.listByWorkflow('wf2');
    assert.strictEqual(byWf2.length, 1);
  });

  it('should update progress', () => {
    const mgr = new AsyncTaskManager();
    const task = mgr.submit({ executionId: 'e1', workflowId: 'wf1', providerId: 'agnes', nodeId: 'v1', submitParams: {} });
    mgr.start(task.taskId);
    mgr.updateProgress(task.taskId, 50);
    assert.strictEqual(task.progress, 50);
    mgr.updateProgress(task.taskId, 120); // cap at 100
    assert.strictEqual(task.progress, 100);
  });

  it('should cancel running task', () => {
    const mgr = new AsyncTaskManager();
    const task = mgr.submit({ executionId: 'e1', workflowId: 'wf1', providerId: 'agnes', nodeId: 'v1', submitParams: {} });
    mgr.start(task.taskId);
    mgr.cancel(task.taskId);
    assert.strictEqual(task.status, AsyncTaskStatus.CANCELLED);
    assert.ok(task.error?.includes('取消'));
  });

  it('should not cancel completed task', () => {
    const mgr = new AsyncTaskManager();
    const task = mgr.submit({ executionId: 'e1', workflowId: 'wf1', providerId: 'agnes', nodeId: 'v1', submitParams: {} });
    mgr.start(task.taskId);
    mgr.complete(task.taskId, {});
    mgr.cancel(task.taskId); // should not throw
    assert.strictEqual(task.status, AsyncTaskStatus.COMPLETED);
  });

  it('should delete task', () => {
    const mgr = new AsyncTaskManager();
    const task = mgr.submit({ executionId: 'e1', workflowId: 'wf1', providerId: 'agnes', nodeId: 'v1', submitParams: {} });
    assert.ok(mgr.delete(task.taskId));
    assert.strictEqual(mgr.get(task.taskId), null);
  });

  it('activeCount should reflect running/queued', () => {
    const mgr = new AsyncTaskManager();
    const t1 = mgr.submit({ executionId: 'e1', workflowId: 'wf1', providerId: 'agnes', nodeId: 'v1', submitParams: {} });
    const t2 = mgr.submit({ executionId: 'e1', workflowId: 'wf1', providerId: 'agnes', nodeId: 'v2', submitParams: {} });
    const t3 = mgr.submit({ executionId: 'e1', workflowId: 'wf1', providerId: 'agnes', nodeId: 'v3', submitParams: {} });
    mgr.start(t1.taskId);
    mgr.complete(t2.taskId, {});

    assert.strictEqual(mgr.activeCount, 2); // t1(running) + t3(queued)
  });
});