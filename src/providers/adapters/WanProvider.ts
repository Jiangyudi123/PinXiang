import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from "../types.ts";
import { DataType } from "../../types/data-types.ts";
import { ConfigProvider } from "../../config/ConfigProvider.ts";

/**
 * WanProvider — 阿里通义万相视频生成适配器
 *
 * API 端点：POST https://dashscope.aliyuncs.com/compatible-mode/api/v1/videos/generations
 * Auth: Bearer token (DashScope API Key)
 *
 * 环境变量：
 *   WAN_API_KEY — DashScope API Key
 *   WAN_ENDPOINT — 可选，默认 https://dashscope.aliyuncs.com/compatible-mode/api/v1
 *
 * 支持的模型：
 *   wan3.0-video — Wan 3.0 视频生成（最新一代，支持30秒+原生音频）
 */
export class WanProvider implements IApiProvider {
  readonly providerId = "wan";
  readonly name = "Wan (阿里通义万相)";

  private static readonly DEFAULT_ENDPOINT = "https://dashscope.aliyuncs.com/compatible-mode/api/v1";
  private static readonly POLL_INTERVAL_MS = 5000;
  private static readonly MAX_POLL_ATTEMPTS = 60;
  private static readonly MAX_RETRIES = 3;
  private static readonly RETRY_BASE_MS = 2000;
  private static readonly TIMEOUT_MS = 300_000;

  private logs: Array<{ timestamp: number; modelId: string; prompt: string; durationMs: number; success: boolean; error?: string; httpStatus?: number; taskId?: string }> = [];
  private _options: ProviderOptions | null = null;

  private _log(entry: Omit<typeof this.logs[number], "timestamp">): void {
    this.logs.push({ timestamp: Date.now(), ...entry });
    const maskedKey = this.apiKey ? this.apiKey.slice(0, 4) + "***" : "none";
    console.log(`[WanProvider][${entry.success ? "OK" : "ERR"}] modelId=${entry.modelId} duration=${entry.durationMs}ms ${entry.error ? "error=" + entry.error : ""} key=${maskedKey}`);
  }
  getLogs(): ReadonlyArray<typeof this.logs[number]> { return this.logs; }
  clearLogs(): void { this.logs = []; }

  private get apiKey(): string | undefined {
    if (this._options?.apiKey) return this._options.apiKey;
    // 优先走 WAN_API_KEY（阿里 DashScope 官方直连）；
    // 未配置时回落 OpenAI 兼容通道（apigoto 等中转站同样提供 wan2.6/wan2.7 系列视频模型，
    // 且 apigoto 的 /v1/videos 端点协议与官方兼容）
    return ConfigProvider.get("WAN_API_KEY") || ConfigProvider.get("OPENAI_API_KEY");
  }
  private get endpoint(): string {
    if (this._options?.apiEndpoint) return this._options.apiEndpoint;
    if (ConfigProvider.get("WAN_API_KEY")) {
      return ConfigProvider.getWithDefault("WAN_ENDPOINT", WanProvider.DEFAULT_ENDPOINT);
    }
    return ConfigProvider.getWithDefault("OPENAI_ENDPOINT", "https://api.openai.com/v1");
  }
  /** 视频提交路径：官方 /videos/generations；apigoto /videos */
  private get videoSubmitPath(): string {
    if (this._options?.apiEndpoint) return "/videos/generations";
    if (ConfigProvider.get("WAN_API_KEY")) return "/videos/generations";
    return "/videos";
  }
  /** 模型 id 归一化：apigoto 目录用小写 id（wan2.6-t2v），官方目录用大写。走 OpenAI 通道时转小写 */
  private normalizeModelId(modelId: string): string {
    if (this._options?.apiEndpoint) return modelId;
    if (ConfigProvider.get("WAN_API_KEY")) return modelId;
    return modelId.toLowerCase();
  }

