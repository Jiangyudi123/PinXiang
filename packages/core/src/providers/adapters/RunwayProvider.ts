import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from "../types.ts";
import { DataType } from "../../types/data-types.ts";
import { ConfigProvider } from "../../config/ConfigProvider.ts";

interface LogEntry { timestamp: number; modelId: string; prompt: string; durationMs: number; success: boolean; error?: string; httpStatus?: number }

/**
 * RunwayProvider — Runway AI 视频生成适配器
 *
 * API 端点：
 *   POST https://api.runwayml.com/v1/image_to_video  (图生视频)
 *   POST https://api.runwayml.com/v1/text_to_video    (文生视频)
 *   GET  https://api.runwayml.com/v1/tasks/{id}       (查询任务)
 * Auth: Bearer token (RUNWAY_API_KEY)
 *
 * 支持的模型：
 *   runway-gen-4.5 — Runway 最新旗舰视频模型（Artificial Analysis Video Arena #1）
 *   runway-gen-4   — 世界一致性视频模型
 *
 * 环境变量：
 *   RUNWAY_API_KEY    — Runway API Key（必填）
 *   RUNWAY_ENDPOINT   — 可选，默认 https://api.runwayml.com
 */
export class RunwayProvider implements IApiProvider {
  readonly providerId = "runway";
  readonly name = "Runway";

  private static readonly DEFAULT_ENDPOINT = "https://api.runwayml.com";
  private static readonly POLL_INTERVAL_MS = 3000;
  private static readonly MAX_POLL_ATTEMPTS = 60;
  private static readonly MAX_RETRIES = 3;
  private static readonly RETRY_BASE_MS = 2000;
  private static readonly TIMEOUT_MS = 120_000;

  private logs: LogEntry[] = [];
  private _options: ProviderOptions | null = null;

  private _log(entry: Omit<LogEntry, "timestamp">): void {
    this.logs.push({ timestamp: Date.now(), ...entry });
    console.log(`[Runway][${entry.success ? "OK" : "ERR"}] model=${entry.modelId} duration=${entry.durationMs}ms ${entry.error ? "error=" + entry.error : ""}`);
  }
  getLogs(): ReadonlyArray<LogEntry> { return this.logs; }
  clearLogs(): void { this.logs = []; }

  private get apiKey(): string | undefined {
    if (this._options?.apiKey) return this._options.apiKey;
    return ConfigProvider.get("RUNWAY_API_KEY");
  }
  private get endpoint(): string {
    if (this._options?.apiEndpoint) return this._options.apiEndpoint;
    return ConfigProvider.getWithDefault("RUNWAY_ENDPOINT", RunwayProvider.DEFAULT_ENDPOINT);
  }

  async execute(inputs: Record<string, unknown>, options?: ProviderOptions): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const prompt = String(inputs.prompt ?? "");
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    const modelId = String(modelConfig?.modelId ?? "runway-gen-4.5");
    const duration = Number(modelConfig?.duration ?? 5);
    const imageInput = inputs.image as { url?: string } | undefined;
    const imageUrl = imageInput?.url?.trim();
    const timeoutMs = options?.timeoutMs ?? RunwayProvider.TIMEOUT_MS;

    if (!prompt && !imageUrl) {
      return { success: false, error: "RunwayProvider: prompt or image required", durationMs: 0 };
    }
    if (!this.apiKey) {
      return { success: false, error: "RUNWAY_API_KEY not configured", durationMs: 0 };
    }

    const isI2V = !!imageUrl;
    const apiUrl = isI2V
      ? `${this.endpoint}/v1/image_to_video`
      : `${this.endpoint}/v1/text_to_video`;

    let lastError: string | undefined;
    for (let attempt = 1; attempt <= RunwayProvider.MAX_RETRIES; attempt++) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        const body: Record<string, unknown> = {
          model: modelId,
          duration: duration,
        };
        if (prompt) body.prompt = prompt;
        if (imageUrl) body.imagePrompt = imageUrl;

        const response = await fetch(apiUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + this.apiKey,
            "X-Runway-Version": "2024-11-06",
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
            errorMessage = String((ej as any).detail ?? (ej as any).message ?? errorMessage);
          } catch {}
          lastError = "Runway API error (" + response.status + "): " + errorMessage;
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError, httpStatus: response.status });
          if (attempt < RunwayProvider.MAX_RETRIES) await this._delay(RunwayProvider.RETRY_BASE_MS * attempt);
          continue;
        }

        const data = await response.json() as Record<string, unknown>;
        const taskId = String(data.id ?? "");
        if (!taskId) {
          lastError = "Runway API returned no task id";
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError });
          continue;
        }

        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: true });
        return {
          success: true,
          taskId,
          rawResponse: data,
          durationMs,
        };
      } catch (err) {
        const error = err instanceof Error ? err?.message ?? "API error" : String(err);
        lastError = error.includes("abort") || error.includes("AbortError")
          ? "Runway API timeout after " + timeoutMs + "ms"
          : "Network error: " + error;
        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: lastError });
        if (attempt < RunwayProvider.MAX_RETRIES) await this._delay(RunwayProvider.RETRY_BASE_MS * attempt);
      }
    }
    return { success: false, error: lastError ?? "Unknown error", durationMs: Date.now() - startTime };
  }

  async queryStatus(taskId: string): Promise<TaskStatus> {
    if (!this.apiKey) {
      return { taskId, status: "failed", error: "RUNWAY_API_KEY not configured" };
    }
    for (let i = 0; i < RunwayProvider.MAX_POLL_ATTEMPTS; i++) {
      await this._delay(RunwayProvider.POLL_INTERVAL_MS);
      try {
        const response = await fetch(`${this.endpoint}/v1/tasks/${taskId}`, {
          headers: {
            "Authorization": "Bearer " + this.apiKey,
            "X-Runway-Version": "2024-11-06",
          },
        });
        if (!response.ok) {
          const errText = await response.text();
          return { taskId, status: "failed", error: "HTTP " + response.status + ": " + errText.slice(0, 100) };
        }
        const data = await response.json() as Record<string, unknown>;
        const status = String(data.status ?? "unknown");
        if (status === "succeeded") {
          const out = (data as any).output ?? (data as any).results ?? [];
          const url = Array.isArray(out) ? (out[0]?.url ?? out[0] ?? "") : (out.url ?? "");
          return {
            taskId, status: "completed", progress: 100,
            result: {
              type: DataType.VIDEO,
              value: { url: String(url), type: "video", prompt: "" },
              metadata: data,
            },
          };
        }
        if (status === "failed" || status === "error") {
          return { taskId, status: "failed", error: String((data as any).failures?.[0] ?? "Video generation failed") };
        }
        // queued / processing → 继续轮询
      } catch {
        if (i === RunwayProvider.MAX_POLL_ATTEMPTS - 1) {
          return { taskId, status: "failed", error: "Polling timeout" };
        }
      }
    }
    return { taskId, status: "failed", error: "Polling timeout" };
  }

  private _delay(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }
}
