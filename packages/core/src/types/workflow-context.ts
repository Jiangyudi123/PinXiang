import { DataType } from './data-types.ts';
import type { NodeResult } from './execution-types.ts';

/**
 * 素材条目 — 记录用户上传的原始素材
 */
export interface MaterialEntry {
  id: string;
  type: DataType.IMAGE | DataType.VIDEO | DataType.AUDIO | DataType.FILE;
  name: string;
  url: string;       // 远程 URL 或本地路径
  uploadedAt: number;
  metadata?: Record<string, unknown>;
}

/**
 * Prompt 条目 — 记录每次生成的 Prompt 及上下文
 */
export interface PromptEntry {
  id: string;
  text: string;
  source: "manual" | "auto" | "optimized";
  iteration: number;  // 第几次迭代
  createdAt: number;
  feedback?: "good" | "bad" | null;
}

/**
 * 参数快照 — 记录每次生成的参数配置
 */
export interface ParamsSnapshot {
  id: string;
  iteration: number;
  modelId: string;
  params: Record<string, unknown>;
  createdAt: number;
}

/**
 * 模型选择记录
 */
export interface ModelSelection {
  modelId: string;
  providerId: string;
  selectedAt: number;
}

/**
 * 生成结果条目
 */
export interface GenerationResult {
  id: string;
  iteration: number;
  versionId: string;
  modelId: string;
  promptId: string;
  paramsSnapshotId: string;
  outputUrl: string;
  outputType: DataType.IMAGE | DataType.VIDEO;
  durationMs: number;
  status: "success" | "failed" | "cancelled";
  error?: string;
  createdAt: number;
}

/**
 * 生成版本 — 每次生成的唯一标识和元数据
 */
export interface GenerationVersion {
  id: string;
  versionId: string;
  iteration: number;
  executionId: string;
  nodeId: string;
  promptId: string;
  paramsSnapshotId: string;
  modelId: string;
  outputUrl: string;
  outputType: DataType.IMAGE | DataType.VIDEO;
  status: "success" | "failed" | "cancelled" | "pending";
  feedback?: "good" | "bad" | null;
  feedbackComment?: string;
  createdAt: number;
  completedAt?: number;
}

/**
 * 用户反馈条目
 */
export interface UserFeedback {
  id: string;
  resultId: string;
  rating: "good" | "bad";
  comment?: string;
  optimizationDirection?: "prompt" | "params" | "model";
  createdAt: number;
}

/**
 * WorkflowContext — 工作流完整生命周期数据
 * 
 * 在整个工作流执行期间积累，供后续节点读取和决策使用。
 * 支持"循环优化"场景：结果不满意时从上下文中取出历史数据调整参数。
 */
export class WorkflowContext {
  readonly workflowId: string;
  readonly taskId: string;
  createdAt: number;

  /** 输入的原始素材 */
  materials: MaterialEntry[];
  /** Prompt 历史（每次生成的 Prompt） */
  promptHistory: PromptEntry[];
  /** 参数历史（每次生成的参数快照） */
  paramsHistory: ParamsSnapshot[];
  /** 当前选中的模型 */
  currentModel: ModelSelection | null;
  /** 生成结果列表 */
  generationResults: GenerationResult[];
  /** 生成版本详情（完整版） */
  generationVersions: GenerationVersion[];
  /** 用户反馈列表 */
  feedbacks: UserFeedback[];
  /** 用户输入缓存（HumanInputNode 等待的数据） */
  pendingInputs: Map<string, unknown>;
  /** 执行历史日志 */
  history: Array<{ nodeId: string; timestamp: number; results: import('./execution-types.ts').NodeResult[] }>;

  constructor(workflowId: string, taskId: string) {
    this.workflowId = workflowId;
    this.taskId = taskId;
    this.createdAt = Date.now();
    this.materials = [];
    this.promptHistory = [];
    this.paramsHistory = [];
    this.currentModel = null;
    this.generationResults = [];
    this.generationVersions = [];
    this.feedbacks = [];
    this.pendingInputs = new Map();
    this.history = [];
  }

  /** 添加素材 */
  addMaterial(entry: Omit<MaterialEntry, "id" | "uploadedAt">): MaterialEntry {
    const material: MaterialEntry = {
      ...entry,
      id: crypto.randomUUID(),
      uploadedAt: Date.now(),
    };
    this.materials.push(material);
    return material;
  }

