import type { AsyncTaskManager, AsyncTask } from './AsyncTaskManager.ts';
import { AsyncTaskStatus } from './AsyncTaskManager.ts';
import type { IApiProvider } from '../providers/types.ts';

/**
 * 轮询结果回调
 */
export interface PollCallback {
  onComplete: (taskId: string, result: Record<string, unknown>) => void;
  onError: (taskId: string, error: string) => void;
}

/**
 * AgnesVideoWorker — 后台轮询 Agnes 视频任务
 *
 * 流程：
 * 1. 从 AsyncTaskManager 获取活跃任务（running/queued）
 * 2. 调用 Provider.queryStatus() 查询状态
 * 3. 完成后通知回调
 * 4. 失败则进入重试队列（指数退避）
 * 5. 取消的任务不再轮询
 */
export class AgnesVideoWorker {
  private running = false;
  private intervalMs: number;
  private provider: IApiProvider;
  private maxAttempts: number;
  private callbacks: PollCallback[] = [];
  private attemptCounters: Map<string, number> = new Map();
  /** 已取消的任务 ID 集合 */
  private cancelledIds: Set<string> = new Set();

  constructor(
    private taskManager: AsyncTaskManager,
    provider: IApiProvider,
    options: { intervalMs?: number; maxAttempts?: number } = {},
  ) {
    this.provider = provider;
    this.intervalMs = options.intervalMs ?? 3000;
    this.maxAttempts = options.maxAttempts ?? 40;
  }

  on(callback: PollCallback): void {
    this.callbacks.push(callback);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this._poll();
  }

  stop(): void {
    this.running = false;
  }

  get isRunning(): boolean {
    return this.running;
  }

  // ========== 私有 ==========

  private async _poll(): Promise<void> {
    if (!this.running) return;

    try {
      // 先处理到期重试任务
      this._processDueRetries();

      // 获取所有活跃任务
      const activeTasks = this._getActiveTasks();

      for (const task of activeTasks) {
        if (this.taskManager.isCancelled(task.taskId)) continue;
        await this._pollTask(task);
      }
    } catch (err) {
      console.error("[AgnesVideoWorker] poll error:", err);
    } finally {
      if (this.running) {
        setTimeout(() => this._poll(), this.intervalMs);
      }
    }
  }

  /** 处理到期的重试任务 */
  private _processDueRetries(): void {
    const dueTasks = this.taskManager.getDueRetryTasks();
    for (const task of dueTasks) {
      if (this.taskManager.isCancelled(task.taskId)) continue;
      this.taskManager.scheduleRetry(task.taskId);
      this.attemptCounters.set(task.taskId, 0);
      this._notifyError(task.taskId, "开始重试（第 " + (task.retryCount) + " 次）");
    }
  }

  private _getActiveTasks(): AsyncTask[] {
    return this.taskManager.getActiveTasks();
  }

  private async _pollTask(task: AsyncTask): Promise<void> {
    const attempt = (this.attemptCounters.get(task.taskId) ?? 0) + 1;
    this.attemptCounters.set(task.taskId, attempt);

    if (attempt > this.maxAttempts) {
      this.taskManager.fail(task.taskId, "轮询超时：超过最大尝试次数");
      this._notifyError(task.taskId, "轮询超时");
      return;
    }

    try {
      const status = await this.provider.queryStatus(task.remoteTaskId ?? task.taskId);
      this.taskManager.updateProgress(task.taskId, status.progress ?? 0);

      if (status.status === "completed") {
        this.taskManager.complete(task.taskId, (status.result ?? {}) as Record<string, unknown>);
        this._notifyComplete(task.taskId, (status.result ?? {}) as Record<string, unknown>);
      } else if (status.status === "failed") {
        this.taskManager.fail(task.taskId, status.error ?? "任务失败");
        this._notifyError(task.taskId, status.error ?? "任务失败");
      }
      // queued / processing: 继续轮询
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.taskManager.fail(task.taskId, error);
      this._notifyError(task.taskId, error);
    }
  }

  private _notifyComplete(taskId: string, result: Record<string, unknown>): void {
    for (const cb of this.callbacks) {
      try { cb.onComplete(taskId, result); } catch {}
    }
  }

  private _notifyError(taskId: string, error: string): void {
    for (const cb of this.callbacks) {
      try { cb.onError(taskId, error); } catch {}
    }
  }
}

