/**
 * 任务队列管理器
 * 提供并发控制、优先级排序、暂停/恢复功能
 */
export interface QueuedTask {
  taskId: string;
  workflowId: string;
  priority: "normal" | "high" | "critical";
  submittedAt: number;
  position: number;
}

export interface QueueStats {
  activeCount: number;
  queuedCount: number;
  totalCapacity: number;
}

const PRIORITY_WEIGHT: Record<string, number> = {
  critical: 0,
  high: 1,
  normal: 2,
};

export class TaskQueueManager {
  private activeCount = 0;
  private queue: QueuedTask[] = [];
  private maxConcurrent: number;
  private paused = false;
  private waiters: Array<() => void> = [];

  constructor(maxConcurrent = 3) {
    this.maxConcurrent = maxConcurrent;
  }

  /** 获取任务执行许可（阻塞等待） */
  async acquire(taskId: string, workflowId: string, priority: "normal" | "high" | "critical" = "normal"): Promise<void> {
    if (this.activeCount < this.maxConcurrent && !this.paused) {
      this.activeCount++;
      return;
    }

    // 入队
    const queuedTask: QueuedTask = {
      taskId,
      workflowId,
      priority,
      submittedAt: Date.now(),
      position: this.queue.length + 1,
    };
    this.queue.push(queuedTask);
    this.queue.sort((a, b) => PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority]);

    console.log(`[TaskQueue] Task ${taskId} queued (position ${this.queue.length}, priority ${priority})`);

    // 等待许可
    await new Promise<void>((resolve) => {
      this.waiters.push(resolve);
    });
    this.activeCount++;
  }

  /** 释放许可 */
  release(): void {
    this.activeCount--;
    // 唤醒等待者
    while (this.waiters.length > 0 && this.activeCount < this.maxConcurrent) {
      const waiter = this.waiters.shift()!;
      this.activeCount++;
      waiter();
    }
  }

  /** 取消排队中的任务 */
  cancel(taskId: string): boolean {
    const idx = this.queue.findIndex((t) => t.taskId === taskId);
    if (idx !== -1) {
      this.queue.splice(idx, 1);
      return true;
    }
    return false;
  }

  /** 暂停队列 */
  pause(): void {
    this.paused = true;
  }

  /** 恢复队列 */
  resume(): void {
    this.paused = false;
    // 恢复后释放等待的任务
    while (this.waiters.length > 0 && this.activeCount < this.maxConcurrent) {
      const waiter = this.waiters.shift()!;
      this.activeCount++;
      waiter();
    }
  }

  /** 获取队列统计 */
  stats(): QueueStats {
    return {
      activeCount: this.activeCount,
      queuedCount: this.queue.length,
      totalCapacity: this.maxConcurrent,
    };
  }

  /** 获取队列内容 */
  peek(): QueuedTask[] {
    return [...this.queue];
  }

  /** 设置并发限制 */
  setMaxConcurrent(n: number): void {
    this.maxConcurrent = Math.max(1, n);
  }

  /** 调整并发限制 */
  adjust(n: number): void {
    this.setMaxConcurrent(this.maxConcurrent + n);
  }
}

/** 全局单例 */
let _instance: TaskQueueManager | null = null;

export function getTaskQueue(maxConcurrent = 3): TaskQueueManager {
  if (!_instance) {
    _instance = new TaskQueueManager(maxConcurrent);
  }
  return _instance;
}

export function resetTaskQueue(): void {
  _instance = null;
}
