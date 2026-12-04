import { DataType } from '../types/data-types.ts';

/**
 * 异步任务状态
 */
export enum AsyncTaskStatus {
  QUEUED = "queued",
  RUNNING = "running",
  COMPLETED = "completed",
  FAILED = "failed",
  CANCELLED = "cancelled",
}

/**
 * 异步任务记录
 */
export interface AsyncTask {
  taskId: string;
  executionId: string;
  providerId: string;
  nodeId: string;
  workflowId: string;
  status: AsyncTaskStatus;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  retryCount: number;
  maxRetries: number;
  submitParams: Record<string, unknown>;
  remoteTaskId?: string;
  error?: string;
  result?: Record<string, unknown>;
  progress: number;
  /** 下次重试时间（毫秒时间戳），null 表示立即可重试 */
  nextRetryAt?: number;
}

export interface AsyncTaskSummary {
  taskId: string;
  executionId: string;
  providerId: string;
  nodeId: string;
  workflowId: string;
  status: AsyncTaskStatus;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  progress: number;
  error?: string;
  retryCount: number;
  maxRetries: number;
  nextRetryAt?: number;
}

/**
 * AsyncTaskManager — 异步任务生命周期管理
 *
 * 职责：
 * - 提交异步任务（如视频生成）
 * - 追踪任务状态
 * - 支持取消级联（取消执行时级联取消所有关联任务）
 * - 失败重试队列（指数退避：1min  5min  15min）
 * - 查询任务结果
 */
export class AsyncTaskManager {
  private tasks: Map<string, AsyncTask> = new Map();
  private byExecution: Map<string, string[]> = new Map();
  private byWorkflow: Map<string, string[]> = new Map();

  /** 指数退避延迟档位（毫秒） */
  private static readonly RETRY_DELAYS = [60_000, 300_000, 900_000]; // 1min, 5min, 15min

  /** 提交异步任务 */
  submit(params: {
    executionId: string;
    workflowId: string;
    providerId: string;
    nodeId: string;
    submitParams: Record<string, unknown>;
    maxRetries?: number;
    remoteTaskId?: string;
  }): AsyncTask {
    const taskId = crypto.randomUUID();
    const task: AsyncTask = {
      taskId,
      executionId: params.executionId,
      workflowId: params.workflowId,
      providerId: params.providerId,
      nodeId: params.nodeId,
      status: AsyncTaskStatus.QUEUED,
      createdAt: Date.now(),
      retryCount: 0,
      maxRetries: params.maxRetries ?? 5,
      submitParams: params.submitParams,
      remoteTaskId: params.remoteTaskId,
      progress: 0,
    };
    this.tasks.set(taskId, task);
    this._index(task);
    return task;
  }

  /** 标记任务为 running */
  start(taskId: string): void {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error("AsyncTask not found: " + taskId);
    task.status = AsyncTaskStatus.RUNNING;
    task.startedAt = Date.now();
    task.nextRetryAt = undefined;
  }

  /** 标记任务为 completed */
  complete(taskId: string, result: Record<string, unknown>): void {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error("AsyncTask not found: " + taskId);
    task.status = AsyncTaskStatus.COMPLETED;
    task.completedAt = Date.now();
    task.progress = 100;
    task.result = result;
  }

  /** 标记任务为 failed（进入重试队列或最终失败） */
  fail(taskId: string, error: string): void {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error("AsyncTask not found: " + taskId);
    task.error = error;
    task.retryCount++;
    if (task.retryCount >= task.maxRetries) {
      task.status = AsyncTaskStatus.FAILED;
      task.completedAt = Date.now();
      task.progress = 0;
      task.nextRetryAt = undefined;
    } else {
      // 计算下次重试时间（指数退避）
      const delayIndex = Math.min(task.retryCount - 1, AsyncTaskManager.RETRY_DELAYS.length - 1);
      task.nextRetryAt = Date.now() + AsyncTaskManager.RETRY_DELAYS[delayIndex];
      task.status = AsyncTaskStatus.QUEUED;
      task.startedAt = undefined;
      task.progress = 0;
    }
  }

  /** 重试任务（由 Worker 在 nextRetryAt 到达后调用） */
  scheduleRetry(taskId: string): void {
    const task = this.tasks.get(taskId);
    if (!task) return;
    task.status = AsyncTaskStatus.QUEUED;
    task.startedAt = undefined;
    task.error = undefined;
    task.progress = 0;
    task.nextRetryAt = undefined;
  }

