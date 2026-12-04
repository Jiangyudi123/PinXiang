import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from '../types.ts';
import { DataType } from '../../types/data-types.ts';
import { ConfigProvider } from '../../config/ConfigProvider.ts';

/**
 * FluxProvider — 通用 FLUX / 开放格式图像生成 Provider
 *
 * 设计为兼容 OpenAI 兼容格式的图片生成 API，可对接：
 *   - Stability AI (Stable Diffusion XL)
 *   - 任何 OpenAI 兼容的图片生成端点（含 apigoto 等国内中转站）
 *
 * 环境变量：
 *   FLUX_API_KEY    — API Token（可选；未配置时回落 OPENAI_API_KEY 走 apigoto 通道）
 *   FLUX_BASE_URL   — 可选，默认 https://api.stability.ai/v1
 *   OPENAI_API_KEY / OPENAI_ENDPOINT — apigoto 回落通道
 *
 * 支持的模型（通过 modelId 参数切换）：
 *   flux2-max / flux2-pro / flux2-flex — BFL FLUX.2 系列（apigoto 目录实测 id）
 *   flux-realism / flux-anime / flux-ultra — 旧型号
 */
export class FluxProvider implements IApiProvider {
  readonly providerId = 'flux';
  readonly name = 'FLUX / Stability AI';

  private static readonly DEFAULT_BASE_URL = 'https://api.stability.ai/v1';
  private static readonly DEFAULT_MODEL = 'flux-realism';
  private static readonly MAX_RETRIES = 3;
  private static readonly RETRY_BASE_MS = 2000;
  private static readonly TIMEOUT_MS = 120_000;

  /** FLUX 模型  实际 API 模型 ID 映射
   *  apigoto 目录实测：flux2-max → 实际 model id 为 flux-2-max；
   *  OpenAI 兼容通道直接透传 modelId（apigoto 用小写连字符 id） */
  private static readonly MODEL_MAP: Record<string, string> = {
    // 2026 最新 BFL FLUX.2 系列（apigoto 兼容 id）
    'flux2-max': 'flux-2-max',
    'flux2-pro': 'flux-2-pro',
    'flux2-flex': 'flex',
    // 旧型号兼容
    'flux-realism': 'flux-realism',
    'flux-anime': 'flux-anime',
    'flux-cablyai': 'flux-cablyai',
    'flux-ultra': 'flux-ultra',
    'stable-diffusion-3.5-large': 'stable-diffusion-3.5-large',
    'stable-diffusion-3.5-large-turbo': 'stable-diffusion-3.5-large-turbo',
    'stable-diffusion-xl-1.0': 'stable-diffusion-xl-1.0',
    'sdxl': 'stable-diffusion-xl-1.0',
  };

  private logs: Array<{ timestamp: number; modelId: string; prompt: string; durationMs: number; success: boolean; error?: string; httpStatus?: number }> = [];
  private _options: ProviderOptions | null = null;

  private _log(entry: Omit<typeof this.logs[number], 'timestamp'>): void {
    this.logs.push({ timestamp: Date.now(), ...entry });
    console.log(`[Flux][${entry.success ? 'OK' : 'ERR'}] model=${entry.modelId} duration=${entry.durationMs}ms ${entry.error ? 'error=' + entry.error : ''}`);
  }
  getLogs(): ReadonlyArray<typeof this.logs[number]> { return this.logs; }
  clearLogs(): void { this.logs = []; }

  private get apiKey(): string | undefined {
    if (this._options?.apiKey) return this._options.apiKey;
    // 优先走 FLUX_API_KEY（Stability 官方直连）；
    // 未配置时回落 OpenAI 兼容通道（apigoto 等中转站同样提供 flux-2 系列模型）
    return ConfigProvider.get('FLUX_API_KEY') || ConfigProvider.get('OPENAI_API_KEY');
  }
  private get baseUrl(): string {
    if (this._options?.apiEndpoint) return this._options.apiEndpoint;
    if (ConfigProvider.get('FLUX_API_KEY')) {
      return ConfigProvider.getWithDefault('FLUX_BASE_URL', FluxProvider.DEFAULT_BASE_URL);
    }
    return ConfigProvider.getWithDefault('OPENAI_ENDPOINT', 'https://api.openai.com/v1');
  }

