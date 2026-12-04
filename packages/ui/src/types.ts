export interface ApiWorkflow {
  id: string;
  name: string;
  description?: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  nodes: Array<{ nodeId: string; nodeType: string; x: number; y: number; params: Record<string, unknown> }>;
  connections: Array<{ id: string; fromNodeId: string; fromPortId: string; toNodeId: string; toPortId: string }>;
}

export type NodeStatus = 'pending' | 'running' | 'success' | 'error' | 'cancelled';

export interface NodeExecutionState {
  nodeId: string;
  status: NodeStatus;
  startedAt?: number;
  completedAt?: number;
  startTime?: number;   // 兼容别名
  error?: string;
  errorMessage?: string; // 兼容别名
}

export interface ExecutionLogEntry {
  ts: number;
  nodeId?: string;
  event: string;
  durationMs?: number;
}

export interface ExecutionResult {
  executionId: string;
  workflowId: string;
  taskId: string;
  status: string;
  startedAt?: number;
  completedAt?: number;
  durationMs?: number;
  errors?: string[];
  nodeIdStates?: Record<string, NodeExecutionState>;
  nodeResults?: Record<string, Record<string, { portId: string; type: string; value: unknown; metadata?: Record<string, unknown> }>>;
  execLog?: ExecutionLogEntry[];
  // ---- 兼容字段：不同界面按不同名字取值，统一放这里 ----
  id?: string;
  logs?: any[];   // 实际是对象数组，字段名兼容所有写法
  createdAt?: number;
  errorMessage?: string;
  progress?: number;
  paused?: boolean;
  pauseInfo?: { nodeId: string; inputKey: string; description: string; timeoutMs: number };
}

// ===== Phase 9B: Task Experience Types =====

export interface TaskItem {
  taskId: string;
  prompt: string;
  workflowId?: string;
  executionId?: string;
  userId?: string;
  status: string;
  templateId?: string;
  materialIds?: string[];
  materials?: Array<{ id: string; type: string; name: string; description?: string; url: string }>;
  resultSummary?: {
    images?: string[];
    videos?: string[];
    texts?: string[];
    jsons?: unknown[];
  };
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  durationMs?: number;
  errorMessage?: string;
  progress?: number;
}

export interface TaskCreateResponse {
  taskId: string;
  workflowId: string;
  executionId: string;
  status: string;
}

export interface AssetInfo {
  assetId: string;
  url: string;
  type: string;
  name: string;
  size: number;
  mimeType: string;
  createdAt: number;
}

export interface TaskCreatePayload {
  prompt: string;
  userId?: string;
  templateId?: string;
  materialIds?: string[];
  overrides?: Record<string, Record<string, unknown>>;
}

export interface TaskDetailResult {
  task: TaskItem;
  execution?: ExecutionResult;
  workflow?: ApiWorkflow;
}

// ===== Phase 11B: Generation Lifecycle Events =====
export interface GenerationEvent {
  event: string;
  data: {
    workflowId: string;
    taskId: string;
    nodeId: string;
    generationId: string;
    status: 'started' | 'processing' | 'completed' | 'failed';
    progress?: number;
    resultUrl?: string;
    durationMs?: number;
    error?: string;
    timestamp: number;
  };
}