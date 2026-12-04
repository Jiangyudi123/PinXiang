/**
 * 工作流事件类型枚举 */
export enum WorkflowEvent {
  WORKFLOW_STARTED    = "WORKFLOW_STARTED",
  WORKFLOW_FINISHED   = "WORKFLOW_FINISHED",
  WORKFLOW_PAUSED     = "WORKFLOW_PAUSED",
  WORKFLOW_CANCELLED  = "WORKFLOW_CANCELLED",
  NODE_STARTED        = "NODE_STARTED",
  NODE_COMPLETED      = "NODE_COMPLETED",
  NODE_ERROR          = "NODE_ERROR",
  GENERATION_STARTED  = "GENERATION_STARTED",
  GENERATION_PROCESSING = "GENERATION_PROCESSING",
  GENERATION_COMPLETED = "GENERATION_COMPLETED",
  GENERATION_FAILED   = "GENERATION_FAILED",
  /** P3.2: 批量出图逐张进度（每出一张/失败一张上报一次，UI 实时冒出） */
  NODE_PROGRESS       = "NODE_PROGRESS",
}

/** 工作流级别事件数据 */
export interface WorkflowEventPayload {
  workflowId: string;
  taskId: string;
  timestamp: number;
}

/** 节点级别事件数据 */
export interface NodeEventPayload extends WorkflowEventPayload {
  nodeId: string;
  nodeType: string;
  status: "running" | "success" | "error" | "paused";
  durationMs?: number;
  error?: string;
}

/** 生成生命周期事件数据 */
export interface GenerationEventPayload extends NodeEventPayload {
  generationId: string;
  iteration?: number;
  modelId?: string;
  prompt?: string;
  progress?: number;
  resultUrl?: string;
}

/** 通用工作流事件 */
export interface WorkflowEventMsg {
  type: WorkflowEvent;
  payload: WorkflowEventPayload | NodeEventPayload | NodeProgressPayload;
}

/** P3.2: 节点内逐张进度（批量出图每出一张/失败一张上报一次） */
export interface NodeProgressPayload extends NodeEventPayload {
  /** 已完成张数（含本次） */
  done: number;
  /** 总张数 */
  total: number;
  /** 本次完成的槽位号（0-based） */
  slot?: number;
  /** 本次槽位状态 */
  slotStatus?: 'ok' | 'failed';
  /** 本次槽位图 url（成功时） */
  slotUrl?: string;
}


