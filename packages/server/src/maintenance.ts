/**
 * 启动维护：数据库瘦身 + 素材目录归位
 *
 * 两件事都是"装了不管就会慢慢变糟"的问题：
 *  1) SQLite 删数据不归还空间，库会虚胖（曾经见过 213MB 里 211MB 是空地）。
 *     空闲页占比过高时在后台压缩一次。
 *  2) 上传素材历史上落在 STORAGE_DIR/images，而语义上属于 ASSETS_DIR。
 *     这里做一次性迁移，让目录名和内容对得上。
 *
 * 都可以用环境变量关掉：MAINT_VACUUM=0 / MAINT_ASSETS_MIGRATE=0
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const log = (...args: unknown[]) => console.log("[Maintenance]", ...args);
const warn = (...args: unknown[]) => console.warn("[Maintenance]", ...args);

/** 空闲页过多时压缩数据库 */
export function vacuumIfNeeded(dbPath: string): void {
  if (process.env.MAINT_VACUUM === "0") return;
  if (!fs.existsSync(dbPath)) return;

  const minMB = Number(process.env.MAINT_VACUUM_MIN_MB ?? 20);
  const ratio = Number(process.env.MAINT_VACUUM_RATIO ?? 0.25);
  const sizeMB = fs.statSync(dbPath).size / 1024 / 1024;
  if (sizeMB < minMB) {
    log(`数据库 ${sizeMB.toFixed(1)}MB，低于 ${minMB}MB 阈值，不压缩`);
    return;
  }

  const db = new DatabaseSync(dbPath);
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    const pageSize = (db.prepare("PRAGMA page_size").get() as { page_size: number }).page_size;
    const pageCount = (db.prepare("PRAGMA page_count").get() as { page_count: number }).page_count;
    const freeCount = (db.prepare("PRAGMA freelist_count").get() as { freelist_count: number }).freelist_count;
    const before = (pageSize * pageCount) / 1024 / 1024;
    const freeMB = (pageSize * freeCount) / 1024 / 1024;
    const freeRatio = freeCount / Math.max(pageCount, 1);

    if (freeRatio < ratio) {
      log(`空闲页占比 ${(freeRatio * 100).toFixed(1)}%，未达 ${(ratio * 100).toFixed(0)}%，不压缩`);
      return;
    }

    const startedAt = Date.now();
    db.exec("VACUUM");
    const afterCount = (db.prepare("PRAGMA page_count").get() as { page_count: number }).page_count;
    const after = (pageSize * afterCount) / 1024 / 1024;
    log(`数据库已压缩：${before.toFixed(0)}MB → ${after.toFixed(1)}MB（释放 ${freeMB.toFixed(0)}MB 空地，耗时 ${Date.now() - startedAt}ms）`);
  } finally {
    db.close();
  }
}

/** 把老位置的上传素材搬到 assets 目录 */
export function migrateLegacyAssets(storageDir: string, assetsDir: string): void {
  if (process.env.MAINT_ASSETS_MIGRATE === "0") return;
  if (path.resolve(storageDir) === path.resolve(assetsDir)) return;

  const legacy = path.join(storageDir, "images");
  if (!fs.existsSync(legacy)) return;

  const target = path.join(assetsDir, "images");
  fs.mkdirSync(target, { recursive: true });

  let moved = 0;
  let skipped = 0;
  for (const name of fs.readdirSync(legacy)) {
    const src = path.join(legacy, name);
    const dst = path.join(target, name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(src);
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;
    if (fs.existsSync(dst)) {
      skipped += 1;
      continue;
    }
    try {
      fs.renameSync(src, dst);
      moved += 1;
    } catch (e) {
      warn(`搬运失败 ${name}: ${(e as Error).message}`);
      skipped += 1;
    }
  }

  if (moved || skipped) {
    log(`素材目录归位：搬走 ${moved} 个，跳过 ${skipped} 个（${legacy} → ${target}）`);
  } else {
    log("素材目录已是最新，无需迁移");
  }

  try {
    if (fs.readdirSync(legacy).length === 0) fs.rmdirSync(legacy);
  } catch {
    /* 删不掉就算了，不影响运行 */
  }
}

/** 启动后调用；任何一步失败都不应该影响主流程 */
export async function runStartupMaintenance(opts: {
  dbPath: string;
  storageDir: string;
  assetsDir: string;
}): Promise<void> {
  try {
    migrateLegacyAssets(opts.storageDir, opts.assetsDir);
  } catch (e) {
    warn("素材目录迁移失败，已跳过：", (e as Error)?.message ?? e);
  }
  try {
    vacuumIfNeeded(opts.dbPath);
  } catch (e) {
    warn("数据库压缩失败，已跳过：", (e as Error)?.message ?? e);
  }
}
