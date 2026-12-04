import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from "../types.ts";
import { DataType } from "../../types/data-types.ts";
import { ConfigProvider } from "../../config/ConfigProvider.ts";

/**
 * GPTImageProvider — OpenAI GPT Image 图像生成适配器
 *
 * API 端点：POST https://api.openai.com/v1/images/generations
 * Auth: Bearer token (OpenAI API Key)
 *
 * 环境变量：
 *   OPENAI_API_KEY — OpenAI API Key
 *   OPENAI_ENDPOINT — 可选，默认 https://api.openai.com/v1
 *
 * 支持的模型：
 *   gpt-image-2.5 — OpenAI 最新图像模型（2026-09，细节更锐利，编辑更精准）
 *   gpt-image-2   — 综合能力最强的 AI 图像生成模型（2026-04 发布）
 */
export class GPTImageProvider implements IApiProvider {
  readonly providerId = "openai";
  readonly name = "GPT Image (OpenAI)";

  private static readonly DEFAULT_ENDPOINT = "https://api.openai.com/v1";
  private static readonly MAX_RETRIES = 3;
  private static readonly RETRY_BASE_MS = 2000;
  private static readonly TIMEOUT_MS = 120_000;

  private logs: Array<{ timestamp: number; modelId: string; prompt: string; durationMs: number; success: boolean; error?: string; httpStatus?: number }> = [];
  private _options: ProviderOptions | null = null;

  private _log(entry: Omit<typeof this.logs[number], "timestamp">): void {
    this.logs.push({ timestamp: Date.now(), ...entry });
    const maskedKey = this.apiKey ? this.apiKey.slice(0, 4) + "***" : "none";
    console.log(`[GPTImageProvider][${entry.success ? "OK" : "ERR"}] modelId=${entry.modelId} duration=${entry.durationMs}ms ${entry.error ? "error=" + entry.error : ""} key=${maskedKey}`);
  }
  getLogs(): ReadonlyArray<typeof this.logs[number]> { return this.logs; }
  clearLogs(): void { this.logs = []; }

  private get apiKey(): string | undefined {
    if (this._options?.apiKey) return this._options.apiKey;
    return ConfigProvider.get("OPENAI_API_KEY");
  }
  private get endpoint(): string {
    if (this._options?.apiEndpoint) return GPTImageProvider._normalizeEndpoint(this._options.apiEndpoint);
    return GPTImageProvider._normalizeEndpoint(ConfigProvider.getWithDefault("OPENAI_ENDPOINT", GPTImageProvider.DEFAULT_ENDPOINT));
  }
  /**
   * Base URL 归一化：去掉末尾斜杠。
   * 兼容三种填法：https://x.com / https://x.com/ / https://x.com/v1 → 统一为 https://x.com/v1
   */
  private static _normalizeEndpoint(raw: string): string {
    if (!raw) return GPTImageProvider.DEFAULT_ENDPOINT;
    let ep = String(raw).replace(/\/+$/, "");
    // 结尾不是 /v1（任意 /v* 版本段都算）则自动补 /v1（OpenAI 兼容中转站通用格式）
    if (!/\/v\d+$/.test(ep)) ep = ep + "/v1";
    return ep;
  }
  /**
   * 最终出图 URL：中转站（非 OpenAI 官方）用 /v2 同步出图接口（直接返回图片，OpenAI SDK 兼容）；
   * OpenAI 官方用 /v1/images/generations（官方标准同步接口）。
   * 中转站 v1 是异步（返回 task_id），跟本 Provider 的同步等待架构不匹配，必须走 v2。
   */
  private finalImageUrl(): string {
    const ep = this.endpoint;
    if (ep.startsWith("https://api.openai.com")) return ep + "/images/generations";
    // 中转站：把 /v1 换成 /v2（同步出图）
    return ep.replace(/\/v\d+$/i, "") + "/v2/images/generations";
  }

