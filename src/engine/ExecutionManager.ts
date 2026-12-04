import { ExecutionStatus, type NodeExecutionState } from '../types/execution-types.ts';
import type { NodeResult } from '../types/execution-types.ts';

/**
 * ExecutionManager — 工作流执行生命周期管理器
 *
 * 职责：
 * - 创建/查询/更新/取消执行任务
 * - 管理执行状态机（pending  running  success/error/cancelled）
 * - 维护节点级执行状态与结果
 * - 支持暂停（HumanInput）与恢复
 *
 * 状态流转：
 *   pending  running  success
 *                      error
 *                      cancelled
 *   running  paused (HumanInput)  running
 */
export interface ExecutionSummary {
  executionId: string;
  workflowId: string;
  userId?: string;
  status: ExecutionStatus;
  startedAt: number;
  completedAt?: number;
  durationMs?: number;
  progress: number; // 0-100
  errorMessage?: string;
  nodeCount: number;
  completedNodeCount: number;
}

export interface ExecutionDetails extends ExecutionSummary {
  nodeIdStates: Map<string, NodeExecutionState>;
  nodeResults: Map<string, Map<string, NodeResult>>;
  logs: ExecutionLogEntry[];
}

export interface ExecutionLogEntry {
  ts: number;
  nodeId?: string;
  event: string;
  message?: string;
  durationMs?: number;
}

export class ExecutionManager {
  private executions: Map<string, ExecutionDetails> = new Map();

  /** 创建新执行任务 */
  create(workflowId: string, userId?: string): ExecutionSummary {
    const executionId = crypto.randomUUID();
    const now = Date.now();
    const details: ExecutionDetails = {
      executionId,
      workflowId,
      userId,
      status: ExecutionStatus.PENDING,
      startedAt: now,
      progress: 0,
      nodeCount: 0,
      completedNodeCount: 0,
      nodeIdStates: new Map(),
      nodeResults: new Map(),
      logs: [],
    };
    this.executions.set(executionId, details);
    this._log(executionId, 'WORKFLOW_STARTED', '执行任务已创建', undefined);
    return this._toSummary(details);
  }

  /** 按 ID 查询执行详情 */
  get(executionId: string): ExecutionDetails | null {
    return this.executions.get(executionId) ?? null;
  }

  /** 列出所有执行（按时间倒序） */
  list(): ExecutionSummary[] {
    return Array.from(this.executions.values())
      .map((d) => this._toSummary(d))
      .sort((a, b) => b.startedAt - a.startedAt);
  }

  /** 按 workflowId 过滤列表 */
  listByWorkflow(workflowId: string): ExecutionSummary[] {
    return this.list().filter((e) => e.workflowId === workflowId);
  }

  /** 更新执行状态 */
  updateStatus(executionId: string, status: ExecutionStatus): void {
    const details = this.executions.get(executionId);
    if (!details) throw new Error('Execution not found: ' + executionId);
    const prev = details.status;
    details.status = status;
    if (status === ExecutionStatus.RUNNING && prev === ExecutionStatus.PENDING) {
      this._log(executionId, 'WORKFLOW_RUNNING', '工作流开始执行');
    }
    if (status === ExecutionStatus.SUCCESS) {
      details.completedAt = Date.now();
      details.progress = 100;
      this._log(executionId, 'WORKFLOW_COMPLETED', '工作流执行完成', details.durationMs);
    }
    if (status === ExecutionStatus.ERROR) {
      details.completedAt = Date.now();
      this._log(executionId, 'WORKFLOW_ERROR', '工作流执行失败', details.durationMs);
    }
    if (status === ExecutionStatus.CANCELLED) {
      details.completedAt = Date.now();
      this._log(executionId, 'WORKFLOW_CANCELLED', '工作流已取消');
    }
  }

  /** 更新节点执行状态 */
  updateNodeState(executionId: string, nodeId: string, state: NodeExecutionState): void {
    const details = this.executions.get(executionId);
    if (!details) return;
    details.nodeIdStates.set(nodeId, state);
    details.nodeCount = Math.max(details.nodeCount, details.nodeIdStates.size);
    if (state.status === ExecutionStatus.SUCCESS || state.status === ExecutionStatus.ERROR) {
      details.completedNodeCount++;
    }
    details.progress = details.nodeCount > 0
      ? Math.round((details.completedNodeCount / details.nodeCount) * 100)
      : 0;
    this._log(executionId, state.status === ExecutionStatus.SUCCESS ? 'NODE_COMPLETED' : 'NODE_STARTED', nodeId, undefined);
  }

  /** 保存节点结果 */
  saveNodeResult(executionId: string, nodeId: string, results: Map<string, NodeResult>): void {
    const details = this.executions.get(executionId);
    if (!details) return;
    details.nodeResults.set(nodeId, results);
  }

  /** 记录日志 */
  log(executionId: string, nodeId: string, event: string, message?: string): void {
    this._log(executionId, event, message, undefined, nodeId);
  }

  /** 取消执行 */
  cancel(executionId: string): void {
    const details = this.executions.get(executionId);
    if (!details) throw new Error('Execution not found: ' + executionId);
    if (details.status !== ExecutionStatus.PENDING && details.status !== ExecutionStatus.RUNNING) {
      throw new Error('Cannot cancel execution in "' + details.status + '" state');
    }
    details.status = ExecutionStatus.CANCELLED;
    details.completedAt = Date.now();
    this._log(executionId, 'WORKFLOW_CANCELLED', '执行已被用户取消');
  }

  /** 删除执行记录 */
  delete(executionId: string): boolean {
    return this.executions.delete(executionId);
  }

  /** 获取活跃执行数 */
  get activeCount(): number {
    return Array.from(this.executions.values()).filter(
      (d) => d.status === ExecutionStatus.PENDING || d.status === ExecutionStatus.RUNNING,
    ).length;
  }

  // ========== 私有方法 ==========

  private _log(executionId: string, event: string, message?: string, durationMs?: number, nodeId?: string): void {
    const details = this.executions.get(executionId);
    if (!details) return;
    details.logs.push({ ts: Date.now(), nodeId, event, message, durationMs });
  }

  private _toSummary(d: ExecutionDetails): ExecutionSummary {
    const durationMs = d.completedAt ? d.completedAt - d.startedAt : undefined;
    return {
      executionId: d.executionId,
      workflowId: d.workflowId,
      userId: d.userId,
      status: d.status,
      startedAt: d.startedAt,
      completedAt: d.completedAt,
      durationMs,
      progress: d.progress,
      errorMessage: d.nodeIdStates.size > 0
        ? Array.from(d.nodeIdStates.values()).find((s) => s.error)?.error
        : undefined,
      nodeCount: d.nodeCount,
      completedNodeCount: d.completedNodeCount,
    };
  }
}
