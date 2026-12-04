/**
 * SQLiteDatabase — 基于 Node.js 原生 node:sqlite 的持久化数据库
 *
 * 接口与 JsonDatabase 保持兼容，通过 IDatabase 抽象层使用。
 * 零外部依赖：使用 Node.js 24+ 内置的 node:sqlite 模块。
 *
 * 表结构：
 *   schema_migrations  — 迁移版本追踪（由 MigrationRunner 管理）
 *   executions         — 工作流执行记录
 *   assets             — 资产元数据（由 SqliteAssetStorage 管理）
 */

import { DatabaseSync } from "node:sqlite";
import * as fs from "node:fs";
import * as path from "node:path";
import type { ExecutionRecord } from "./ExecutionStore.ts";
import type { GenerationVersion, NodeResult } from "pinxiang-core";
import { ExecutionStatus, DataType } from "pinxiang-core";
import { MigrationRunner, type Migration } from "./Migration.ts";

export interface DatabaseConfig {
  dbPath: string;
}

export interface IDatabase {
  init(): Promise<void>;
  saveExecution(record: ExecutionRecord): void;
  getExecution(id: string): ExecutionRecord | null;
  getExecutionByTaskId(taskId: string): ExecutionRecord | null;
  listExecutions(): ExecutionRecord[];
  deleteExecution(id: string): boolean;
  saveContext(executionId: string, data: Record<string, unknown>): void;
  getContext(executionId: string): Record<string, unknown> | null;
  saveGenerationVersion(version: GenerationVersion): void;
  getGenerationVersions(executionId: string): GenerationVersion[];
  saveAsyncTask(task: any): void;
  getAsyncTask(taskId: string): any;
  listAsyncTasksByExecution(executionId: string): any[];
  listAsyncTasksByWorkflow(workflowId: string): any[];
  updateAsyncTask(taskId: string, updater: Function): void;
  /** 暴露原始 DatabaseSync 实例，供需要直接 SQL 操作的类使用 */
  rawDb?: any;
  close(): void;
}

// ==================== MemoryDatabase ====================

/** MemoryDatabase — 无原生依赖的内存实现（测试/开发用） */
export class MemoryDatabase implements IDatabase {
  private executions: Map<string, ExecutionRecord> = new Map();
  private asyncTasks: Map<string, any> = new Map();
  // Mock _db for IDatabase compatibility (MemoryDatabase ignores SQL ops)
  private _db = { prepare: () => ({ get: () => null, run: () => ({ changes: 0 }), all: () => [] }) };

  async init(): Promise<void> {}

  saveExecution(record: ExecutionRecord): void {
    this.executions.set(record.executionId, record);
  }

  saveAsyncTask(task: any): void {
    this.asyncTasks.set(task.taskId, task);
  }

  getAsyncTask(taskId: string): any {
    return this.asyncTasks.get(taskId) ?? null;
  }

  listAsyncTasksByExecution(executionId: string): any[] {
    return Array.from(this.asyncTasks.values()).filter(t => t.executionId === executionId);
  }

  listAsyncTasksByWorkflow(workflowId: string): any[] {
    return Array.from(this.asyncTasks.values()).filter(t => t.workflowId === workflowId);
  }

  updateAsyncTask(taskId: string, updater: Function): void {
    const task = this.getAsyncTask(taskId);
    if (!task) return;
    updater(task);
    this.saveAsyncTask(task);
  }

  getExecution(id: string): ExecutionRecord | null {
    return this.executions.get(id) ?? null;
  }

  getExecutionByTaskId(taskId: string): ExecutionRecord | null {
    for (const r of this.executions.values()) {
      if (r.taskId === taskId) return r;
    }
    return null;
  }

  listExecutions(): ExecutionRecord[] {
    return Array.from(this.executions.values()).sort(
      (a, b) => b.startedAt - a.startedAt,
    );
  }

  deleteExecution(id: string): boolean {
    return this.executions.delete(id);
  }


  private contexts: Map<string, Record<string, unknown>> = new Map();

