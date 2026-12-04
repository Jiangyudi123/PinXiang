function _ep(raw: string): string { return String(raw || '').replace(/\/+$/, ''); }
import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from "../types.ts";
import { DataType } from "../../types/data-types.ts";
import { ConfigProvider } from "../../config/ConfigProvider.ts";
import { readFileSync, existsSync } from "node:fs";
import pathMod from "node:path";

/**
 * SeedreamProvider — 火山方舟 Seedream 图像生成适配

 *
 * 浏览器兼容说明：node:sqlite 是 Node 专属模块，不能顶层 import（会打进 5173 前端 bundle 崩白屏）。
 * 资产解析（/api/assets → SQLite 查 file_path）只在 Node 侧 4000 引擎真跑抠图/出图时才需要，
 * 用延迟动态 import 隔离，浏览器端根本不会触碰该分支。
 */
async function resolveAssetLocalPath(assetId: string): Promise<string | undefined> {
  let DatabaseSync: any;
  try {
    const mod = await import("node:sqlite");
    DatabaseSync = mod.DatabaseSync;
  } catch {
    return undefined; // 浏览器端或无 node:sqlite → 直接返回 undefined
  }
  const candidates: string[] = [];
  if (process.env.DB_PATH) candidates.push(process.env.DB_PATH);
  let dir = process.cwd();
  for (let i = 0; i < 8; i++) {
    candidates.push(pathMod.join(dir, "data", "db.sqlite"));
    const parent = pathMod.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  for (const dbPath of candidates) {
    if (!existsSync(dbPath)) continue;
    let db: any;
    try { db = new DatabaseSync(dbPath, { readOnly: true }); } catch { continue; }
    try {
      const row: any = db.prepare("SELECT file_path FROM assets WHERE id = ?").get(assetId);
      if (row?.file_path) {
        const fp = existsSync(row.file_path) ? row.file_path : pathMod.resolve(row.file_path);
        if (existsSync(fp)) {
          console.log(`[SeedreamProvider] 参考图 /api/assets → 本地文件: ${fp}`);
          return fp;
        }
      }
    } finally {
      try { db.close(); } catch { /* ignore */ }
    }
  }
  return undefined;
}

/**
 * SeedreamProvider — 火山方舟 Seedream 图像生成适配
 *
 * API 端点：POST https://ark.cn-beijing.volces.com/api/v3
 * Auth: Bearer token (Volcengine API Key)
 *
 * 环境变量：
 *   SEEDREAM_API_KEY — 火山方舟 API Key
 *   SEEDREAM_ENDPOINT — 可选，默认 https://ark.cn-beijing.volces.com/api/v3
 */
export class SeedreamProvider implements IApiProvider {
  readonly providerId = "seedream";
  readonly name = "Seedream (火山方舟)";

  private static readonly DEFAULT_ENDPOINT = "https://ark.cn-beijing.volces.com/api/v3";
  private static readonly MAX_RETRIES = 3;
  private static readonly RETRY_BASE_MS = 2000;
  private static readonly TIMEOUT_MS = 120_000;

  private logs: Array<{ timestamp: number; modelId: string; prompt: string; durationMs: number; success: boolean; error?: string; httpStatus?: number }> = [];
  private _options: ProviderOptions | null = null;

  private _log(entry: Omit<typeof this.logs[number], "timestamp">): void {
    this.logs.push({ timestamp: Date.now(), ...entry });
    const maskedKey = this.apiKey ? this.apiKey.slice(0, 4) + "***" : "none";
    console.log(`[SeedreamProvider][${entry.success ? "OK" : "ERR"}] modelId=${entry.modelId} duration=${entry.durationMs}ms ${entry.error ? "error=" + entry.error : ""} key=${maskedKey}`);
  }
  getLogs(): ReadonlyArray<typeof this.logs[number]> { return this.logs; }
  clearLogs(): void { this.logs = []; }

  private get apiKey(): string | undefined {
    if (this._options?.apiKey) return this._options.apiKey;
    return ConfigProvider.get("SEEDREAM_API_KEY") || process.env.SEEDREAM_API_KEY;
  }
  private get endpoint(): string {
    if (this._options?.apiEndpoint) return this._options.apiEndpoint;
    return ConfigProvider.getWithDefault("SEEDREAM_ENDPOINT", process.env.SEEDREAM_ENDPOINT || SeedreamProvider.DEFAULT_ENDPOINT);
  }

  async execute(inputs: Record<string, unknown>, options?: ProviderOptions): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const prompt = String(inputs.prompt ?? "");
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    const modelId = String(modelConfig?.modelId ?? "seedream-5.0-lite");
    const size = String(modelConfig?.size ?? "1024x1024");
    const numImages = Number(modelConfig?.n ?? 1);
    const timeoutMs = options?.timeoutMs ?? SeedreamProvider.TIMEOUT_MS;
    const maxRetries = options?.retryCount ?? SeedreamProvider.MAX_RETRIES;

    // 参考图（i2i）：BatchImageNode / ImageBgRemoveNode 传入的 image 输入
    // 支持 http(s) URL / data: URI / 本地文件路径（转 base64 data URI）
    // 方舟是远端服务，收不到 127.0.0.1 的 4000 内部资产地址：
    //   /api/assets/{id}/file → 查 SQLite assets 表拿 file_path → 本地文件 base64
    //   /generated/full/xxx  → 拼 4000 绝对 URL（对公网可达性不保证，但远端可下载）
    const imageInputRaw = ((inputs.image as { url?: string } | undefined)?.url ?? String(inputs.image ?? ''));
    let imageRef: string | undefined;
    if (imageInputRaw) {
      // 相对 4000 的资产地址（/api/assets/...）→ 先查本地文件，否则拼 4000 绝对 URL
      if (imageInputRaw.startsWith('/api/assets/')) {
        const assetId = imageInputRaw.match(/\/api\/assets\/([a-f0-9-]+)\//)?.[1];
        let localPath: string | undefined;
        if (assetId) {
          // 延迟动态 import node:sqlite（浏览器端不会执行到这里，Node 侧才查本地 assets 表）
          localPath = await resolveAssetLocalPath(assetId);
        }
        if (localPath) {
          try {
            const buf = readFileSync(localPath);
            const ext = pathMod.extname(localPath).replace('.', '').toLowerCase();
            const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
            imageRef = 'data:' + mime + ';base64,' + buf.toString('base64');
          } catch (e: any) {
            console.warn('[SeedreamProvider] 参考图本地文件读取失败，改走 URL:', e?.message);
          }
        }
        if (!imageRef) {
          // 兜底：拼 4000 绝对 URL（远端不保证可达，但先试）
          const base = process.env.API_BASE_URL || `http://127.0.0.1:${process.env.PORT || 4000}`;
          imageRef = base + imageInputRaw;
        }
      } else if (imageInputRaw.startsWith('/generated/') || imageInputRaw.startsWith('/api/')) {
        const base = process.env.API_BASE_URL || `http://127.0.0.1:${process.env.PORT || 4000}`;
        imageRef = base + imageInputRaw;
      } else if (imageInputRaw.startsWith('data:') || imageInputRaw.startsWith('http://') || imageInputRaw.startsWith('https://')) {
        imageRef = imageInputRaw;
      } else {
        try {
          const p = imageInputRaw.startsWith('file://') ? new URL(imageInputRaw).pathname : imageInputRaw;
          if (existsSync(p)) {
            const buf = readFileSync(p);
            const ext = pathMod.extname(p).replace('.', '').toLowerCase();
            const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
            imageRef = 'data:' + mime + ';base64,' + buf.toString('base64');
          }
        } catch { /* 透传原值，让 API 侧报错 */ }
      }
    }

    if (!prompt) {
      const error = "SeedreamProvider: prompt is required";
      this._log({ modelId, prompt: "", durationMs: 0, success: false, error });
      return { success: false, error, durationMs: 0 };
    }
    if (!this.apiKey) {
      const error = "SEEDREAM_API_KEY not configured";
      this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: 0, success: false, error });
      return { success: false, error, durationMs: 0 };
    }

    let lastError: string | undefined;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const abortController = new AbortController();
        const timeoutId = setTimeout(() => abortController.abort(), timeoutMs);

        const body: Record<string, unknown> = {
          model: modelId,
          prompt,
          size,
          n: numImages,
        };
        // i2i（图生图）：有参考图时附 image_urls（火山方舟 Seedream 接受 URL 或 base64 data URI）
        if (imageRef) {
          body.image_urls = [imageRef];
          console.log(`[SeedreamProvider] i2i mode: 参考图 ${imageRef.slice(0, 60)}...`);
        }

        const response = await fetch(_ep(this.endpoint) + "/images/generations", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + this.apiKey,
          },
          body: JSON.stringify(body),
          signal: abortController.signal,
        });
        clearTimeout(timeoutId);
        const durationMs = Date.now() - startTime;

        if (!response.ok) {
          let errorMessage = "HTTP " + response.status;
          try {
            const ej = await response.json() as Record<string, unknown>;
            errorMessage = String((ej.error as any)?.message ?? ej.message ?? errorMessage);
          } catch {}
          lastError = "Seedream API error (" + response.status + "): " + errorMessage;
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError, httpStatus: response.status });
          if (attempt < maxRetries) await this._delay(SeedreamProvider.RETRY_BASE_MS * attempt);
          continue;
        }

        const data = await response.json() as Record<string, unknown>;
        const results = (data.data as Array<{ url?: string; b64_json?: string }>) ?? [];
        if (results.length === 0) {
          lastError = "Seedream API returned no results";
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError });
          continue;
        }

        const first = results[0];
        // 同 GPTImageProvider：b64_json 不能当 URL，需转 data URI
        let url = String(first.url ?? "");
        if (!url && first.b64_json) {
          url = "data:image/png;base64," + first.b64_json;
        }
        if (!url) {
          lastError = "Seedream API returned empty result URL";
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError });
          continue;
        }

        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: true });
        return {
          success: true,
          result: {
            output: { type: DataType.IMAGE, value: { url, type: "image", prompt }, metadata: { modelId, size } },
          },
          rawResponse: data,
          durationMs,
        };
      } catch (err) {
        const error = err instanceof Error ? err?.message ?? "API error" : String(err);
        lastError = error.includes("abort") || error.includes("AbortError") ? "Seedream API timeout after " + timeoutMs + "ms" : "Network error: " + error;
        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: lastError });
        if (attempt < maxRetries) await this._delay(SeedreamProvider.RETRY_BASE_MS * attempt);
      }
    }
    return { success: false, error: lastError ?? "Unknown error", durationMs: Date.now() - startTime };
  }

  async queryStatus(_taskId: string): Promise<TaskStatus> {
    return { taskId: _taskId, status: "failed" };
  }

  private _delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
