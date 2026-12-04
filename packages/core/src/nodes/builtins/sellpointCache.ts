/**
 * P2.1 识别缓存 — 卖点识别结果本地文件缓存
 *
 * 目标：识别一次、多平台复用。同一张产品图只跑一次 VLM 卖点识别，
 * 第二次（任何平台）直接命中缓存跳过 VLM（VLM 调用次数 = 0），
 * 省 token。N/分层/槽位仍按当前平台规格重算（缓存只存卖点识别结果）。
 *
 * 设计（二期计划 P2.1 锁定项）：
 *   - 缓存 key = 产品图 md5（本地 base64/文件算 md5；远程 URL 算 URL 字符串 md5）
 *   - 缓存目录 = D:\电商主图缓存\sellpoints\（首选），D 盘不存在/不可写时
 *     降级到 项目内 data/cache/sellpoints/ 并 warn
 *   - value = { ranked: string[], recognizedAt, source, platformAgnostic: true }
 *     （存"识别出的卖点全集"，不存平台相关分层——分层由调用方按当前 N 重算）
 *   - 7 天过期自动清理（读取时惰性清理 + 写入时顺带清扫）
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';

export const SELLPOINT_CACHE_DIR_PRIMARY = 'D:\\电商主图缓存\\sellpoints';
export const SELLPOINT_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 天

/** 8b：全局清缓存标记（true = 清完，后续 VLM 识别不写新缓存） */
let _cacheWriteDisabled = false;

/** 读取全局标记：true = 已执行"清缓存"，VLM 识别后不再写新缓存（8b） */
export function isSellpointCacheWriteDisabled(): boolean {
  return _cacheWriteDisabled;
}

/** 设置全局标记（4000 收到 /cache/clear 请求时置 true） */
export function setSellpointCacheWriteDisabled(v: boolean): void {
  _cacheWriteDisabled = v;
  console.log(`[sellpointCache] 缓存写入标记 = ${v ? '关闭（8b 模式，每次全重新识别）' : '开启（正常写缓存）'}`);
}

/** 缓存条目结构 */
export interface SellpointCacheEntry {
  key: string;           // 产品图 md5
  ranked: string[];     // 识别出的卖点全集（平台无关）
  source: string;       // 'vlm' | 'manual' | 'raw' | 'mock'
  provider?: string;    // 识别用的 provider（记录用）
  recognizedAt: number; // 识别时间戳 ms
}

let warnedDirFallback = false;

/** 解析缓存目录：D 盘优先，不可用时降级项目 data/cache/sellpoints/ */
function resolveCacheDir(): string {
  // 首选 D 盘
  try {
    if (existsSync(SELLPOINT_CACHE_DIR_PRIMARY)) {
      // 可写性探测
      const probe = path.join(SELLPOINT_CACHE_DIR_PRIMARY, '.write_probe');
      writeFileSync(probe, 'ok');
      unlinkSync(probe);
      return SELLPOINT_CACHE_DIR_PRIMARY;
    }
    // D 盘目录不存在则尝试创建
    mkdirSync(SELLPOINT_CACHE_DIR_PRIMARY, { recursive: true });
    return SELLPOINT_CACHE_DIR_PRIMARY;
  } catch (e) {
    if (!warnedDirFallback) {
      console.warn(`[sellpointCache] D 盘缓存目录不可用（${e instanceof Error ? e.message : String(e)}），降级到项目 data/cache/sellpoints/`);
      warnedDirFallback = true;
    }
  }
  // 降级：项目内目录（core 包内 data/cache/sellpoints）
  const fallback = path.join(process.cwd(), 'data', 'cache', 'sellpoints');
  try { mkdirSync(fallback, { recursive: true }); } catch { /* 忽略 */ }
  return fallback;
}

let cachedDir: string | null = null;
function cacheDir(): string {
  if (!cachedDir) cachedDir = resolveCacheDir();
  return cachedDir;
}

function safeFileName(key: string): string {
  // key 是 md5 hex，天然安全；兜底过滤
  return /^[a-f0-9]{32}$/.test(key) ? key + '.json' : key.replace(/[^\w-]/g, '_') + '.json';
}