  saveContext(executionId: string, data: Record<string, unknown>): void {
    this.contexts.set(executionId, data);
  }

  getContext(executionId: string): Record<string, unknown> | null {
    return this.contexts.get(executionId) ?? null;
  }

  saveGenerationVersion(version: GenerationVersion): void {
    // Memory DB does not persist generation versions
  }

  getGenerationVersions(executionId: string): GenerationVersion[] {
    return [];
  }

    close(): void {
    this.contexts.clear();
  }
}

// ==================== SQLiteDatabase ====================

/**
 * SQLiteDatabase — 基于 node:sqlite 的生产实现
 *
 * 表：executions
 *   execution_id TEXT PRIMARY KEY,
 *   workflow_id  TEXT NOT NULL,
 *   user_id      TEXT,
 *   task_id      TEXT NOT NULL,
 *   started_at   INTEGER NOT NULL,
 *   status       TEXT NOT NULL,
 *   node_states  TEXT,
 *   node_results TEXT,
 *   logs         TEXT,
 *   errors       TEXT,
 *   error_msg    TEXT,
 *   completed_at INTEGER,
 *   duration_ms  INTEGER,
 *   progress     INTEGER DEFAULT 0,
 *   fetched      INTEGER DEFAULT 0
 */
export class SQLiteDatabase implements IDatabase {
  private db: DatabaseSync | null = null;

  /** 暴露原始 DatabaseSync 实例给需要直接 SQL 操作的类 */
  get rawDb(): DatabaseSync | null { return this.db; }
  private dbPath: string;
  private migrationRunner: MigrationRunner | null = null;

  constructor(config: DatabaseConfig) {
    this.dbPath = config.dbPath;
  }

  /** 注册迁移（在 init 之前调用） */
  registerMigration(migration: Migration): void {
    if (!this.migrationRunner) {
      // 延迟初始化 migrationRunner
      throw new Error(
        "registerMigration() must be called before init() — call init() first or use createDatabase()",
      );
    }
    this.migrationRunner.register(migration);
  }

