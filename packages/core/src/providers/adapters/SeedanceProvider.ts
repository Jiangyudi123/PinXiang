import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from "../types.ts";
import { DataType } from "../../types/data-types.ts";
import { ConfigProvider } from "../../config/ConfigProvider.ts";

/**
 * SeedanceProvider — 火山方舟 Seedance 视频生成适配器
 *
 * API 端点：POST https://ark.cn-beijing.volces.com/api/v3
 * Auth: Bearer token (Volcengine API Key)
 *
 * 环境变量：
 *   SEEDREAM_API_KEY — 火山方舟 API Key（与 Seedream 共用）
 *   SEEDREAM_ENDPOINT — 可选，默认 https://ark.cn-beijing.volces.com/api/v3
 */
export class SeedanceProvider implements IApiProvider {
  readonly providerId = "seedance";
  readonly name = "Seedance (火山方舟)";

  private static readonly DEFAULT_ENDPOINT = "https://ark.cn-beijing.volces.com/api/v3";
  private static readonly POLL_INTERVAL_MS = 5000;
  private static readonly MAX_POLL_ATTEMPTS = 30;
  private static readonly MAX_RETRIES = 3;
  private static readonly RETRY_BASE_MS = 2000;
  private static readonly TIMEOUT_MS = 300_000;

  private logs: Array<{ timestamp: number; modelId: string; prompt: string; durationMs: number; success: boolean; error?: string; httpStatus?: number; taskId?: string }> = [];
  private _options: ProviderOptions | null = null;

  private _log(entry: Omit<typeof this.logs[number], "timestamp">): void {
    this.logs.push({ timestamp: Date.now(), ...entry });
    const maskedKey = this.apiKey ? this.apiKey.slice(0, 4) + "***" : "none";
    console.log(`[SeedanceProvider][${entry.success ? "OK" : "ERR"}] modelId=${entry.modelId} duration=${entry.durationMs}ms ${entry.error ? "error=" + entry.error : ""} key=${maskedKey}`);
  }
  getLogs(): ReadonlyArray<typeof this.logs[number]> { return this.logs; }
  clearLogs(): void { this.logs = []; }

  private get apiKey(): string | undefined {
    if (this._options?.apiKey) return this._options.apiKey;
    return ConfigProvider.get("SEEDREAM_API_KEY");
  }
  private get endpoint(): string {
    if (this._options?.apiEndpoint) return this._options.apiEndpoint;
    return ConfigProvider.getWithDefault("SEEDREAM_ENDPOINT", SeedanceProvider.DEFAULT_ENDPOINT);
  }

  async execute(inputs: Record<string, unknown>, options?: ProviderOptions): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const prompt = String(inputs.prompt ?? "");
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    const modelId = String(modelConfig?.modelId ?? "seedance-2.0");
    const duration = Number(modelConfig?.duration ?? 5);
    const size = String(modelConfig?.size ?? "1280x720");
    const numVideos = Number(modelConfig?.n ?? 1);
    const timeoutMs = options?.timeoutMs ?? SeedanceProvider.TIMEOUT_MS;
    const maxRetries = options?.retryCount ?? SeedanceProvider.MAX_RETRIES;

    if (!prompt) {
      const error = "SeedanceProvider: prompt is required";
      this._log({ modelId, prompt: "", durationMs: 0, success: false, error });
      return { success: false, error, durationMs: 0 };
    }
    if (!this.apiKey) {
      const error = "SEEDREAM_API_KEY not configured (used by both Seedream and Seedance)";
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
          duration,
          size,
          n: numVideos,
        };

        const imageInput = inputs.image as { url?: string } | undefined;
        if (imageInput?.url) {
          body["image_url"] = imageInput.url;
          body["mode"] = "i2v";
        } else {
          body["mode"] = "t2v";
        }

        const response = await fetch(this.endpoint + "/videos/generations", {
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
          lastError = "Seedance API error (" + response.status + "): " + errorMessage;
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError, httpStatus: response.status });
          if (attempt < maxRetries) await this._delay(SeedanceProvider.RETRY_BASE_MS * attempt);
          continue;
        }

        const data = await response.json() as Record<string, unknown>;
        const taskId = String(data.task_id ?? data.id ?? `seedance-${Date.now()}`);
        const status = String(data.status ?? "queued");

        if (status === "completed" && data.url) {
          const url = String(data.url);
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: true, taskId });
          return {
            success: true,
            result: {
              output: { type: DataType.VIDEO, value: { url, type: "video", prompt }, metadata: { modelId, duration } },
            },
            rawResponse: data,
            durationMs,
          };
        }

        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: true, taskId });
        return {
          success: true,
          taskId,
          rawResponse: data,
          durationMs,
        };
      } catch (err) {
        const error = err instanceof Error ? err?.message ?? "API error" : String(err);
        lastError = error.includes("abort") || error.includes("AbortError") ? "Seedance API timeout after " + timeoutMs + "ms" : "Network error: " + error;
        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: lastError });
        if (attempt < maxRetries) await this._delay(SeedanceProvider.RETRY_BASE_MS * attempt);
      }
    }
    return { success: false, error: lastError ?? "Unknown error", durationMs: Date.now() - startTime };
  }

  async queryStatus(taskId: string): Promise<TaskStatus> {
    if (!this.apiKey) return { taskId, status: "failed", error: "SEEDREAM_API_KEY not configured" };

    for (let i = 0; i < SeedanceProvider.MAX_POLL_ATTEMPTS; i++) {
      await this._delay(SeedanceProvider.POLL_INTERVAL_MS);
      try {
        const response = await fetch(this.endpoint + "/videos/" + taskId, {
          headers: { "Authorization": "Bearer " + this.apiKey },
        });

        if (!response.ok) {
          const errText = await response.text();
          return { taskId, status: "failed", error: "HTTP " + response.status + ": " + errText.slice(0, 100) };
        }

        const data = await response.json() as Record<string, unknown>;
        const status = String(data.status ?? "unknown");

        if (status === "completed") {
          const url = String(data.url ?? "");
          return {
            taskId,
            status: "completed",
            progress: 100,
            result: { type: DataType.VIDEO, value: { url, type: "video", prompt: "" }, metadata: data },
          };
        }
        if (status === "failed") {
          return { taskId, status: "failed", error: String(data.error ?? "unknown failure") };
        }
      } catch (err) {
        if (i === SeedanceProvider.MAX_POLL_ATTEMPTS - 1) {
          const error = err instanceof Error ? err.message : String(err);
          return { taskId, status: "failed", error: "Poll error: " + error };
        }
      }
    }
    return { taskId, status: "failed", error: "Polling timeout" };
  }

  private _delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
