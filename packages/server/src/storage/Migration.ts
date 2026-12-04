/**
 * Schema Migration System
 *
 * 职责：
 * - 自动检测并应用数据库 schema 升级
 * - 记录 migration 版本历史
 * - 支持回滚（未来）
 *
 * 表：schema_migrations
 *   version INTEGER PRIMARY KEY,
 *   name TEXT NOT NULL,
 *   applied_at INTEGER NOT NULL
 */

import { DatabaseSync } from "node:sqlite";
import type { DatabaseSync as DatabaseType } from "node:sqlite";

export interface Migration {
  version: number;
  name: string;
  up(db: DatabaseSync): void;
  down?(db: DatabaseSync): void;
}

export class MigrationRunner {
  private db: DatabaseSync;
  private migrations: Migration[] = [];

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  register(migration: Migration): void {
    this.migrations.push(migration);
  }

  /** 注册所有迁移并按版本号排序执行 */
  run(): void {
    this._ensureMigrationTable();
    const applied = this._getAppliedVersions();
    const pending = this.migrations.filter((m) => !applied.includes(m.version));
    pending.sort((a, b) => a.version - b.version);

    for (const migration of pending) {
      console.log(`[Migration] Applying v${migration.version}: ${migration.name}`);
      migration.up(this.db);
      this._recordApplied(migration.version, migration.name);
    }

    if (pending.length > 0) {
      console.log(`[Migration] Applied ${pending.length} migration(s)`);
    } else {
      console.log(
        `[Migration] No migrations to apply (current: v${applied[applied.length - 1] ?? 0})`,
      );
    }
  }

  /** 获取当前已应用的最高版本 */
  getCurrentVersion(): number {
    this._ensureMigrationTable();
    const rows = this.db
      .prepare("SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1")
      .all() as Array<{ version: number }>;
    return rows.length > 0 ? rows[0].version : 0;
  }

  // ========== 私有方法 ==========

  private _ensureMigrationTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at INTEGER NOT NULL
      );
    `);
  }

  private _getAppliedVersions(): number[] {
    const rows = this.db
      .prepare("SELECT version FROM schema_migrations")
      .all() as Array<{ version: number }>;
    return rows.map((r) => r.version);
  }

  private _recordApplied(version: number, name: string): void {
    this.db
      .prepare(
        "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
      )
      .run(version, name, Date.now());
  }
}
