import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from '../types.ts';
import { DataType } from '../../types/data-types.ts';
import { ConfigProvider } from '../../config/ConfigProvider.ts';
import { AgnesProvider } from './AgnesProvider.ts';
import { QwenImageProvider } from './QwenImageProvider.ts';
import { FluxProvider } from './FluxProvider.ts';
import { GPTImageProvider } from './GPTImageProvider.ts';
import { SeedreamProvider } from './SeedreamProvider.ts';

/**
 * MultiImageProvider — 通用图像生成路由 Provider
 *
 * 根据 providerId 自动路由到对应的具体 Provider：
 *   - agnes:       AgnesProvider
 *   - qwen_image:  QwenImageProvider
 *   - flux:        FluxProvider
 *   - openai:      GPTImageProvider
 */
export class MultiImageProvider implements IApiProvider {
  readonly providerId = 'multi_image';
  readonly name = '多模型图像生成';

  private static readonly DEFAULT_TIMEOUT = 120_000;
  private static readonly MAX_RETRIES = 3;
  private static readonly RETRY_BASE_MS = 2000;

  private logs: Array<{ timestamp: number; providerId: string; modelId: string; prompt: string; durationMs: number; success: boolean; error?: string; httpStatus?: number }> = [];

  private _log(entry: Omit<typeof this.logs[number], 'timestamp'>): void {
    this.logs.push({ timestamp: Date.now(), ...entry });
    console.log(`[MultiImage][${entry.success ? 'OK' : 'ERR'}] provider=${entry.providerId} model=${entry.modelId} duration=${entry.durationMs}ms ${entry.error ? 'error=' + entry.error : ''}`);
  }
  getLogs(): ReadonlyArray<typeof this.logs[number]> { return this.logs; }
  clearLogs(): void { this.logs = []; }

  private _options: ProviderOptions | null = null;

  async execute(inputs: Record<string, unknown>, options?: ProviderOptions): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const prompt = String(inputs.prompt ?? '');
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    const rawProviderId = String(modelConfig?.providerId ?? modelConfig?.provider ?? inputs.providerId ?? 'agnes');
    const providerId = rawProviderId.toLowerCase();
    const modelId = String(modelConfig?.modelId ?? modelConfig?.model_id ?? 'default');
    const timeoutMs = options?.timeoutMs ?? MultiImageProvider.DEFAULT_TIMEOUT;
    const maxRetries = options?.retryCount ?? MultiImageProvider.MAX_RETRIES;

    if (!prompt) {
      const err = 'prompt is required';
      this._log({ providerId, modelId, prompt: '', durationMs: 0, success: false, error: err });
      return { success: false, error: err, durationMs: 0 };
    }

    const subProvider = this._resolveProvider(providerId);
    if (!subProvider) {
      const err = `Provider "${providerId}" not found. Available: agnes, qwen_image, flux, openai`;
      this._log({ providerId, modelId, prompt: prompt.slice(0, 40), durationMs: 0, success: false, error: err });
      return { success: false, error: err, durationMs: 0 };
    }

    let lastError: string | undefined;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const result = await subProvider.execute(inputs, options);
        this._log({ providerId, modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: result.success, error: result.error });
        return result;
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        lastError = error;
        if (attempt < maxRetries) await this._delay(MultiImageProvider.RETRY_BASE_MS * attempt);
      }
    }
    return { success: false, error: lastError ?? 'Unknown error', durationMs: Date.now() - startTime };
  }

  async queryStatus(taskId: string): Promise<TaskStatus> {
    return { taskId, status: 'failed', error: 'MultiImageProvider does not support status polling' };
  }

  private _resolveProvider(providerId: string): IApiProvider | null {
    switch (providerId) {
      case 'agnes':   return new AgnesProvider();
      case 'qwen_image': return new QwenImageProvider();
      case 'flux':    return new FluxProvider();
      case 'openai':  return new GPTImageProvider();
      case 'seedream': return new SeedreamProvider();
      default:        return null;
    }
  }

  private _delay(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }
}
