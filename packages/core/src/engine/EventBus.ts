import { WorkflowEvent } from '../types/event-types.ts';
import type { WorkflowEventPayload, NodeEventPayload, NodeProgressPayload } from '../types/event-types.ts';

/**
 * EventBus — 工作流事件总线
 * 
 * 设计原则：
 * 1. 发布订阅模式，解耦引擎与消费方
 * 2. 同步广播，保证事件顺序
 * 3. 按事件类型过滤订阅
 * 4. 支持一次性订阅（once）
 * 
 * 使用场景：
 * - 引擎内部：节点执行状态变更时触发
 * - API Server：推送 WebSocket 实时更新
 * - UI 层：渲染节点状态动画
 * - 日志系统：记录执行轨迹
 */
export class EventBus {
  /** 监听器映射：eventType  Set<listener> */
  private listeners: Map<string, Set<Function>> = new Map();
  /** 一次性监听器映射 */
  private onceListeners: Map<string, Set<Function>> = new Map();

  /**
   * 订阅特定事件类型
   */
  on(eventType: string, listener: (payload: unknown) => void): () => void {
    const set = this.listeners.get(eventType) ?? new Set<Function>();
    set.add(listener);
    this.listeners.set(eventType, set);

    // 返回取消订阅函数
    return () => {
      set.delete(listener);
    };
  }

  /**
   * 取消订阅
   */
  off(eventType: string, listener: (payload: unknown) => void): void {
    const set = this.listeners.get(eventType);
    if (set) {
      set.delete(listener);
    }
  }

  /**
   * 一次性订阅
   */
  once(eventType: string, listener: (payload: unknown) => void): () => void {
    const set = this.onceListeners.get(eventType) ?? new Set<Function>();
    set.add(listener);
    this.onceListeners.set(eventType, set);

    return () => {
      set.delete(listener);
    };
  }

  /**
   * 发布事件
   */
  emit(event: { type: WorkflowEvent; payload: unknown }): void {
    const { type, payload } = event;

    // 先触发一次性监听器
    const onceSet = this.onceListeners.get(type);
    if (onceSet) {
      for (const listener of onceSet) {
        try {
          listener(payload);
        } catch (err) {
          console.error(`[EventBus] Once listener error for ${type}:`, err);
        }
      }
      this.onceListeners.delete(type);
    }

    // 再触发普通监听器
    const set = this.listeners.get(type);
    if (set) {
      for (const listener of set) {
        try {
          listener(payload);
        } catch (err) {
          console.error(`[EventBus] Listener error for ${type}:`, err);
        }
      }
    }
  }

  /**
   * 便捷方法：触发工作流开始
   */
  emitWorkflowStarted(workflowId: string, taskId: string): void {
    this.emit({
      type: WorkflowEvent.WORKFLOW_STARTED,
      payload: { workflowId, taskId, timestamp: Date.now() },
    });
  }

  /**
   * 便捷方法：触发工作流完成
   */
  emitWorkflowFinished(
    workflowId: string,
    taskId: string,
    success: boolean,
    durationMs: number,
  ): void {
    this.emit({
      type: WorkflowEvent.WORKFLOW_FINISHED,
      payload: { workflowId, taskId, timestamp: Date.now(), success, durationMs },
    });
  }

  /**
   * 便捷方法：触发工作流暂停
   */
  emitWorkflowPaused(workflowId: string, taskId: string, pauseInfo: unknown): void {
    this.emit({
      type: WorkflowEvent.WORKFLOW_PAUSED,
      payload: { workflowId, taskId, timestamp: Date.now(), pauseInfo },
    });
  }

  /**
   * 便捷方法：触发节点开始
   */
  emitNodeStarted(workflowId: string, taskId: string, nodeId: string, nodeType: string): void {
    this.emit({
      type: WorkflowEvent.NODE_STARTED,
      payload: {
        workflowId, taskId, nodeId, nodeType,
        status: "running" as const,
        timestamp: Date.now(),
      },
    });
  }

  /**
   * 便捷方法：触发节点完成
   */
  emitNodeCompleted(workflowId: string, taskId: string, nodeId: string, nodeType: string, durationMs: number): void {
    this.emit({
      type: WorkflowEvent.NODE_COMPLETED,
      payload: {
        workflowId, taskId, nodeId, nodeType,
        status: "success" as const,
        durationMs,
        timestamp: Date.now(),
      },
    });
  }

  /**
   * 便捷方法：触发节点错误
   */
  emitNodeError(workflowId: string, taskId: string, nodeId: string, nodeType: string, error: string, durationMs?: number): void {
    this.emit({
      type: WorkflowEvent.NODE_ERROR,
      payload: {
        workflowId, taskId, nodeId, nodeType,
        status: "error" as const,
        error,
        durationMs,
        timestamp: Date.now(),
      },
    });
  }

  /** 触发生成开始 */
  emitGenerationStarted(workflowId: string, taskId: string, nodeId: string, generationId: string): void {
    this.emit({
      type: WorkflowEvent.GENERATION_STARTED,
      payload: { workflowId, taskId, nodeId, generationId, status: "started", timestamp: Date.now() },
    });
  }

  /** 触发生成处理中 */
  emitGenerationProcessing(workflowId: string, taskId: string, nodeId: string, generationId: string, progress: number): void {
    this.emit({
      type: WorkflowEvent.GENERATION_PROCESSING,
      payload: { workflowId, taskId, nodeId, generationId, status: "processing", progress, timestamp: Date.now() },
    });
  }

  /** 触发生成完成 */
  emitGenerationCompleted(workflowId: string, taskId: string, nodeId: string, generationId: string, resultUrl: string, durationMs: number): void {
    this.emit({
      type: WorkflowEvent.GENERATION_COMPLETED,
      payload: { workflowId, taskId, nodeId, generationId, status: "completed", resultUrl, durationMs, timestamp: Date.now() },
    });
  }

  /** 触发生成失败 */
  emitGenerationFailed(workflowId: string, taskId: string, nodeId: string, generationId: string, error: string): void {
    this.emit({
      type: WorkflowEvent.GENERATION_FAILED,
      payload: { workflowId, taskId, nodeId, generationId, status: "failed", error, timestamp: Date.now() },
    });
  }

  /**
   * P3.2: 触发节点内逐张进度（批量出图每出一张/失败一张上报一次）
   * 节点 execute() 内通过 ctx.context.emitProgress 回调 → 引擎转发到这里 → WS 广播
   */
  emitNodeProgress(payload: NodeProgressPayload): void {
    this.emit({
      type: WorkflowEvent.NODE_PROGRESS,
      payload,
    });
  }

  /**
   * 获取某个事件类型的订阅者数量
   */
  listenerCount(eventType: string): number {
    const once = this.onceListeners.get(eventType)?.size ?? 0;
    const regular = this.listeners.get(eventType)?.size ?? 0;
    return once + regular;
  }

  /**
   * 清空所有监听器
   */
  clear(): void {
    this.listeners.clear();
    this.onceListeners.clear();
  }
}
