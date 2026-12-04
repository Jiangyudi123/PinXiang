import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from "../types.ts";
import { DataType } from "../../types/data-types.ts";
import { ConfigProvider } from "../../config/ConfigProvider.ts";

// GPTImageProvider.DEFAULT_ENDPOINT 是 private，这里直接写死 OpenAI 默认端点
const OPENAI_DEFAULT_ENDPOINT = "https://api.openai.com/v1";

/**
 * HailuoProvider — MiniMax Hailuo 视频生成适配器
 *
 * API 端点：POST https://api.minimaxi.com/v1
 * Auth: Bearer token (MiniMax API Key)
 *
 * 环境变量：
 *   HAILUO_API_KEY — MiniMax API Key
 *   HAILUO_ENDPOINT — 可选，默认 https://api.minimaxi.com/v1
 */
export class HailuoProvider implements IApiProvider {
  readonly providerId = "hailuo";
  readonly name = "Hailuo (MiniMax)";

  private static readonly DEFAULT_ENDPOINT = "https://api.minimaxi.com/v1";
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
    console.log(`[HailuoProvider][${entry.success ? "OK" : "ERR"}] modelId=${entry.modelId} duration=${entry.durationMs}ms ${entry.error ? "error=" + entry.error : ""} key=${maskedKey}`);
  }
  getLogs(): ReadonlyArray<typeof this.logs[number]> { return this.logs; }
  clearLogs(): void { this.logs = []; }

  private get apiKey(): string | undefined {
    if (this._options?.apiKey) return this._options.apiKey;
    // 优先走 HAILUO_API_KEY（MiniMax 官方直连）；
    // 未配置时回落 OpenAI 兼容通道（apigoto 等中转站同样提供 MiniMax-Hailuo 系列模型，
    // 且 apigoto 的 /v1/videos 端点协议与 MiniMax 官方一致）
    return ConfigProvider.get("HAILUO_API_KEY") || ConfigProvider.get("OPENAI_API_KEY");
  }
  private get endpoint(): string {
    if (this._options?.apiEndpoint) return this._options.apiEndpoint;
    // 若走回落通道（OPENAI_API_KEY），端点也应跟 OPENAI_ENDPOINT 保持一致
    if (ConfigProvider.get("HAILUO_API_KEY")) {
      return ConfigProvider.getWithDefault("HAILUO_ENDPOINT", HailuoProvider.DEFAULT_ENDPOINT);
    }
    return ConfigProvider.getWithDefault("OPENAI_ENDPOINT", OPENAI_DEFAULT_ENDPOINT);
  }

  /** 视频提交/查询的路径后缀：
   *  - MiniMax 官方协议（HAILUO_ENDPOINT / 默认 api.minimaxi.com/v1）：POST /videos/generations，GET /videos/{id}
   *  - OpenAI 兼容中转站（apigoto 等，OPENAI_ENDPOINT 形如 https://host/v1）：POST /videos，GET /videos/{id}
   *  判断依据：是否显式配了 HAILUO_API_KEY（官方直连）；否则走 OPENAI 通道（apigoto） */
  private get useOfficialProtocol(): boolean {
    if (this._options?.apiEndpoint) return true; // 节点自定义 URL 一律走官方协议
    return !!ConfigProvider.get("HAILUO_API_KEY");
  }
  /** 视频提交路径：官方 /videos/generations；apigoto /videos */
  private get videoSubmitPath(): string {
    return this.useOfficialProtocol ? "/videos/generations" : "/videos";
  }
  /** 视频查询路径：官方 GET /videos/{id}；apigoto GET /videos/{id}（apigoto 端点同形） */
  private videoQueryPath(taskId: string): string {
    return "/videos/" + encodeURIComponent(taskId);
  }
  /** 模型 id 归一化：apigoto 目录用小写 id（minimax-hailuo-2.3），官方目录用大写（MiniMax-Hailuo-2.3）。
   * 走 OpenAI 通道时转小写；走官方通道保持原样。 */
  private normalizeModelId(modelId: string): string {
    if (this.useOfficialProtocol) return modelId;
    return modelId.toLowerCase();
  }

  async execute(inputs: Record<string, unknown>, options?: ProviderOptions): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const prompt = String(inputs.prompt ?? "");
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    const modelId = this.normalizeModelId(String(modelConfig?.modelId ?? "MiniMax-Hailuo-2.3"));
    const size = String(modelConfig?.size ?? "1280x720");
    const numVideos = Number(modelConfig?.n ?? 1);
    const timeoutMs = options?.timeoutMs ?? HailuoProvider.TIMEOUT_MS;
    const maxRetries = options?.retryCount ?? HailuoProvider.MAX_RETRIES;

    if (!prompt) {
      const error = "HailuoProvider: prompt is required";
      this._log({ modelId, prompt: "", durationMs: 0, success: false, error });
      return { success: false, error, durationMs: 0 };
    }
    if (!this.apiKey) {
      const error = "HAILUO_API_KEY not configured";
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
          n: numVideos,
        };

        const imageInput = inputs.image as { url?: string } | undefined;
        if (imageInput?.url) {
          body["image_url"] = imageInput.url;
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
          lastError = "Hailuo API error (" + response.status + "): " + errorMessage;
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError, httpStatus: response.status });
          if (attempt < maxRetries) await this._delay(HailuoProvider.RETRY_BASE_MS * attempt);
          continue;
        }

        const data = await response.json() as Record<string, unknown>;
        const taskId = String(data.task_id ?? data.id ?? `hailuo-${Date.now()}`);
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
                // 回显：apigoto 响应通常不带 model 字段，回落 requested
                metadata: {
                  modelId, size,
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
        lastError = error.includes("abort") || error.includes("AbortError") ? "Hailuo API timeout after " + timeoutMs + "ms" : "Network error: " + error;
        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: lastError });
        if (attempt < maxRetries) await this._delay(HailuoProvider.RETRY_BASE_MS * attempt);
      }
    }
    return { success: false, error: lastError ?? "Unknown error", durationMs: Date.now() - startTime };
  }

  async queryStatus(taskId: string): Promise<TaskStatus> {
    if (!this.apiKey) return { taskId, status: "failed", error: "HAILUO_API_KEY or OPENAI_API_KEY not configured" };

    for (let i = 0; i < HailuoProvider.MAX_POLL_ATTEMPTS; i++) {
      await this._delay(HailuoProvider.POLL_INTERVAL_MS);
      try {
        const response = await fetch(this.endpoint + this.videoQueryPath(taskId), {
          headers: { "Authorization": "Bearer " + this.apiKey },
        });

        if (!response.ok) {
          const errText = await response.text();
          return { taskId, status: "failed", error: "HTTP " + response.status + ": " + errText.slice(0, 100) };
        }

        const data = await response.json() as Record<string, unknown>;
        const status = String(data.status ?? "unknown");

        if (status === "completed") {
          // 兼容：url 可能在顶层，也可能在 video_url / output.url
          const url = String((data as any).url ?? (data as any).video_url ?? (data as any).output?.url ?? "");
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
        if (i === HailuoProvider.MAX_POLL_ATTEMPTS - 1) {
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