  async execute(inputs: Record<string, unknown>, options?: ProviderOptions): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const prompt = String(inputs.prompt ?? '');
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    const modelId = String(modelConfig?.modelId ?? modelConfig?.model_id ?? FluxProvider.DEFAULT_MODEL);
    const size = String(modelConfig?.size ?? '1024x1024');
    const numImages = Number(modelConfig?.n ?? modelConfig?.num_images ?? 1);
    const negativePrompt = String(modelConfig?.negativePrompt ?? modelConfig?.negative_prompt ?? '');
    const steps = Number(modelConfig?.steps ?? 30);
    const timeoutMs = options?.timeoutMs ?? FluxProvider.TIMEOUT_MS;
    const maxRetries = options?.retryCount ?? FluxProvider.MAX_RETRIES;

    if (!prompt) {
      return { success: false, error: 'prompt is required', durationMs: 0 };
    }
    if (!this.apiKey) {
      return { success: false, error: 'FLUX_API_KEY not configured', durationMs: 0 };
    }

    let lastError: string | undefined;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const abortController = new AbortController();
        const timeoutId = setTimeout(() => abortController.abort(), timeoutMs);

        // 尝试 OpenAI 兼容格式（优先）
        const body: Record<string, unknown> = {
          model: FluxProvider.MODEL_MAP[modelId] ?? modelId,
          prompt,
          size,
          n: numImages,
        };
        if (negativePrompt) body['negative_prompt'] = negativePrompt;
        if (steps > 0) body['steps'] = steps;

        const response = await fetch(this.baseUrl + '/images/generations', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + this.apiKey,
          },
          body: JSON.stringify(body),
          signal: abortController.signal,
        });
        clearTimeout(timeoutId);
        const durationMs = Date.now() - startTime;

        if (!response.ok) {
          let errorMessage = 'HTTP ' + response.status;
          try {
            const ej = await response.json() as Record<string, unknown>;
            errorMessage = String((ej.error as any)?.message ?? ej.message ?? errorMessage);
          } catch {}
          lastError = 'Flux API error (' + response.status + '): ' + errorMessage;
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError, httpStatus: response.status });
          if (attempt < maxRetries) await this._delay(FluxProvider.RETRY_BASE_MS * attempt);
          continue;
        }

        const data = await response.json() as Record<string, unknown>;
        const results = (data.data as Array<{ url?: string; b64_json?: string }>) ?? [];
        if (results.length === 0) {
          lastError = 'Flux API returned no results';
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError });
          continue;
        }

        const first = results[0];
        let url = String(first.url ?? '');
        // OpenAI 兼容通道（apigoto）常返回 b64_json；裸 b64 不能当 URL 用（<img> 会静默失败但状态 success），
        // 必须转成 data URI 供前端直接渲染
        if (!url && first.b64_json) {
          const b64 = String(first.b64_json);
          url = 'data:image/png;base64,' + b64;
        }
        if (!url) {
          lastError = 'Flux API returned empty result URL';
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError });
          continue;
        }

        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: true });
        return {
          success: true,
          result: {
            output: {
              type: DataType.IMAGE,
              value: { url, type: 'image', prompt, width: Number(size.split('x')[0]) || 1024, height: Number(size.split('x')[1]) || 1024 },
              metadata: {
                modelId, size,
                modelRequested: modelId,
                modelEchoed: String((first as any).model ?? modelId),
                echoSource: (first as any).model ? 'response' : 'requested',
                mock: false,
              },
            },
          },
          rawResponse: data,
          durationMs,
        };
      } catch (err) {
        const error = err instanceof Error ? err?.message ?? 'API error' : String(err);
        lastError = error.includes('abort') || error.includes('AbortError') ? 'Flux API timeout after ' + timeoutMs + 'ms' : 'Network error: ' + error;
        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: lastError });
        if (attempt < maxRetries) await this._delay(FluxProvider.RETRY_BASE_MS * attempt);
      }
    }
    return { success: false, error: lastError ?? 'Unknown error', durationMs: Date.now() - startTime };
  }

  async queryStatus(_taskId: string): Promise<TaskStatus> {
    return { taskId: _taskId, status: 'failed' };
  }

  private _delay(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }
}
