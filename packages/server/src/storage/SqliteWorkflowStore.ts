import { DatabaseSync } from "node:sqlite";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Workflow, NodeInstance, Connection } from "pinxiang-core";
import { WorkflowSerializer } from "pinxiang-core";

/**
 * SQLite 工作流存储层
 * 
 * 替代 FileSystemStore，使用 SQLite 持久化工作流数据
 */
export class SqliteWorkflowStore {
  private db: DatabaseSync | null = null;
  private workflowsTableCreated = false;

  constructor(dbPath: string) {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this._ensureTable();
  }

  private _ensureTable(): void {
    if (!this.db) return;
    // 检查表是否存在
    const exists = this.db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='workflows'"
    ).get() as { name: string } | undefined;
    
    if (!exists) {
      this.db.exec(`
        CREATE TABLE workflows (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT,
          version INTEGER NOT NULL DEFAULT 1,
          nodes TEXT NOT NULL,
          connections TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_workflows_name ON workflows(name);
        CREATE INDEX IF NOT EXISTS idx_workflows_created ON workflows(created_at DESC);
      `);
      console.log("[SqliteWorkflowStore] Created workflows table");
    }
    this.workflowsTableCreated = true;
  }

  /** 保存工作流 */
  save(workflow: Workflow): string {
    if (!this.db) throw new Error("Database not initialized");
    if (!workflow.id) {
      workflow.id = crypto.randomUUID();
    }
    workflow.updatedAt = Date.now();
    
    const data = WorkflowSerializer.serialize(workflow);
    const nodesJson = JSON.stringify(data.nodes);
    const connectionsJson = JSON.stringify(data.connections);
    
    this.db.prepare(`
      INSERT INTO workflows (id, name, description, version, nodes, connections, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name,
        description=excluded.description,
        version=excluded.version,
        nodes=excluded.nodes,
        connections=excluded.connections,
        updated_at=excluded.updated_at
    `).run(
      workflow.id,
      workflow.name,
      workflow.description ?? null,
      workflow.version,
      nodesJson,
      connectionsJson,
      workflow.createdAt,
      workflow.updatedAt,
    );
    
    return workflow.id;
  }

  /** 加载工作流 */
  load(id: string): Workflow | null {
    if (!this.db) return null;
    const row = this.db.prepare(
      "SELECT * FROM workflows WHERE id = ?"
    ).get(id) as Record<string, unknown> | undefined;
    
    if (!row) return null;
    
    try {
      return {
        id: String(row.id),
        name: String(row.name),
        description: row.description ? String(row.description) : undefined,
        version: Number(row.version) ?? 1,
        nodes: JSON.parse(String(row.nodes)),
        connections: JSON.parse(String(row.connections)),
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at),
      };
    } catch {
      return null;
    }
  }

  /** 列出所有工作流 */
  list(): Workflow[] {
    if (!this.db) return [];
    const rows = this.db.prepare(
      "SELECT * FROM workflows ORDER BY created_at DESC"
    ).all() as Array<Record<string, unknown>>;
    
    return rows.map((row) => this._deserialize(row));
  }

  /** 更新工作流 */
  update(id: string, updates: Partial<Workflow>): Workflow | null {
    if (!this.db) return null;
    const existing = this.load(id);
    if (!existing) return null;
    
    const merged: Workflow = {
      ...existing,
      ...updates,
      id: existing.id,
      updatedAt: Date.now(),
    };
    
    const data = WorkflowSerializer.serialize(merged);
    
    this.db.prepare(`
      UPDATE workflows SET
        name = ?,
        description = ?,
        version = ?,
        nodes = ?,
        connections = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      merged.name,
      merged.description ?? null,
      merged.version,
      JSON.stringify(data.nodes),
      JSON.stringify(data.connections),
      merged.updatedAt,
      id,
    );
    
    return merged;
  }

  /** 删除工作流 */
  delete(id: string): boolean {
    if (!this.db) return false;
    const result = this.db.prepare(
      "DELETE FROM workflows WHERE id = ?"
    ).run(id);
    return result.changes > 0;
  }

  /** 搜索工作流（按名称） */
  search(query: string): Workflow[] {
    if (!this.db) return [];
    const rows = this.db.prepare(
      "SELECT * FROM workflows WHERE name LIKE ? ORDER BY created_at DESC"
    ).all(`%${query}%`) as Array<Record<string, unknown>>;
    
    return rows.map((row) => this._deserialize(row));
  }

  /** 私有：反序列化行数据 */
  private _deserialize(row: Record<string, unknown>): Workflow {
    return {
      id: String(row.id),
      name: String(row.name),
      description: row.description ? String(row.description) : undefined,
      version: Number(row.version) ?? 1,
      nodes: JSON.parse(String(row.nodes)),
      connections: JSON.parse(String(row.connections)),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  /** 关闭数据库连接 */
  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}
