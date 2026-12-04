import { describe, it, mock } from 'node:test';
import { strict as assert } from 'node:assert';
import { AsyncTaskManager, AsyncTaskStatus } from '../src/engine/AsyncTaskManager.ts';
import { AgnesVideoWorker } from '../src/engine/AgnesVideoWorker.ts';
import type { IApiProvider, TaskStatus } from '../src/providers/types.ts';

class MockProvider implements IApiProvider {
  readonly providerId = 'agnes';
  readonly name = 'Agnes Mock';
  responses: Map<string, TaskStatus> = new Map();

  async execute() { return { success: true, result: { output: { type: 7, value: { url: '' } } }, durationMs: 10 }; }
  async queryStatus(taskId: string): Promise<TaskStatus> {
    return this.responses.get(taskId) ?? { taskId, status: 'processing', progress: 30 };
  }
  async cancel(_taskId: string) {}
}

describe('AgnesVideoWorker', () => {
  it('should poll and complete task', async () => {
    const mgr = new AsyncTaskManager();
    const provider = new MockProvider();
    const worker = new AgnesVideoWorker(mgr, provider, { intervalMs: 100, maxAttempts: 5 });

    const completed = new Promise<void>((resolve) => {
      worker.on({
        onComplete: (taskId, result) => {
          assert.ok(taskId);
          assert.ok(result);
          resolve();
        },
        onError: () => {},
      });
    });

    const task = mgr.submit({
      executionId: 'exec-1', workflowId: 'wf-1',
      providerId: 'agnes', nodeId: 'video-1', submitParams: { prompt: 'test' },
    });
    mgr.start(task.taskId);

    // Simulate completion after a few polls
    setTimeout(() => {
      provider.responses.set(task.taskId, {
        taskId: task.taskId,
        status: 'completed',
        progress: 100,
        result: { output: { type: 7, value: { url: 'https://example.com/v.mp4' } } },
      });
    }, 150);

    worker.start();
    await completed;
    worker.stop();

    const final = mgr.get(task.taskId);
    assert.strictEqual(final!.status, AsyncTaskStatus.COMPLETED);
  });

  it('失败任务应重试到上限后标记失败', async () => {
    const mgr = new AsyncTaskManager();
    const provider = new MockProvider();
    provider.responses.set('fail-task', {
      taskId: 'fail-task', status: 'failed', progress: 0,
      error: 'Temporary error',
    });

    const worker = new AgnesVideoWorker(mgr, provider, { intervalMs: 50, maxAttempts: 3 });
    const errorLog: string[] = [];
    worker.on({
      onComplete: () => {},
      onError: (taskId, error) => { if (taskId === 'fail-task') errorLog.push(error); },
    });

    const task = mgr.submit({
      executionId: 'exec-2', workflowId: 'wf-1',
      providerId: 'agnes', nodeId: 'video-1', submitParams: {},
      maxRetries: 2,
      remoteTaskId: 'fail-task',
    });
    mgr.start(task.taskId);

    worker.start();
    // 等到重试次数用尽且任务判定失败（上限 3s，避免用例挂死）
    const deadline = Date.now() + 3000;
    let current = mgr.get(task.taskId)!;
    while (Date.now() < deadline) {
      current = mgr.get(task.taskId)!;
      if (current.retryCount >= 2 && current.status === AsyncTaskStatus.FAILED) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    worker.stop();

    assert.strictEqual(current.retryCount, 2, '应按 maxRetries=2 重试两次');
    assert.strictEqual(current.status, AsyncTaskStatus.FAILED, '重试用尽后应为失败状态');
    assert.ok(current.error, '应保留最后一次错误信息');
  });

  it('should stop polling when worker stops', async () => {
    const mgr = new AsyncTaskManager();
    const provider = new MockProvider();
    const worker = new AgnesVideoWorker(mgr, provider, { intervalMs: 50, maxAttempts: 100 });

    const task = mgr.submit({
      executionId: 'exec-3', workflowId: 'wf-1',
      providerId: 'agnes', nodeId: 'video-1', submitParams: {},
    });
    mgr.start(task.taskId);

    worker.start();
    await new Promise((r) => setTimeout(r, 80));
    worker.stop();

    assert.strictEqual(worker.isRunning, false);
  });
});