  async init(): Promise<void> {
    const Database = DatabaseSync;
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    this.db = new Database(this.dbPath);
    this.migrationRunner = new MigrationRunner(this.db);

    // 注册所有 schema 迁移
    this.migrationRunner.register({
      version: 1,
      name: "init_executions",
      up: (db) => {
        db.exec(`
          CREATE TABLE IF NOT EXISTS executions (
            execution_id TEXT PRIMARY KEY,
            workflow_id  TEXT NOT NULL,
            user_id      TEXT,
            task_id      TEXT NOT NULL,
            started_at   INTEGER NOT NULL,
            status       TEXT NOT NULL,
            node_states  TEXT,
            node_results TEXT,
            logs         TEXT,
            errors       TEXT,
            error_msg    TEXT,
            completed_at INTEGER,
            duration_ms  INTEGER,
            progress     INTEGER DEFAULT 0,
            fetched      INTEGER DEFAULT 0
          );
          -- 生成版本表 — 记录每次 AI 生成的详细信息
          CREATE TABLE IF NOT EXISTS generation_versions (
            id           TEXT PRIMARY KEY,
            execution_id TEXT NOT NULL,
            workflow_id  TEXT NOT NULL,
            task_id      TEXT NOT NULL,
            version_id   TEXT NOT NULL,
            iteration    INTEGER NOT NULL,
            node_id      TEXT NOT NULL,
            prompt_id    TEXT,
            params_snapshot_id TEXT,
            model_id     TEXT NOT NULL,
            output_url   TEXT,
            output_type  TEXT NOT NULL,
            status       TEXT NOT NULL DEFAULT 'pending',
            feedback     TEXT,
            feedback_comment TEXT,
            created_at   INTEGER NOT NULL,
            completed_at INTEGER,
            FOREIGN KEY (execution_id) REFERENCES executions(execution_id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_executions_workflow ON executions(workflow_id);
          CREATE INDEX IF NOT EXISTS idx_executions_status   ON executions(status);
          CREATE INDEX IF NOT EXISTS idx_executions_started   ON executions(started_at DESC);
          -- 执行上下文表
          CREATE TABLE IF NOT EXISTS execution_contexts (
            execution_id TEXT PRIMARY KEY,
            data         TEXT NOT NULL DEFAULT '{}',
            created_at   INTEGER NOT NULL DEFAULT (strftime('%s','now')*1000)
          );
          CREATE INDEX IF NOT EXISTS idx_execution_contexts_exec ON execution_contexts(execution_id);
        `);
        db.exec(`
          CREATE TABLE IF NOT EXISTS async_tasks (
            task_id TEXT PRIMARY KEY,
            execution_id TEXT NOT NULL,
            workflow_id TEXT NOT NULL,
            provider_id TEXT NOT NULL,
            node_id TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'queued',
            created_at INTEGER NOT NULL,
            started_at INTEGER,
            completed_at INTEGER,
            retry_count INTEGER DEFAULT 0,
            max_retries INTEGER DEFAULT 5,
            progress INTEGER DEFAULT 0,
            error TEXT,
            result TEXT,
            submit_params TEXT,
            remote_task_id TEXT,
            next_retry_at INTEGER,
            FOREIGN KEY (execution_id) REFERENCES executions(execution_id) ON DELETE CASCADE
          );
        `);
      },
    });

    // Migration v2: provider_configs — per-provider API key storage (XOR obfuscated)
    this.migrationRunner.register({
      version: 2,
      name: "provider_configs",
      up: (db) => {
        db.exec(`
          CREATE TABLE IF NOT EXISTS provider_configs (
            id          TEXT PRIMARY KEY,
            name        TEXT NOT NULL DEFAULT '',
            api_key     TEXT NOT NULL DEFAULT '',
            api_url     TEXT NOT NULL DEFAULT '',
            extra_config TEXT NOT NULL DEFAULT '{}',
            updated_at  INTEGER NOT NULL
          );
        `);
      },
    });

    // 执行迁移
    this.migrationRunner.run();
  }

  private _serialize(record: ExecutionRecord): Record<string, unknown> {
    const nodeIdStates: Record<string, unknown> = {};
    for (const [id, state] of record.nodeIdStates) {
      nodeIdStates[id] = {
        nodeId: state.nodeId,
        status: state.status,
        startedAt: state.startedAt,
        completedAt: state.completedAt,
        error: state.error,
      };
    }
    const nodeResults: Record<string, Record<string, unknown>> = {};
    for (const [nodeId, results] of record.nodeResults) {
      nodeResults[nodeId] = {};
      for (const [portId, result] of results) {
        nodeResults[nodeId][portId] = result;
      }
    }
    return {
      execution_id: record.executionId,
      workflow_id: record.workflowId,
      user_id: record.userId ?? null,
      task_id: record.taskId,
      started_at: record.startedAt,
      status: record.status,
      node_states: JSON.stringify(nodeIdStates),
      node_results: JSON.stringify(nodeResults),
      logs: JSON.stringify(record.logs),
      errors: JSON.stringify(record.errors),
      error_msg: record.error ?? null,
      completed_at: record.completedAt ?? null,
      duration_ms: record.durationMs ?? null,
      progress: record.progress,
      fetched: record.fetched ? 1 : 0,
    };
  }

