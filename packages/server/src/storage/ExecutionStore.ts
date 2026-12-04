import type { WorkflowExecutionState, NodeExecutionState, NodeResult } from "pinxiang-core";
import { ExecutionStatus } from "pinxiang-core";
import type { IDatabase } from "./Database.ts";
import type { GenerationVersion } from "pinxiang-core";

/**
 * ExecutionRecord — 执行记录
 */
export interface ExecutionRecord {
  executionId: string;
  workflowId: string;
  userId?: string;
  taskId: string;
  startedAt: number;
  status: ExecutionStatus;
  nodeIdStates: Map<string, NodeExecutionState>;
  nodeResults: Map<string, Map<string, NodeResult>>;
  logs: Array<{ ts: number; nodeId?: string; event: string; message?: string; durationMs?: number }>;
  errors: string[];
  error?: string;
  completedAt?: number;
  durationMs?: number;
  progress: number;
  fetched: boolean;
}

/**
 * ExecutionStore — 执行状态存储
 * 
 * 抽象层设计：
 * - 默认使用内存 Map（开发/测试）
 * - 可通过 setDatabase() 切换到持久化存储（SQLite/JSON文件）
 * - P18: 内存容量上限保护（防止无限增长导致 OOM）
 */
export class ExecutionStore {
  private executions: Map<string, ExecutionRecord> = new Map();
  private db: IDatabase | null = null;
  private cleanupTimer: ReturnType<typeof setTimeout> | null = null;
  // P1-5: 明确的 TTL 常量（30天）
  static readonly COMPLETED_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  static readonly CLEANUP_INTERVAL_MS = 30 * 60 * 1000; // 每30分钟扫描一次
  // P18: 内存容量上限
  static readonly MAX_IN_MEMORY = 500; // 最多保留 500 条记录在内存中
  private readonly maxInMemory: number;

  constructor(maxInMemory = ExecutionStore.MAX_IN_MEMORY) {
    this.maxInMemory = maxInMemory;
  }

  /** 设置持久化数据库后端 */
  setDatabase(db: IDatabase): void {
    this.db = db;
  }

  /**
   * 启动时把 SQLite 里的最近 N 条执行记录水合进内存 Map。
   * 之前 ExecutionStore 是纯内存的：服务重启后 /api/executions 返回 0 条，
   * 前端结果墙在切工作流/刷新后拿不到任何历史执行 → 预览图"不能常驻"。
   * 水合上限 200 条（控制内存 + Map 序列化成本），且只水合已完成/取消的记录
   * （running 状态的旧记录由 service.ts 的 recovery 逻辑单独标记为 ERROR）。
   */
  hydrateFromDatabase(maxRecent = 200): number {
    if (!this.db) return 0;
    let rows: unknown[] = [];
    try {
      rows = this.db.listExecutions() || [];
    } catch (err) {
      console.warn("[ExecutionStore] hydrateFromDatabase listExecutions failed:", err instanceof Error ? err.message : err);
      return 0;
    }
    // 按 startedAt 倒序取最近 maxRecent 条（listExecutions 已倒序，直接 slice）
    let loaded = 0;
    for (const record of (rows as ExecutionRecord[]).slice(0, maxRecent)) {
      if (!record?.executionId) continue;
      // 跳过 running/pending 的旧记录（服务重启后它们已中断，由 recovery 流程处理）
      if (record.status === "running" || record.status === "pending") continue;
      if (!this.executions.has(record.executionId)) {
        this.executions.set(record.executionId, record);
        loaded++;
      }
    }
    if (loaded > 0) console.log(`[ExecutionStore] 已从 SQLite 水合 ${loaded} 条最近执行记录`);
    return loaded;
  }

  /** 创建新的执行记录 */
  create(workflowId: string, taskId: string, userId?: string): ExecutionRecord {
    // P18: 内存容量保护 — 超过上限时清理最早的已完成记录
    if (this.executions.size >= this.maxInMemory) {
      this.evictOldest();
    }
    const record: ExecutionRecord = {
      executionId: crypto.randomUUID(),
      workflowId,
      userId,
      taskId,
      startedAt: Date.now(),
      status: ExecutionStatus.PENDING,
      nodeIdStates: new Map(),
      nodeResults: new Map(),
      logs: [],
      errors: [],
      progress: 0,
      fetched: false,
    };
    this.executions.set(record.executionId, record);
    this._persistSave(record);
    return record;
  }

  /** P18: 驱逐最早的已完成记录（内存保护） */
  private evictOldest(): void {
    let oldest: { id: string; ts: number } | null = null;
    for (const [id, record] of this.executions.entries()) {
      if (record.status === ExecutionStatus.SUCCESS || record.status === ExecutionStatus.ERROR) {
        if (!oldest || record.startedAt < oldest.ts) {
          oldest = { id, ts: record.startedAt };
        }
      }
    }
    if (oldest) {
      this.executions.delete(oldest.id);
      console.log(`[ExecutionStore] Evicted oldest record: ${oldest.id}`);
    }
  }

  /**
   * 将一条（从 SQLite 兜底读到的）记录补回内存 Map，
   * 让后续 update()（如 /retry-image 单张重出）能命中内存记录。
   */
  recover(record: ExecutionRecord): void {
    if (record?.executionId) this.executions.set(record.executionId, record);
  }

