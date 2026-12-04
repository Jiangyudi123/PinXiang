import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

// 固定项目根定位（不依赖 process.cwd()，避免启动目录漂移导致静态路由与落盘目录不一致）。
// api-server 以 ESM 运行（package.json type=module）：tsx 直跑 src 与 node 跑 dist 均为 ESM。
// 用 fileURLToPath 处理 import.meta.url（Windows 下正确还原盘符路径）。
// 本文件位于 <项目根>/packages/api-server/{src,dist}/storage/，上溯 4 层到 <项目根>/data/generated-images
const __here = path.dirname(fileURLToPath(import.meta.url));
const GENERATED_DIR = path.resolve(__here, "..", "..", "..", "..", "data", "generated-images");
const FULL_DIR = path.join(GENERATED_DIR, "full");
const THUMB_DIR = path.join(GENERATED_DIR, "thumb");

fs.mkdirSync(FULL_DIR, { recursive: true });
fs.mkdirSync(THUMB_DIR, { recursive: true });

export const GENERATED_ROOT = GENERATED_DIR;

/** 若 sharp 可解析则生成 512px JPEG 缩略图；不可用则返回 undefined（前端用原图，本地回环仍可接受） */
let sharpMod: any = undefined;
let sharpChecked = false;
function getSharp(): any | undefined {
  if (sharpChecked) return sharpMod;
  sharpChecked = true;
  try {
    // ESM 环境（tsx）：用 createRequire 动态解析，找不到就降级
    const m = require("node:module");
    const { createRequire } = m;
    const req = createRequire(typeof __filename === "string" ? __filename : process.cwd() + "/");
    sharpMod = req("sharp");
    return sharpMod;
  } catch {
    sharpMod = undefined;
    return undefined;
  }
}
function makeThumbnail(srcFile: string): string | undefined {
  const sharp = getSharp();
  if (!sharp) return undefined;
  try {
    const out = path.join(THUMB_DIR, path.basename(srcFile).replace(/\.\w{2,5}$/, ".thumb.jpg"));
    if (fs.existsSync(out)) return out; // 缓存命中
    sharp(srcFile)
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toFile(out)
      .then(() => { /* 文件已生成 */ })
      .catch((e: unknown) => console.warn("[GeneratedImageCache] sharp 缩略图失败:", e instanceof Error ? e.message : e));
    return out;
  } catch {
    return undefined;
  }
}

export interface GeneratedImageLocal {
  /** 本地原图 URL（/generated/full/xxx.png，相对 4000 端口） */
  localUrl: string;
  /** 本地缩略图 URL（/generated/thumb/xxx.thumb.jpg）；无 sharp 时与 localUrl 相同 */
  thumbUrl: string;
  /** 原远程 URL（lightbox 放大用，保留） */
  originalUrl: string;
}

/**
 * 把远程图片 URL 下载到本地 generated-images/full/（异步，不阻塞调用方）。
 * @returns 本地 URL 信息；下载失败返回 undefined（调用方保留原 URL，不阻塞出图主流程）
 */
export function localizeRemoteImageAsync(remoteUrl: string): Promise<GeneratedImageLocal | undefined> {
  if (!/^https?:\/\//i.test(remoteUrl)) return Promise.resolve(undefined); // 非远程 URL 不处理
  return (async () => {
    try {
      const res = await fetch(remoteUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (ai-workflow-local-cache)" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) {
        console.warn(`[GeneratedImageCache] 下载失败 HTTP ${res.status}: ${remoteUrl.slice(0, 120)}`);
        return undefined;
      }
      const buf = await res.arrayBuffer();
      if (buf.byteLength === 0) return undefined;

      // 用 URL 路径末段做文件名（task_xxx/output.png → 取 task 段唯一化，避免 output.png 全撞名）
      const urlPath = remoteUrl.split(/[?#]/)[0];
      const segs = urlPath.split("/").filter(Boolean);
      // 倒数第二段通常是 task_xxx（唯一），倒数第一是 output.png
      let base: string;
      if (segs.length >= 2 && /^task_/i.test(segs[segs.length - 2])) {
        base = `${segs[segs.length - 2]}_${segs[segs.length - 1]}`;
      } else {
        base = segs[segs.length - 1] || "image.png";
      }
      if (!/\.\w{2,5}$/.test(base)) base += ".png";
      const safeBase = base.replace(/[^a-zA-Z0-9._-]/g, "_");
      let target = path.join(FULL_DIR, safeBase);
      if (fs.existsSync(target)) {
        target = path.join(FULL_DIR, `${Date.now()}_${safeBase}`);
      }
      fs.writeFileSync(target, Buffer.from(buf));
      console.log(`[GeneratedImageCache] 已缓存 ${Math.round(buf.byteLength / 1024)}KB -> ${path.basename(target)}`);

      const thumbSrc = makeThumbnail(target);
      const localUrl = `/generated/full/${path.basename(target)}`;
      const thumbUrl = thumbSrc
        ? `/generated/thumb/${path.basename(thumbSrc)}`
        : localUrl;
      return { localUrl, thumbUrl, originalUrl: remoteUrl };
    } catch (e: unknown) {
      console.warn(`[GeneratedImageCache] 下载异常: ${e instanceof Error ? e.message : String(e)} (${remoteUrl.slice(0, 100)})`);
      return undefined;
    }
  })();
}

/**
 * 单批本地化的张数（4 张一批，平滑加载）。
 * 出图后本地化改为"4 张一批、批间串行、批内并发"——
 * 前端轮询/回显按批次看到整批就绪，不会出现"前 4 张秒开、后 6 张卡半天"的断层。
 */
const LOCALIZE_BATCH_SIZE = 4;

/**
 * 对批量出图结果里的每张图做本地化，原地重写 url 字段，
 * 并挂上 thumbUrl / originalUrl（lightbox 用）。
 *
 * 策略（4 张一批）：立即分批发起下载——每批 LOCALIZE_BATCH_SIZE 张并发，
 * 前一批全部完成（或超时）再等下一批，保证 /api/executions 回显时
 * 图片是"整批就绪"的，结果墙 4 张一批平滑冒出；失败单张不拖垮整批。
 */
export async function localizeBatchImages(
  images: Array<{ url?: string; thumbUrl?: string; originalUrl?: string; [k: string]: unknown }>,
): Promise<void> {
  const queue = images.filter(im => im.url && /^https?:\/\//i.test(String(im.url)) && !im.thumbUrl);
  if (queue.length === 0) return;

  const runOne = async (im: (typeof queue)[number]): Promise<void> => {
    const loc = await localizeRemoteImageAsync(String(im.url));
    if (loc) {
      im.originalUrl = loc.originalUrl;
      im.thumbUrl = loc.thumbUrl;
      im.url = loc.localUrl;
    }
  };

  // 4 张一批、批间串行（批内并发）——前端回显时按整批看到本地 URL，加载节奏平滑
  let done = 0;
  for (let i = 0; i < queue.length; i += LOCALIZE_BATCH_SIZE) {
    const batch = queue.slice(i, i + LOCALIZE_BATCH_SIZE);
    await Promise.all(batch.map(runOne));
    done += batch.length;
    console.log(`[GeneratedImageCache] 本地化批次完成 ${done}/${queue.length}`);
  }
}

/** /generated 静态路由校验：只允许访问本缓存目录内的文件 */
export function isGeneratedFile(p: string): boolean {
  return p.startsWith(FULL_DIR + path.sep) || p.startsWith(THUMB_DIR + path.sep);
}
