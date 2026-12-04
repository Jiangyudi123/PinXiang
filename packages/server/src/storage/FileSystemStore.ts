import * as fs from "node:fs";
import * as path from "node:path";
import type { Workflow } from "pinxiang-core";
import { WorkflowSerializer } from "pinxiang-core";

/**
 * 基于 JSON 文件的工作流存储层
 * Phase 1: JSON 文件存储
 * Phase 2+: 可替换为 SQLite / PostgreSQL 等
 * 
 * 核心接口：
 * - save(workflow)  string (id)
 * - load(id)  Workflow | null
 * - list()  Workflow[]
 * - delete(id)  boolean
 * - update(id, partial)  Workflow | null
 */
export class FileSystemStore {
  private storageDir: string;

  constructor(storageDir = "./data/workflows") {
    this.storageDir = storageDir;
    this._ensureDir();
  }

  private _ensureDir(): void {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
  }

  private _filePath(id: string): string {
    return path.join(this.storageDir, `${id}.json`);
  }

  /** 保存工作流 */
  save(workflow: Workflow): string {
    const id = workflow.id || crypto.randomUUID();
    workflow.id = id;
    workflow.updatedAt = Date.now();
    const data = WorkflowSerializer.serialize(workflow);
    fs.writeFileSync(this._filePath(id), JSON.stringify(data, null, 2), "utf8");
    return id;
  }

  /** 加载工作流 */
  load(id: string): Workflow | null {
    const filePath = this._filePath(id);
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    try {
      return WorkflowSerializer.deserialize(JSON.parse(raw) as Record<string, unknown>);
    } catch {
      return null;
    }
  }

  /** 列出所有工作流 */
  list(): Workflow[] {
    this._ensureDir();
    const files = fs.readdirSync(this.storageDir).filter((f) => f.endsWith(".json"));
    return files
      .map((f) => {
        try {
          const raw = fs.readFileSync(path.join(this.storageDir, f), "utf8");
          return WorkflowSerializer.deserialize(JSON.parse(raw) as Record<string, unknown>);
        } catch {
          return null;
        }
      })
      .filter((w): w is Workflow => w !== null);
  }

  /** 更新工作流 */
  update(id: string, updates: Partial<Workflow>): Workflow | null {
    const existing = this.load(id);
    if (!existing) return null;
    const merged: Workflow = { ...existing, ...updates, id: existing.id, updatedAt: Date.now() };
    const data = WorkflowSerializer.serialize(merged);
    fs.writeFileSync(this._filePath(id), JSON.stringify(data, null, 2), "utf8");
    return merged;
  }

  /** 删除工作流 */
  delete(id: string): boolean {
    const filePath = this._filePath(id);
    if (!fs.existsSync(filePath)) return false;
    fs.unlinkSync(filePath);
    return true;
  }

  /** 搜索工作流（按名称） */
  search(query: string): Workflow[] {
    return this.list().filter((w) => w.name.toLowerCase().includes(query.toLowerCase()));
  }
}