  private _deserialize(row: Record<string, unknown>): ExecutionRecord {
    return {
      executionId: String(row.execution_id),
      workflowId: String(row.workflow_id),
      userId: row.user_id ? String(row.user_id) : undefined,
      taskId: String(row.task_id),
      startedAt: Number(row.started_at),
      status: String(row.status) as ExecutionStatus,
      nodeIdStates: new Map(
        Object.entries(
          row.node_states ? JSON.parse(String(row.node_states)) : {},
        ),
      ),
      // 修复: node_results 反序列化后是嵌套普通对象 { nodeId: { portId: result } }
      // 必须将内层对象转为 Map，否则 `for (const [portId, result] of results)` 报
      // "results is not iterable"（普通对象不可迭代）
      nodeResults: (() => {
        const parsed = row.node_results ? JSON.parse(String(row.node_results)) : {};
        const outer = new Map<string, Map<string, NodeResult>>();
        for (const [nodeId, resultsObj] of Object.entries(parsed)) {
          outer.set(nodeId, new Map(
            Object.entries(resultsObj ?? {}).map(([k, v]) => [k, v as NodeResult])
          ));
        }
        return outer;
      })(),
      logs: row.logs ? JSON.parse(String(row.logs)) : [],
      errors: row.errors ? JSON.parse(String(row.errors)) : [],
      error: row.error_msg ? String(row.error_msg) : undefined,
      completedAt: row.completed_at ? Number(row.completed_at) : undefined,
      durationMs: row.duration_ms ? Number(row.duration_ms) : undefined,
      progress: Number(row.progress ?? 0),
      fetched: Boolean(row.fetched),
    };
  }

  saveExecution(record: ExecutionRecord): void {
    if (!this.db) return;
    const s = this._serialize(record);
    const cols = Object.keys(s);
    const ph = cols.map(() => "?").join(",");
    const sql =
      `INSERT INTO executions (${cols.join(",")}) VALUES (${ph}) ` +
      `ON CONFLICT(execution_id) DO UPDATE SET ` +
      `status=excluded.status, node_states=excluded.node_states, ` +
      `node_results=excluded.node_results, logs=excluded.logs, ` +
      `errors=excluded.errors, error_msg=excluded.error_msg, ` +
      `completed_at=excluded.completed_at, duration_ms=excluded.duration_ms, ` +
      `progress=excluded.progress, fetched=excluded.fetched`;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.db.prepare(sql).run(...(Object.values(s) as any));
  }

  getExecution(id: string): ExecutionRecord | null {
    if (!this.db) return null;
    const row = this.db.prepare("SELECT * FROM executions WHERE execution_id = ?").get(id);
    return row ? this._deserialize(row as Record<string, unknown>) : null;
  }

  getExecutionByTaskId(taskId: string): ExecutionRecord | null {
    if (!this.db) return null;
    const row = this.db.prepare("SELECT * FROM executions WHERE task_id = ?").get(taskId);
    return row ? this._deserialize(row as Record<string, unknown>) : null;
  }

  listExecutions(): ExecutionRecord[] {
    if (!this.db) return [];
    const rows = this.db
      .prepare("SELECT * FROM executions ORDER BY started_at DESC")
      .all();
    return (rows as Record<string, unknown>[]).map((r) => this._deserialize(r));
  }

  deleteExecution(id: string): boolean {
    if (!this.db) return false;
    const r = this.db.prepare("DELETE FROM executions WHERE execution_id = ?").run(id);
    return r.changes > 0;
  }

  

  saveGenerationVersion(version: GenerationVersion): void {
    if (!this.db) return;
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO generation_versions
      (id, execution_id, workflow_id, task_id, version_id, iteration, node_id,
       prompt_id, params_snapshot_id, model_id, output_url, output_type,
       status, feedback, feedback_comment, created_at, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      version.id, version.executionId, version.versionId, version.iteration,
      version.nodeId, version.promptId, version.paramsSnapshotId,
      version.modelId, version.outputUrl, version.outputType,
      version.status, version.feedback ?? null, version.feedbackComment ?? null,
      version.createdAt, version.completedAt ?? null,
    );
  }

  getGenerationVersions(executionId: string): GenerationVersion[] {
    if (!this.db) return [];
    const stmt = this.db.prepare(
      "SELECT * FROM generation_versions WHERE execution_id = ? ORDER BY iteration ASC, created_at ASC"
    );
    const rows = stmt.all(executionId) as Array<Record<string, unknown>>;
    return rows.map((row): GenerationVersion => ({
      id: row.id as string,
      versionId: row.version_id as string,
      iteration: row.iteration as number,
      executionId: row.execution_id as string,
      nodeId: row.node_id as string,
      promptId: (row.prompt_id as string) ?? "",
      paramsSnapshotId: (row.params_snapshot_id as string) ?? "",
      modelId: row.model_id as string,
      outputUrl: (row.output_url as string) ?? "",
      outputType: row.output_type as any,
      status: row.status as GenerationVersion["status"],
      feedback: (row.feedback as "good" | "bad" | null) ?? null,
      feedbackComment: (row.feedback_comment as string) ?? undefined,
      createdAt: row.created_at as number,
      completedAt: row.completed_at as number | undefined,
    }));
  }

