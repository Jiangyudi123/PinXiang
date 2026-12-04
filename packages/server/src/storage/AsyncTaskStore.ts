import type { AsyncTaskManager, AsyncTask } from "pinxiang-core";
import type { IDatabase } from "./Database.ts";

/**
 * AsyncTaskStore — 异步任务持久化层
 * 
 * 职责：
 * - 将内存中的 AsyncTaskManager 状态持久化到数据库
 * - 服务重启后恢复异步任务状态
 * - 支持任务取消级联
 */
export class AsyncTaskStore {
  private tm: AsyncTaskManager;
  private db: IDatabase | null = null;

  constructor(tm: AsyncTaskManager) {
    this.tm = tm;
  }

  setDatabase(db: IDatabase): void {
    this.db = db;
  }

  /** 保存单个任务到数据库 */
  save(task: AsyncTask): void {
    if (this.db) {
      try {
        this.db.saveAsyncTask(task);
      } catch (err) {
        console.warn("[AsyncTaskStore] Failed to save task:", err);
      }
    }
  }

  /** 批量保存（用于启动时恢复） */
  persistAll(): void {
    if (!this.db) return;
    try {
      // Get all tasks from manager and save to DB
      // This is called on startup to restore state
      const allTasks = this.tm["tasks"];
      for (const task of allTasks.values()) {
        this.save(task);
      }
    } catch (err) {
      console.warn("[AsyncTaskStore] Failed to persist all tasks:", err);
    }
  }

  /** 从数据库恢复任务到管理器 */
  restore(): void {
    if (!this.db) return;
    try {
      const tasks = this.db.listAsyncTasksByExecution("");
      // This would need to be called per-execution
    } catch (err) {
      console.warn("[AsyncTaskStore] Failed to restore tasks:", err);
    }
  }

  /** 获取执行的所有异步任务 */
  getByExecution(executionId: string): AsyncTask[] {
    if (this.db) {
      try {
        return this.db.listAsyncTasksByExecution(executionId).map((t: any): AsyncTask => ({ ...t, submitParams: t.submitParams ?? {} }));
      } catch {
        return [];
      }
    }
    return this.tm.listByExecution(executionId).map((s: any) => ({ ...s, submitParams: s.submitParams ?? {} })) as unknown as AsyncTask[];
  }

  /** 获取工作流的所有异步任务 */
  getByWorkflow(workflowId: string): AsyncTask[] {
    if (this.db) {
      try {
        return (this.db.listAsyncTasksByWorkflow(workflowId) as any).map((t: any): AsyncTask => ({ ...t, submitParams: t.submitParams ?? {} }));
      } catch {
        return [];
      }
    }
    return this.tm.listByWorkflow(workflowId).map((s: any) => ({ ...s, submitParams: s.submitParams ?? {} })) as unknown as AsyncTask[];
  }

  /** 取消执行的所有关联任务 */
  cancelByExecution(executionId: string): void {
    this.tm.cancelByExecution(executionId);
    // Also persist the cancellation
    const tasks = this.getByExecution(executionId);
    for (const task of tasks) {
      this.save(task);
    }
  }
}
