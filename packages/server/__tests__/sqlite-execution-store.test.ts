import { describe, it, before, after, afterEach } from "node:test";
import { strict as assert } from "node:assert";
import { DatabaseSync } from "node:sqlite";
import * as fs from "node:fs";
import { ExecutionStore, type ExecutionRecord } from "../src/storage/ExecutionStore.ts";
import { SQLiteDatabase, MemoryDatabase } from "../src/storage/Database.ts";
import { ExecutionStatus } from "pinxiang-core";

const THIS_FILE = "sqlite-execution-store";

describe("SQLiteDatabase (group-A)", () => {
  let db: SQLiteDatabase;
  const DB_PATH = "./__tests__/.tmp-sqlite-exec-" + THIS_FILE + "-a-" + process.pid + ".db";

  before(async () => {
    if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
    db = new SQLiteDatabase({ dbPath: DB_PATH });
    await db.init();
  });

  after(() => {
    db.close();
    if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
  });

  afterEach(() => {
    // Clear all execution records between tests for isolation
    try { db["db"]!.exec("DELETE FROM executions"); } catch {}
  });

  it("init should create tables", () => {
    const tables = (db["db"] as DatabaseSync).prepare(
      "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
    ).all() as Array<{ name: string }>;
    const names = tables.map((t) => t.name);
    assert.ok(names.includes("schema_migrations"));
    assert.ok(names.includes("executions"));
  });

  it("saveExecution should persist records", () => {
    const record: ExecutionRecord = {
      executionId: "test-exec-1", workflowId: "wf-1", taskId: "task-1",
      startedAt: Date.now(), status: ExecutionStatus.RUNNING,
      nodeIdStates: new Map(), nodeResults: new Map(),
      logs: [], errors: [], progress: 50, fetched: false,
    };
    db.saveExecution(record);
    const retrieved = db.getExecution("test-exec-1");
    assert.ok(retrieved);
    assert.strictEqual(retrieved!.executionId, "test-exec-1");
    assert.strictEqual(retrieved!.workflowId, "wf-1");
    assert.strictEqual(retrieved!.status, ExecutionStatus.RUNNING);
  });

  it("getExecution should return null for nonexistent ID", () => {
    assert.strictEqual(db.getExecution("nonexistent"), null);
  });

  it("listExecutions should return in descending order", () => {
    const now = Date.now();
    db.saveExecution({ executionId: "e-old", workflowId: "wf-1", taskId: "t1", startedAt: now - 5000, status: ExecutionStatus.SUCCESS, nodeIdStates: new Map(), nodeResults: new Map(), logs: [], errors: [], progress: 100, fetched: false });
    db.saveExecution({ executionId: "e-new", workflowId: "wf-1", taskId: "t2", startedAt: now, status: ExecutionStatus.PENDING, nodeIdStates: new Map(), nodeResults: new Map(), logs: [], errors: [], progress: 0, fetched: false });
    const list = db.listExecutions();
    assert.strictEqual(list.length, 2, "Expected 2 records, got: " + list.length);
    assert.strictEqual(list[0].executionId, "e-new", "Most recent should be first");
    assert.strictEqual(list[1].executionId, "e-old", "Oldest should be second");
  });

  it("deleteExecution should delete records", () => {
    db.saveExecution({ executionId: "to-delete", workflowId: "wf-1", taskId: "t", startedAt: Date.now(), status: ExecutionStatus.PENDING, nodeIdStates: new Map(), nodeResults: new Map(), logs: [], errors: [], progress: 0, fetched: false });
    assert.ok(db.getExecution("to-delete"));
    assert.ok(db.deleteExecution("to-delete"));
    assert.strictEqual(db.getExecution("to-delete"), null);
    assert.strictEqual(db.deleteExecution("to-delete"), false);
  });
});

describe("ExecutionStore with SQLite (group-B)", () => {
  let store: ExecutionStore;
  let db: SQLiteDatabase;
  const DB_PATH = "./__tests__/.tmp-sqlite-exec-" + THIS_FILE + "-b-" + process.pid + ".db";

  before(async () => {
    if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
    db = new SQLiteDatabase({ dbPath: DB_PATH });
    await db.init();
    store = new ExecutionStore();
    store.setDatabase(db);
  });

  after(() => {
    db.close();
    if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
  });



  it("create should persist to SQLite", () => {
    const summary = store.create("wf-1", "task-1", "user-1");
    assert.ok(summary.executionId);
    assert.strictEqual(summary.workflowId, "wf-1");
    assert.strictEqual(summary.userId, "user-1");
    assert.strictEqual(summary.status, ExecutionStatus.PENDING);
  });

  it("get should read from memory cache", () => {
    const summary = store.create("wf-get", "task-get");
    const retrieved = store.get(summary.executionId);
    assert.ok(retrieved);
    assert.strictEqual(retrieved!.executionId, summary.executionId);
    assert.strictEqual(retrieved!.workflowId, "wf-get");
  });

  it("list should include all records", () => {
    store.create("wf-a", "ta");
    store.create("wf-b", "tb");
    const list = store.list();
    assert.ok(list.length >= 3);
  });

  it("cancel should update status and persist", () => {
    const summary = store.create("wf-cancel", "task-cancel");
    store.cancel(summary.executionId);
    const updated = store.get(summary.executionId);
    assert.strictEqual(updated!.status, ExecutionStatus.CANCELLED);
    assert.ok(updated!.completedAt);
  });
});

describe("MemoryDatabase fallback", () => {
  it("MemoryDatabase should work correctly", () => {
    const memDb = new MemoryDatabase();
    memDb.saveExecution({ executionId: "mem-1", workflowId: "wf-1", taskId: "t1", startedAt: Date.now(), status: ExecutionStatus.PENDING, nodeIdStates: new Map(), nodeResults: new Map(), logs: [], errors: [], progress: 0, fetched: false });
    const retrieved = memDb.getExecution("mem-1");
    assert.ok(retrieved);
    assert.strictEqual(retrieved!.executionId, "mem-1");
    assert.strictEqual(memDb.listExecutions().length, 1);
  });
});