  saveContext(executionId: string, data: Record<string, unknown>): void {
    if (!this.db) return;
    const existing = this.db.prepare("SELECT id FROM execution_contexts WHERE execution_id = ?").get(executionId);
    if (existing) {
      this.db.prepare("UPDATE execution_contexts SET data = ? WHERE execution_id = ?").run(JSON.stringify(data), executionId);
    } else {
      this.db.prepare("INSERT INTO execution_contexts (execution_id, data) VALUES (?, ?)").run(executionId, JSON.stringify(data));
    }
  }

  getContext(executionId: string): Record<string, unknown> | null {
    if (!this.db) return null;
    const row = this.db.prepare("SELECT data FROM execution_contexts WHERE execution_id = ?").get(executionId);
    if (!row || !row.data) return null;
    try {
      return JSON.parse(row.data as string);
    } catch {
      return null;
    }
  }

  saveAsyncTask(task: any): void {
    if (!this.db) return;
    this.db.prepare(
      "INSERT OR REPLACE INTO async_tasks (task_id, execution_id, workflow_id, provider_id, node_id, status, created_at, started_at, completed_at, retry_count, max_retries, progress, error, result, submit_params, remote_task_id, next_retry_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      task.taskId, task.executionId, task.workflowId, task.providerId, task.nodeId,
      task.status, task.createdAt, task.startedAt ?? null, task.completedAt ?? null,
      task.retryCount, task.maxRetries, task.progress, task.error ?? null,
      task.result ? JSON.stringify(task.result) : null,
      task.submitParams ? JSON.stringify(task.submitParams) : null,
      task.remoteTaskId ?? null, task.nextRetryAt ?? null
    );
  }

  getAsyncTask(taskId: string): any {
    if (!this.db) return null;
    const row = this.db.prepare("SELECT * FROM async_tasks WHERE task_id = ?").get(taskId);
    if (!row) return null;
    return {
      ...row,
      result: row.result ? JSON.parse(String(row.result)) : undefined,
      submitParams: row.submit_params ? JSON.parse(String(row.submit_params)) : undefined,
    };
  }

  listAsyncTasksByExecution(executionId: string): any[] {
    if (!this.db) return [];
    const rows = this.db.prepare(
      "SELECT * FROM async_tasks WHERE execution_id = ? ORDER BY created_at"
    ).all(executionId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      ...r,
      result: r.result ? JSON.parse(String(r.result)) : undefined,
      submitParams: r.submit_params ? JSON.parse(String(r.submit_params)) : undefined,
    }));
  }

  listAsyncTasksByWorkflow(workflowId: string): any[] {
    if (!this.db) return [];
    const rows = this.db.prepare(
      "SELECT * FROM async_tasks WHERE workflow_id = ? ORDER BY created_at"
    ).all(workflowId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      ...r,
      result: r.result ? JSON.parse(String(r.result)) : undefined,
      submitParams: r.submit_params ? JSON.parse(String(r.submit_params)) : undefined,
    }));
  }

  updateAsyncTask(taskId: string, updater: Function): void {
    const task = this.getAsyncTask(taskId);
    if (!task) return;
    updater(task);
    this.saveAsyncTask(task);
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}

// ==================== 工厂函数 ====================

/**
 * 创建数据库实例
 * @param config 数据库配置
 * @returns SQLiteDatabase 实例（已 init）
 */
export async function createDatabase(config: DatabaseConfig): Promise<IDatabase> {
  const db = new SQLiteDatabase(config);
  await db.init();
  return db;
}