  /** 获取即将到期的待重试任务 */
  getDueRetryTasks(): AsyncTask[] {
    const now = Date.now();
    return Array.from(this.tasks.values()).filter(
      (t) => t.status === AsyncTaskStatus.QUEUED && t.nextRetryAt !== undefined && t.nextRetryAt <= now,
    );
  }

  /** 查询任务 */
  get(taskId: string): AsyncTask | null {
    return this.tasks.get(taskId) ?? null;
  }

  /** 按 executionId 列出任务 */
  listByExecution(executionId: string): AsyncTaskSummary[] {
    const ids = this.byExecution.get(executionId) ?? [];
    return ids.map((id) => this._toSummary(this.tasks.get(id)!)).filter(Boolean);
  }

  /** 按 workflowId 列出任务 */
  listByWorkflow(workflowId: string): AsyncTaskSummary[] {
    const ids = this.byWorkflow.get(workflowId) ?? [];
    return ids.map((id) => this._toSummary(this.tasks.get(id)!)).filter(Boolean);
  }

  /** 获取活跃任务数 */
  get activeCount(): number {
    return Array.from(this.tasks.values()).filter(
      (t) => t.status === AsyncTaskStatus.QUEUED || t.status === AsyncTaskStatus.RUNNING,
    ).length;
  }

  /** 更新轮询进度 */
  updateProgress(taskId: string, progress: number): void {
    const task = this.tasks.get(taskId);
    if (!task) return;
    task.progress = Math.min(100, Math.max(0, progress));
  }

  /**
   * 取消执行：级联取消该执行下所有未完成的任务
   */
  cancelByExecution(executionId: string): void {
    const ids = this.byExecution.get(executionId) ?? [];
    for (const taskId of ids) {
      this.cancel(taskId);
    }
  }

  /** 检查任务是否已取消 */
  isCancelled(taskId: string): boolean {
    return this.tasks.get(taskId)?.status === AsyncTaskStatus.CANCELLED;
  }

  /** 获取所有已取消的任务ID */
  getCancelledIds(): string[] {
    return Array.from(this.tasks.values())
      .filter((t) => t.status === AsyncTaskStatus.CANCELLED)
      .map((t) => t.taskId);
  }

  /** 取消单个任务 */
  cancel(taskId: string): void {
    const task = this.tasks.get(taskId);
    if (!task) return;
    if (task.status === AsyncTaskStatus.COMPLETED || task.status === AsyncTaskStatus.FAILED || task.status === AsyncTaskStatus.CANCELLED) {
      return;
    }
    task.status = AsyncTaskStatus.CANCELLED;
    task.error = "任务已被用户取消";
    task.completedAt = Date.now();
    task.nextRetryAt = undefined;
  }

  /** 删除任务 */
  delete(taskId: string): boolean {
    const task = this.tasks.get(taskId);
    if (!task) return false;
    this.tasks.delete(taskId);
    this._unindex(task);
    return true;
  }

  /** 获取活跃任务（queued + running） */
  getActiveTasks(): AsyncTask[] {
    return Array.from(this.tasks.values()).filter(
      (t) => t.status === AsyncTaskStatus.QUEUED || t.status === AsyncTaskStatus.RUNNING,
    );
  }

  // ========== 私有方法 ==========

  private _index(task: AsyncTask): void {
    const execList = this.byExecution.get(task.executionId) ?? [];
    execList.push(task.taskId);
    this.byExecution.set(task.executionId, execList);
    const wfList = this.byWorkflow.get(task.workflowId) ?? [];
    wfList.push(task.taskId);
    this.byWorkflow.set(task.workflowId, wfList);
  }

  private _unindex(task: AsyncTask): void {
    const execList = this.byExecution.get(task.executionId);
    if (execList) {
      const idx = execList.indexOf(task.taskId);
      if (idx >= 0) execList.splice(idx, 1);
    }
    const wfList = this.byWorkflow.get(task.workflowId);
    if (wfList) {
      const idx = wfList.indexOf(task.taskId);
      if (idx >= 0) wfList.splice(idx, 1);
    }
  }

  private _toSummary(task: AsyncTask): AsyncTaskSummary {
    return {
      taskId: task.taskId,
      executionId: task.executionId,
      providerId: task.providerId,
      nodeId: task.nodeId,
      workflowId: task.workflowId,
      status: task.status,
      createdAt: task.createdAt,
      startedAt: task.startedAt,
      completedAt: task.completedAt,
      progress: task.progress,
      error: task.error,
      retryCount: task.retryCount,
      maxRetries: task.maxRetries,
      nextRetryAt: task.nextRetryAt,
    };
  }
}

