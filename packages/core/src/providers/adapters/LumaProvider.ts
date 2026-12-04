interface LogEntry { timestamp: number; modelId: string; prompt: string; durationMs: number; success: boolean; error?: string; httpStatus?: number }

/**
 * LumaProvider — Luma AI 视频生成适配器
 *
 * API 端点：POST https://api.lumalabs.ai/dream-machine/video/generations
 * Auth: Bearer token (LUMA_API_KEY)
 *
 * 支持的模型：
 *   luma-ray-3.2  — Luma 最新视频模型（2026-06），导演级控制，跨镜头一致性
 *   luma-ray-2    — Luma Ray 2 / Dream Machine 经典版
 *
 * Luma 视频 API 为异步任务模式：
 *   POST /dream-machine/video/generations → { id }
 *   GET  /dream-machine/video/{id} → { status: pending|processing|succeeded|failed, url }
 */
import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from "../types.ts";
import { DataType } from "../../types/data-types.ts";
import { ConfigProvider } from "../../config/ConfigProvider.ts";

export class LumaProvider implements IApiProvider {
  readonly providerId = "luma";
  readonly name = "Luma AI";

  private static readonly DEFAULT_ENDPOINT = "https://api.lumalabs.ai";
  private static readonly POLL_INTERVAL_MS = 3000;
  private static readonly MAX_POLL_ATTEMPTS = 40;
  private static readonly MAX_RETRIES = 3;
  private static readonly RETRY_BASE_MS = 2000;
  private static readonly TIMEOUT_MS = 120_000;

  private logs: LogEntry[] = [];
  private _options: ProviderOptions | null = null;

  private _log(entry: Omit<LogEntry, "timestamp">): void {
    this.logs.push({ timestamp: Date.now(), ...entry });
    console.log(`[Luma][${entry.success ? "OK" : "ERR"}] model=${entry.modelId} duration=${entry.durationMs}ms ${entry.error ? "error=" + entry.error : ""}`);
  }
  getLogs(): ReadonlyArray<LogEntry> { return this.logs; }
  clearLogs(): void { this.logs = []; }

  private get apiKey(): string | undefined {
    if (this._options?.apiKey) return this._options.apiKey;
    return ConfigProvider.get("LUMA_API_KEY");
  }
  private get endpoint(): string {
    if (this._options?.apiEndpoint) return this._options.apiEndpoint;
    return ConfigProvider.getWithDefault("LUMA_ENDPOINT", LumaProvider.DEFAULT_ENDPOINT);
  }

  async execute(inputs: Record<string, unknown>, options?: ProviderOptions): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const prompt = String(inputs.prompt ?? "");
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    const modelId = String(modelConfig?.modelId ?? "luma-ray-3.2");
    const imageInput = inputs.image as { url?: string } | undefined;
    const imageUrl = imageInput?.url?.trim();
    const timeoutMs = options?.timeoutMs ?? LumaProvider.TIMEOUT_MS;

    if (!prompt) {
      return { success: false, error: "LumaProvider: prompt is required", durationMs: 0 };
    }
    if (!this.apiKey) {
      return { success: false, error: "LUMA_API_KEY not configured", durationMs: 0 };
    }

    let lastError: string | undefined;
    for (let attempt = 1; attempt <= LumaProvider.MAX_RETRIES; attempt++) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        const body: Record<string, unknown> = {
          prompt,
          model: modelId,
        };
        if (imageUrl) body.image = imageUrl;

        const response = await fetch(`${this.endpoint}/dream-machine/video/generations`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + this.apiKey,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        clearTimeout(timer);
        const durationMs = Date.now() - startTime;

        if (!response.ok) {
          let errorMessage = "HTTP " + response.status;
          try {
            const ej = await response.json() as Record<string, unknown>;
            errorMessage = String((ej as any).message ?? errorMessage);
          } catch {}
          lastError = "Luma API error (" + response.status + "): " + errorMessage;
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError, httpStatus: response.status });
          if (attempt < LumaProvider.MAX_RETRIES) await this._delay(LumaProvider.RETRY_BASE_MS * attempt);
          continue;
        }

        const data = await response.json() as Record<string, unknown>;
        const taskId = String(data.id ?? "");
        if (!taskId) {
          lastError = "Luma API returned no task id";
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError });
          continue;
        }

        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: true });
        return { success: true, taskId, rawResponse: data, durationMs };
      } catch (err) {
        const error = err instanceof Error ? (err as any).message ?? "API error" : String(err);
        lastError = error.includes("abort") || error.includes("AbortError")
          ? "Luma API timeout after " + timeoutMs + "ms"
          : "Network error: " + error;
        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: lastError });
        if (attempt < LumaProvider.MAX_RETRIES) await this._delay(LumaProvider.RETRY_BASE_MS * attempt);
      }
    }
    return { success: false, error: lastError ?? "Unknown error", durationMs: Date.now() - startTime };
  }

  async queryStatus(taskId: string): Promise<TaskStatus> {
    if (!this.apiKey) {
      return { taskId, status: "failed", error: "LUMA_API_KEY not configured" };
    }
    for (let i = 0; i < LumaProvider.MAX_POLL_ATTEMPTS; i++) {
      await this._delay(LumaProvider.POLL_INTERVAL_MS);
      try {
        const response = await fetch(`${this.endpoint}/dream-machine/video/${taskId}`, {
          headers: { "Authorization": "Bearer " + this.apiKey },
        });
        if (!response.ok) {
          const errText = await response.text();
          return { taskId, status: "failed", error: "HTTP " + response.status + ": " + errText.slice(0, 100) };
        }
        const data = await response.json() as Record<string, unknown>;
        const status = String(data.status ?? "unknown");
        if (status === "succeeded") {
          const url = String((data as any).result?.url ?? (data as any).url ?? "");
          return {
            taskId, status: "completed", progress: 100,
            result: { type: DataType.VIDEO, value: { url, type: "video", prompt: "" }, metadata: data },
          };
        }
        if (status === "failed" || status === "error") {
          return { taskId, status: "failed", error: String((data as any).error ?? "Video generation failed") };
        }
      } catch {
        if (i === LumaProvider.MAX_POLL_ATTEMPTS - 1) return { taskId, status: "failed", error: "Polling timeout" };
      }
    }
    return { taskId, status: "failed", error: "Polling timeout" };
  }

  private _delay(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }
}
