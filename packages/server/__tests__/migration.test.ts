import { describe, it, before, after } from "node:test";
import { strict as assert } from "node:assert";
import { DatabaseSync } from "node:sqlite";
import * as fs from "node:fs";
import { MigrationRunner } from "../src/storage/Migration.ts";

const TEST_DB = "./__tests__/.tmp-migration-" + process.pid + ".db";

function cleanup() {
  if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
}

describe("MigrationRunner", () => {
  let db: DatabaseSync;
  let runner: MigrationRunner;

  before(() => {
    cleanup();
    db = new DatabaseSync(TEST_DB);
    runner = new MigrationRunner(db);
  });

  after(() => {
    db.close();
    cleanup();
  });

  it("初始版本应为 0", () => {
    assert.strictEqual(runner.getCurrentVersion(), 0);
  });

  it("应应用按版本排序的迁移", () => {
    let applied1 = false;
    let applied2 = false;

    runner.register({
      version: 1,
      name: "create_users",
      up: (db) => {
        applied1 = true;
        db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT)");
      },
    });

    runner.register({
      version: 2,
      name: "create_posts",
      up: (db) => {
        applied2 = true;
        db.exec("CREATE TABLE posts (id TEXT PRIMARY KEY, user_id TEXT, body TEXT)");
      },
    });

    runner.run();

    assert.ok(applied1, "v1 should be applied");
    assert.ok(applied2, "v2 should be applied");
    assert.strictEqual(runner.getCurrentVersion(), 2);

    // 验证表存在
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as Array<{ name: string }>);
    const tableNames = tables.map((t) => t.name);
    assert.ok(tableNames.includes("users"));
    assert.ok(tableNames.includes("posts"));
    assert.ok(tableNames.includes("schema_migrations"));
  });

  it("重复运行相同迁移不应再次执行 up 回调", () => {
    let runCount = 0;
    runner.register({
      version: 3,
      name: "add_index",
      up: (db) => {
        runCount++;
        db.exec("CREATE INDEX idx_users_name ON users(name)");
      },
    });

    // 第一次运行：v3 未记录，应执行
    runner.run();
    assert.strictEqual(runCount, 1, "v3 should run once on first call");

    // 第二次运行：v3 已记录，不应再次执行
    runner.run();
    assert.strictEqual(runCount, 1, "v3 should NOT re-run on second call");
  });

  it("getCurrentVersion 应返回正确的版本号", () => {
    assert.strictEqual(runner.getCurrentVersion(), 3);
  });
});
