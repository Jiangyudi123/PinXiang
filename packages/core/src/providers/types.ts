import { DataType } from '../types/data-types.ts';

/** Provider 接口定义——所有 AI API 适配器必须实现此接口 */
export interface IApiProvider {
  /** Provider 唯一标识 */
  readonly providerId: string;
  /** Provider 显示名称 */
  readonly name: string;

  /**
   * 执行 API 调用
   */
  execute(
    inputs: Record<string, unknown>,
    options?: ProviderOptions,
  ): Promise<ApiExecutionResult>;

  /**
   * 查询异步任务状态
   */
  queryStatus(taskId: string): Promise<TaskStatus>;
}

/** Provider 配置选项 */
export interface ProviderOptions {
  apiKey?: string;
  apiEndpoint?: string;
  timeoutMs?: number;
  retryCount?: number;
}

/** API 执行结果 */
export interface ApiExecutionResult {
  success: boolean;
  taskId?: string;
  result?: Record<string, NodeOutput>;
  rawResponse?: unknown;
  error?: string;
  durationMs?: number;
}

/** 单个端口的 API 输出 */
export interface NodeOutput {
  type: DataType;
  value: unknown;
  metadata?: Record<string, unknown>;
}

/** 任务状态 */
export interface TaskStatus {
  taskId: string;
  status: "pending" | "processing" | "completed" | "failed";
  progress?: number;
  result?: NodeOutput;
  error?: string;
}