  /** 添加 Prompt */
  addPrompt(entry: Omit<PromptEntry, "id" | "createdAt">): PromptEntry {
    const prompt: PromptEntry = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    this.promptHistory.push(prompt);
    return prompt;
  }

  /** 添加参数快照 */
  addParams(entry: Omit<ParamsSnapshot, "id" | "createdAt">): ParamsSnapshot {
    const snapshot: ParamsSnapshot = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    this.paramsHistory.push(snapshot);
    return snapshot;
  }

  /** 设置当前模型 */
  setCurrentModel(selection: ModelSelection): void {
    this.currentModel = selection;
  }

  /** 记录生成结果 */
  addResult(entry: Omit<GenerationResult, "id" | "createdAt">): GenerationResult {
    const result: GenerationResult = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    this.generationResults.push(result);
    return result;
  }

  /** 添加生成版本 */
  addGenerationVersion(entry: Omit<GenerationVersion, "id" | "createdAt">): GenerationVersion {
    const version: GenerationVersion = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    this.generationVersions.push(version);
    return version;
  }

  /** 记录用户反馈 */
  addFeedback(entry: Omit<UserFeedback, "id" | "createdAt">): UserFeedback {
    const feedback: UserFeedback = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    this.feedbacks.push(feedback);
    return feedback;
  }

  /** 获取最新 Prompt */
  latestPrompt(): PromptEntry | undefined {
    return this.promptHistory[this.promptHistory.length - 1];
  }

  /** 获取最新参数快照 */
  latestParams(): ParamsSnapshot | undefined {
    return this.paramsHistory[this.paramsHistory.length - 1];
  }

  /** 获取最新生成结果 */
  latestResult(): GenerationResult | undefined {
    return this.generationResults[this.generationResults.length - 1];
  }

  /** 获取最新用户反馈 */
  latestFeedback(): UserFeedback | undefined {
    return this.feedbacks[this.feedbacks.length - 1];
  }

  /** 获取指定迭代的 Prompt */
  getPromptByIteration(iteration: number): PromptEntry | undefined {
    return this.promptHistory.find((p) => p.iteration === iteration);
  }

  /** 获取指定迭代的生成结果 */
  getResultByIteration(iteration: number): GenerationResult | undefined {
    return this.generationResults.find((r) => r.iteration === iteration);
  }

  /** 获取指定版本的详情 */
  getVersion(versionId: string): GenerationVersion | undefined {
    return this.generationVersions.find((v) => v.versionId === versionId);
  }

  /** 序列化（用于保存/传输） */
  serialize(): Record<string, unknown> {
    return {
      workflowId: this.workflowId,
      taskId: this.taskId,
      createdAt: this.createdAt,
      materials: this.materials,
      promptHistory: this.promptHistory,
      paramsHistory: this.paramsHistory,
      currentModel: this.currentModel,
      generationResults: this.generationResults,
      generationVersions: this.generationVersions,
      feedbacks: this.feedbacks,
      pendingInputs: Array.from(this.pendingInputs.entries()),
      history: this.history,
    };
  }

  /** 从快照恢复 */
  static deserialize(data: Record<string, unknown>): WorkflowContext {
    const ctx = new WorkflowContext(
      String(data.workflowId ?? ""),
      String(data.taskId ?? crypto.randomUUID()),
    );
    ctx.createdAt = Number(data.createdAt ?? Date.now());
    ctx.materials = (data.materials as MaterialEntry[]) ?? [];
    ctx.promptHistory = (data.promptHistory as PromptEntry[]) ?? [];
    ctx.paramsHistory = (data.paramsHistory as ParamsSnapshot[]) ?? [];
    ctx.currentModel = data.currentModel as ModelSelection | null ?? null;
    ctx.generationResults = (data.generationResults as GenerationResult[]) ?? [];
    ctx.generationVersions = (data.generationVersions as GenerationVersion[]) ?? [];
    ctx.feedbacks = (data.feedbacks as UserFeedback[]) ?? [];
    ctx.pendingInputs = new Map((data.pendingInputs as [string, unknown][]) ?? []);
    ctx.history = (data.history as typeof ctx.history) ?? [];
    return ctx;
  }
}