  async execute(inputs: Record<string, unknown>, options?: ProviderOptions): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const prompt = String(inputs.prompt ?? "");
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    const modelId = String(modelConfig?.modelId ?? "gpt-image-2.5");
    const size = String(modelConfig?.size ?? "1024x1024");
    const numImages = Number(modelConfig?.n ?? 1);
    const quality = String(modelConfig?.quality ?? "auto");
    const timeoutMs = options?.timeoutMs ?? GPTImageProvider.TIMEOUT_MS;
    const maxRetries = options?.retryCount ?? GPTImageProvider.MAX_RETRIES;

    if (!prompt) {
      const error = "GPTImageProvider: prompt is required";
      this._log({ modelId, prompt: "", durationMs: 0, success: false, error });
      return { success: false, error, durationMs: 0 };
    }
    if (!this.apiKey) {
      const error = "OPENAI_API_KEY not configured";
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
          n: numImages,
          size,
          quality,
        };

        const response = await fetch(this.finalImageUrl(), {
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
          lastError = "GPT Image API error (" + response.status + "): " + errorMessage;
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError, httpStatus: response.status });
          if (attempt < maxRetries) await this._delay(GPTImageProvider.RETRY_BASE_MS * attempt);
          continue;
        }

        const data = await response.json() as Record<string, unknown>;
        // 兼容多种响应结构：OpenAI 标准 {data:[{url|b64_json}]}、中转站 {data:{url|b64_json}}、
        // 顶层 {url} / {image} / {images:[...]} 等。逐个候选位置找图，找第一个有效的 url 或 b64。
        const findImageUrl = (obj: any): string => {
          if (!obj || typeof obj !== 'object') return '';
          if (typeof obj.url === 'string' && obj.url) return obj.url;
          if (typeof obj.image === 'string' && obj.image) return obj.image;
          if (typeof obj.b64_json === 'string' && obj.b64_json) return 'data:image/png;base64,' + obj.b64_json;
          if (Array.isArray(obj.data)) {
            for (const it of obj.data) { const u = findImageUrl(it); if (u) return u; }
          }
          if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
            const u = findImageUrl(obj.data); if (u) return u;
          }
          if (Array.isArray(obj.images)) {
            for (const it of obj.images) { const u = findImageUrl(it); if (u) return u; }
          }
          if (obj.result && typeof obj.result === 'object') {
            const u = findImageUrl(obj.result); if (u) return u;
          }
          return '';
        };
        const firstImageUrl = findImageUrl(data);
        if (!firstImageUrl) {
          // 没取到图，把原始响应的 key 结构打出来，方便排查（避免 base64 内容刷屏）
          const shape = Object.keys(data).map((k) => {
            const v = (data as any)[k];
            if (Array.isArray(v)) return k + '[](' + v.length + ')';
            if (v && typeof v === 'object') return k + '{' + Object.keys(v).join(',') + '}';
            if (typeof v === 'string' && v.length > 60) return k + 'str(len ' + v.length + ')';
            return k + '=' + JSON.stringify(v)?.slice(0, 60);
          }).join(', ');
          lastError = "GPT Image API 未取到图片（响应结构: " + (shape || '(空)') + "）";
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError });
          continue;
        }

        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: true });
        return {
          success: true,
          result: {
            output: {
              type: DataType.IMAGE,
              value: { url: firstImageUrl, type: "image", prompt },
              metadata: {
                modelId, size, quality,
                modelRequested: modelId,
                modelEchoed: String((data as any).model ?? modelId),
                echoSource: (data as any).model ? "response" : "requested",
                mock: false,
              },
            },
          },
          rawResponse: data,
          durationMs,
        };
      } catch (err) {
        const error = err instanceof Error ? err?.message ?? "API error" : String(err);
        lastError = error.includes("abort") || error.includes("AbortError") ? "GPT Image API timeout after " + timeoutMs + "ms" : "Network error: " + error;
        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: lastError });
        if (attempt < maxRetries) await this._delay(GPTImageProvider.RETRY_BASE_MS * attempt);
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
