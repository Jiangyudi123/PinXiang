import { DataType } from './data-types.ts';

/** 节点执行状态 */
export enum ExecutionStatus {
  PENDING   = "pending",
  RUNNING   = "running",
  SUCCESS   = "success",
  ERROR     = "error",
  CANCELLED = "cancelled",
}

/** 单个端口的执行结果 */
export interface NodeResult {
  /** 端口 ID */
  portId: string;
  /** 数据类型 */
  type: DataType;
  /** 实际数据值 */
  value: unknown;
  /** 附加元数据（如图片尺寸、来源模型等） */
  metadata?: Record<string, unknown>;
}

/** 节点级别的执行状态 */
export interface NodeExecutionState {
  nodeId: string;
  status: ExecutionStatus;
  startedAt?: number;
  completedAt?: number;
  error?: string;
  /** 该节点所有端口的输出结果 */
  results: Map<string, NodeResult>;
}

/** 工作流级别的执行上下文 */
export interface WorkflowExecutionState {
  workflowId: string;
  status: ExecutionStatus;
  nodeIdStates: Map<string, NodeExecutionState>;
  startedAt: number;
  completedAt?: number;
  error?: string;
}