  /** 更新执行状态 */
  update(id: string, updater: (record: ExecutionRecord) => void): ExecutionRecord | null {
    const record = this.executions.get(id);
    if (!record) return null;
    updater(record);
    this._persistSave(record);
    return record;
  }

  /** 获取执行记录（支持按 executionId 或 taskId 查询） */
  get(id: string): ExecutionRecord | null {
    // 先按 executionId 查内存
    const record = this.executions.get(id);
    if (record) { record.fetched = true; return record; }
    // 服务重启后内存为空 → 兜底查 SQLite（按 executionId，再按 taskId）
    if (this.db) {
      try {
        const byId = this.db.getExecution(id);
        if (byId) { byId.fetched = true; this.executions.set(id, byId); return byId; }
        const byTask = this.db.getExecutionByTaskId(id);
        if (byTask) { byTask.fetched = true; this.executions.set(byTask.executionId, byTask); return byTask; }
      } catch { /* ignore */ }
    }
    return null;
  }

  /** 按 taskId 查找执行记录 */
  getByTaskId(taskId: string): ExecutionRecord | null {
    if (this.db) {
      try { return this.db.getExecutionByTaskId(taskId); } catch { return null; }
    }
    // 内存模式：遍历
    for (const r of this.executions.values()) {
      if (r.taskId === taskId) return r;
    }
    return null;
  }

  /** 列出所有执行记录 */
  list(): ExecutionRecord[] {
    return Array.from(this.executions.values()).sort((a, b) => b.startedAt - a.startedAt);
  }

  /** 按 workflowId 过滤 */
  listByWorkflow(workflowId: string): ExecutionRecord[] {
    return this.list().filter((r) => r.workflowId === workflowId);
  }

  /** 删除执行记录 */
  

  /** 保存生成版本到数据库 */
  saveGenerationVersion(executionId: string, version: GenerationVersion): void {
    if (this.db) {
      try {
        this.db.saveGenerationVersion(version);
      } catch (err) {
        console.warn("[ExecutionStore] Failed to save generation version:", err);
      }
    }
  }

  /** 获取执行的所有生成版本 */
  getGenerationVersions(executionId: string): GenerationVersion[] {
    if (this.db) {
      try {
        return this.db.getGenerationVersions(executionId) || [];
      } catch (err) {
        console.warn("[ExecutionStore] Failed to get generation versions:", err);
        return [];
      }
    }
    return [];
  }

  /** 保存 WorkflowContext 到执行记录 */
  saveContext(executionId: string, contextData: Record<string, unknown>): void {
    if (this.db) {
      try {
        this.db.saveContext(executionId, contextData);
      } catch (err) {
        console.warn("[ExecutionStore] Failed to save context:", err);
      }
    }
  }

  /** 获取 WorkflowContext 数据 */
  getContext(executionId: string): Record<string, unknown> | null {
    if (this.db) {
      try {
        return this.db.getContext(executionId);
      } catch (err) {
        console.warn("[ExecutionStore] Failed to get context:", err);
        return null;
      }
    }
    return null;
  }
delete(id: string): boolean {
    const deleted = this.executions.delete(id);
    if (deleted) this._persistDelete(id);
    return deleted;
  }

  /** 取消执行 */
  cancel(id: string): boolean {
    return this.update(id, (r) => {
      r.status = ExecutionStatus.CANCELLED;
      r.completedAt = Date.now();
      r.logs.push({ ts: Date.now(), event: "WORKFLOW_CANCELLED", message: "执行已被取消" });
    }) !== null;
  }

  /** 按 taskId 取消（支持通过 taskId 查询后取消） */
  cancelByTaskId(taskId: string): boolean {
    const record = this.getByTaskId(taskId);
    if (!record) return false;
    return this.cancel(record.executionId);
  }

  /** 获取当前活跃执行数 */
  get activeCount(): number {
    return Array.from(this.executions.values()).filter(
      (r) => r.status === ExecutionStatus.RUNNING || r.status === ExecutionStatus.PENDING,
    ).length;
  }

  // ========== 持久化 ==========

  private _persistSave(record: ExecutionRecord): void {
    if (!this.db) return;
    try { this.db.saveExecution(record); } catch { /* ignore */ }
  }

  private _persistDelete(id: string): void {
    if (!this.db) return;
    try { this.db.deleteExecution(id); } catch { /* ignore */ }
  }

  private _scheduleCleanup(executionId: string): void {
    setTimeout(() => {
      const record = this.executions.get(executionId);
      if (record && record.fetched && record.completedAt) {
        this.executions.delete(executionId);
        this._persistDelete(executionId);
      }
    }, ExecutionStore.COMPLETED_TTL_MS);
  }

  /** P1-5: 固定间隔定期清理过期记录 */
  private _periodicCleanup(): void {
    const now = Date.now();
    for (const [id, record] of this.executions) {
      // 清理已完成的记录（超过 TTL）
      if (record.completedAt && record.completedAt < now - ExecutionStore.COMPLETED_TTL_MS) {
        this.executions.delete(id);
        this._persistDelete(id);
      }
    }
    this.cleanupTimer = setTimeout(() => this._periodicCleanup(), ExecutionStore.CLEANUP_INTERVAL_MS);
  }

  /** 启动定期清理任务 */
  startCleanupTimer(): void {
    if (this.cleanupTimer) return;
    this._periodicCleanup();
  }
}
