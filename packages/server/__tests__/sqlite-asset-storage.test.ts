import { describe, it, before, after } from "node:test";
import { strict as assert } from "node:assert";
import { DatabaseSync } from "node:sqlite";
import * as fs from "node:fs";
import { SqliteAssetStorage } from "../src/storage/SqliteAssetStorage.ts";
import type { IAssetStorage } from "pinxiang-core";

// Unique DB per test file using PID + suffix
const TEST_DB = "./__tests__/.tmp-sqlite-assets-" + process.pid + "-asset" + ".db";
const TEST_DIR = "./__tests__/.tmp-sqlite-assets-dir-" + process.pid + "-asset";

function cleanup() {
  if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  if (fs.existsSync(TEST_DIR)) fs.rmSync(TEST_DIR, { recursive: true, force: true });
}

describe("SqliteAssetStorage", () => {
  let storage: IAssetStorage;
  let db: DatabaseSync | null = null;

  before(() => {
    cleanup();
    fs.mkdirSync(TEST_DIR, { recursive: true });
    db = new DatabaseSync(TEST_DB);
    storage = new SqliteAssetStorage(db, TEST_DIR);
  });

  after(() => {
    if (db) { try { db.close(); } catch {} db = null; }
    cleanup();
  });

  it("should implement IAssetStorage interface", () => {
    assert.ok(typeof (storage as any).upload === "function");
    assert.ok(typeof (storage as any).get === "function");
    assert.ok(typeof (storage as any).list === "function");
    assert.ok(typeof (storage as any).delete === "function");
    assert.ok(typeof (storage as any).getFilePath === "function");
  });

  it("upload should save image to SQLite and filesystem", () => {
    const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4E, 0x47]);
    const result = storage.upload({ buffer: PNG_HEADER, name: "test.png", mimeType: "image/png", type: "image" });
    assert.ok(result.assetId);
    assert.ok(result.url.startsWith("/api/assets/"));
    assert.strictEqual(result.type, "image");
    assert.strictEqual(result.mimeType, "image/png");
    assert.strictEqual(result.size, 4);
    assert.ok(result.createdAt > 0);
    const filePath = storage.getFilePath(result.assetId);
    assert.ok(filePath);
    assert.ok(fs.existsSync(filePath));
    const asset = storage.get(result.assetId);
    assert.ok(asset);
    assert.strictEqual(asset!.name, "test.png");
    assert.strictEqual(asset!.type, "image");
  });

  it("list should return assets from SQLite and memory cache", () => {
    storage.upload({ buffer: Buffer.from([1, 2]), name: "a.png", type: "image" });
    storage.upload({ buffer: Buffer.from([3, 4]), name: "b.jpg", type: "image" });
    storage.upload({ buffer: Buffer.from([5, 6]), name: "c.mp4", type: "video" });
    const all = storage.list();
    assert.ok(all.length >= 3);
    const images = storage.listByType("image");
    assert.ok(images.length >= 2);
    for (const a of images) assert.strictEqual(a.type, "image");
    const videos = storage.listByType("video");
    assert.ok(videos.length >= 1);
    for (const a of videos) assert.strictEqual(a.type, "video");
  });

  it("delete should remove file and SQLite record", () => {
    const result = storage.upload({ buffer: Buffer.from("delete-me"), name: "to-delete.txt", type: "file" });
    assert.ok(storage.get(result.assetId));
    const deleted = storage.delete(result.assetId);
    assert.ok(deleted);
    assert.strictEqual(storage.get(result.assetId), null);
  });

  it("delete non-existent ID should return false", () => {
    assert.strictEqual(storage.delete("nonexistent-id"), false);
  });

  it("should recover assets from filesystem after restart", () => {
    const result = storage.upload({ buffer: Buffer.from([0x89, 0x50]), name: "recover.png", type: "image" });
    const originalId = result.assetId;
    if (db) { db.close(); db = null; }
    db = new DatabaseSync(TEST_DB);
    const freshStorage = new SqliteAssetStorage(db, TEST_DIR);
    (freshStorage as any).fileAssets.clear();
    const recovered = freshStorage.get(originalId);
    assert.ok(recovered, "should recover from filesystem");
    assert.strictEqual(recovered!.name, "recover.png");
    if (db) { db.close(); db = null; }
  });

  it("metadata should persist correctly", () => {
    const result = storage.upload({ buffer: Buffer.from("meta-test"), name: "meta.txt", type: "file", metadata: { source: "upload", tags: ["test"] } });
    const asset = storage.get(result.assetId);
    assert.deepStrictEqual(asset!.metadata, { source: "upload", tags: ["test"] });
  });
});