  async execute(inputs: Record<string, unknown>, options?: ProviderOptions): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const prompt = String(inputs.prompt ?? "");
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    const modelId = this.normalizeModelId(String(modelConfig?.modelId ?? "wan3.0-video"));
    const size = String(modelConfig?.size ?? "1920x1080");
    const duration = Number(modelConfig?.duration ?? 10);
    const numVideos = Number(modelConfig?.n ?? 1);
    const timeoutMs = options?.timeoutMs ?? WanProvider.TIMEOUT_MS;
    const maxRetries = options?.retryCount ?? WanProvider.MAX_RETRIES;

    if (!prompt) {
      const error = "WanProvider: prompt is required";
      this._log({ modelId, prompt: "", durationMs: 0, success: false, error });
      return { success: false, error, durationMs: 0 };
    }
    if (!this.apiKey) {
      const error = "WAN_API_KEY not configured";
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
          input: { prompt },
          parameters: { size, duration, n: numVideos },
        };

        // 如果有图片输入，添加图片 URL
        const imageInput = inputs.image as { url?: string } | undefined;
        if (imageInput?.url) {
          body["input"] = { ...body["input"] as Record<string, unknown>, image_url: imageInput.url };
        }

        const response = await fetch(this.endpoint + this.videoSubmitPath, {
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
          lastError = "Wan API error (" + response.status + "): " + errorMessage;
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError, httpStatus: response.status });
          if (attempt < maxRetries) await this._delay(WanProvider.RETRY_BASE_MS * attempt);
          continue;
        }

        const data = await response.json() as Record<string, unknown>;
        const taskId = String(data.task_id ?? data.id ?? `wan-${Date.now()}`);
        const status = String(data.status ?? "queued");

        if (status === "completed" && data.url) {
          const url = String(data.url);
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: true, taskId });
          return {
            success: true,
            result: {
              output: {
                type: DataType.VIDEO,
                value: { url, type: "video", prompt },
                metadata: {
                  modelId, size, duration,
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
        lastError = error.includes("abort") || error.includes("AbortError") ? "Wan API timeout after " + timeoutMs + "ms" : "Network error: " + error;
        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: lastError });
        if (attempt < maxRetries) await this._delay(WanProvider.RETRY_BASE_MS * attempt);
      }
    }
    return { success: false, error: lastError ?? "Unknown error", durationMs: Date.now() - startTime };
  }

  async queryStatus(taskId: string): Promise<TaskStatus> {
    if (!this.apiKey) return { taskId, status: "failed", error: "WAN_API_KEY or OPENAI_API_KEY not configured" };

    for (let i = 0; i < WanProvider.MAX_POLL_ATTEMPTS; i++) {
      await this._delay(WanProvider.POLL_INTERVAL_MS);
      try {
        // 官方协议 GET /videos/{id}；apigoto 同样为 GET /videos/{id}（提交路径不同但查询路径一致）
        const response = await fetch(this.endpoint + "/videos/" + encodeURIComponent(taskId), {
          headers: { "Authorization": "Bearer " + this.apiKey },
        });

        if (!response.ok) {
          const errText = await response.text();
          // 40402 "video not found" 等：任务可能尚未注册完成，继续轮询而非直接失败
          const code = String((JSON.parse(errText || "{}") as any).code ?? "");
          if (response.status === 404 && (code === "40402" || i < 3)) {
            continue;
          }
          return { taskId, status: "failed", error: "HTTP " + response.status + ": " + errText.slice(0, 100) };
        }

        const data = await response.json() as Record<string, unknown>;
        const status = String(data.status ?? "unknown");

        if (status === "completed") {
          const url = String((data as any).url ?? (data as any).video_url ?? "");
          return {
            taskId,
            status: "completed",
            progress: 100,
            result: {
              type: DataType.VIDEO,
              value: { url, type: "video", prompt: "" },
              metadata: {
                ...data,
                modelRequested: String((data as any).model ?? ""),
                echoSource: (data as any).model ? "response" : "requested",
                mock: false,
              },
            },
          };
        }
        if (status === "failed") {
          return { taskId, status: "failed", error: String(data.error ?? "unknown failure") };
        }
      } catch (err) {
        if (i === WanProvider.MAX_POLL_ATTEMPTS - 1) {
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