/** 计算产品图 key：本地路径/base64 取内容 md5，http(s) URL 取 URL 字符串 md5 */
export function productImageKey(imageSrc: string): string {
  const src = String(imageSrc || '').trim();
  if (!src) return '';
  // 本地文件路径（Windows 盘符或 /）
  const looksLikePath = /^[A-Za-z]:[\\/]/.test(src) || (src.startsWith('/') && !src.startsWith('//'));
  if (looksLikePath && existsSync(src)) {
    try {
      const buf = readFileSync(src);
      return createHash('md5').update(buf).digest('hex');
    } catch {
      /* 读失败则按路径字符串算 */
    }
  }
  // base64 data URI 取内容部分 md5（去掉头部，避免同内容不同头部算出不同 key）
  const b64 = src.match(/^data:[^;]*;base64,(.+)$/s);
  if (b64) {
    return createHash('md5').update(Buffer.from(b64[1], 'base64')).digest('hex');
  }
  // 本地路径读失败 / 普通字符串 / 远程 URL：直接按字符串算 md5
  return createHash('md5').update(src).digest('hex');
}

/** 惰性清理 7 天过期条目（写入时顺带调用） */
function purgeExpired(): void {
  const dir = cacheDir();
  let entries: string[] = [];
  try { entries = readdirSync(dir); } catch { return; }
  const now = Date.now();
  for (const f of entries) {
    if (!f.endsWith('.json')) continue;
    const fp = path.join(dir, f);
    try {
      const st = statSync(fp);
      // 优先用条目内 recognizedAt，缺失则用文件 mtime
      let ts = st.mtimeMs;
      try {
        const parsed = JSON.parse(readFileSync(fp, 'utf8'));
        if (typeof parsed.recognizedAt === 'number') ts = parsed.recognizedAt;
      } catch { /* 用 mtime */ }
      if (now - ts > SELLPOINT_CACHE_TTL_MS) {
        unlinkSync(fp);
        console.log(`[sellpointCache] 清理过期条目 ${f}（${Math.round((now - ts) / 86400000)} 天）`);
      }
    } catch { /* 单文件失败不影响其他 */ }
  }
}

/** 读缓存：命中且未过期返回 entry，否则 null（过期文件自动删） */
export function readSellpointCache(key: string): SellpointCacheEntry | null {
  if (!key) return null;
  const fp = path.join(cacheDir(), safeFileName(key));
  if (!existsSync(fp)) return null;
  try {
    const raw = JSON.parse(readFileSync(fp, 'utf8')) as SellpointCacheEntry;
    if (!raw || !Array.isArray(raw.ranked) || raw.ranked.length === 0) return null;
    const ts = typeof raw.recognizedAt === 'number' ? raw.recognizedAt : 0;
    if (Date.now() - ts > SELLPOINT_CACHE_TTL_MS) {
      try { unlinkSync(fp); } catch { /* ignore */ }
      console.log(`[sellpointCache] 命中但已过期，删除 ${fp}`);
      return null;
    }
    return raw;
  } catch (e) {
    console.warn(`[sellpointCache] 读缓存失败 ${fp}: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** 写缓存（8b：清缓存后全局标记关闭时静默跳过） */
export function writeSellpointCache(entry: SellpointCacheEntry): void {
  if (isSellpointCacheWriteDisabled()) {
    console.log(`[sellpointCache] 8b 模式：跳过写入 ${entry.key.slice(0, 16)}…（全局缓存写入已关闭）`);
    return;
  }
  if (!entry.key || !Array.isArray(entry.ranked) || entry.ranked.length === 0) return;
  try {
    purgeExpired(); // 顺带清扫
    const fp = path.join(cacheDir(), safeFileName(entry.key));
    writeFileSync(fp, JSON.stringify({ ...entry, recognizedAt: entry.recognizedAt || Date.now() }), 'utf8');
    console.log(`[sellpointCache] 写入 ${fp}（${entry.ranked.length} 卖点，source=${entry.source}）`);
  } catch (e) {
    console.warn(`[sellpointCache] 写缓存失败: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** 统计（测试用） */
export function cacheDirNow(): string {
  return cacheDir();
}

/**
 * 8-3 + 8b：清空全部卖点识别缓存（5173 顶栏「🗑 清缓存」按钮调用）
 * 清完不写新缓存（8b），下次喂料每次全重新 VLM 识别，最干净。
 * @returns 清除的文件数量
 */
export function clearAllSellpointCache(): number {
  const dir = cacheDir();
  let entries: string[] = [];
  try { entries = readdirSync(dir); } catch { return 0; }
  let count = 0;
  for (const f of entries) {
    if (!f.endsWith('.json')) continue;
    const fp = path.join(dir, f);
    try { unlinkSync(fp); count++; } catch { /* 忽略 */ }
  }
  console.log(`[sellpointCache] 清空全部缓存：${count} 条已删除`);
  return count;
}


