import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from '../types.ts';
import { DataType } from '../../types/data-types.ts';
import { ConfigProvider } from '../../config/ConfigProvider.ts';

export class QwenProvider implements IApiProvider {
  readonly providerId = 'qwen';
  readonly name = 'Qwen (通义千问)';
  private static readonly DEFAULT_ENDPOINT = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
  private static readonly MAX_RETRIES = 3;
  private static readonly RETRY_BASE_MS = 1000;
  private static readonly TIMEOUT_MS = 60_000;
  private logs: Array<{ timestamp: number; modelId: string; prompt: string; durationMs: number; success: boolean; error?: string; httpStatus?: number }> = [];

  private _log(entry: Omit<typeof this.logs[number], 'timestamp'>): void {
    this.logs.push({ timestamp: Date.now(), ...entry });
    console.log('[QwenProvider][' + (entry.success ? 'OK' : 'ERR') + '] modelId=' + entry.modelId + ' duration=' + entry.durationMs + 'ms' + (entry.error ? ' error=' + entry.error : ''));
  }
  getLogs(): ReadonlyArray<typeof this.logs[number]> { return this.logs; }
  clearLogs(): void { this.logs = []; }

  private _options: ProviderOptions | null = null;
  private get apiKey(): string | undefined {
    if (this._options?.apiKey) return this._options.apiKey;
    return ConfigProvider.get('QWEN_API_KEY');
  }
  private get endpoint(): string {
    if (this._options?.apiEndpoint) return this._options.apiEndpoint;
    return ConfigProvider.getWithDefault('QWEN_ENDPOINT', QwenProvider.DEFAULT_ENDPOINT);
  }
  private get useRealApi(): boolean { return ConfigProvider.getBoolean('USE_REAL_QWEN', false); }

  async execute(inputs: Record<string, unknown>, options?: ProviderOptions): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const prompt = String(inputs.prompt ?? '');
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    const modelId = String(modelConfig?.modelId ?? modelConfig?.model_id ?? 'qwen-plus');
    const systemPrompt = String(modelConfig?.systemPrompt ?? '');
    const temperature = Number(modelConfig?.temperature ?? 0.3);
    const maxTokens = Number(modelConfig?.maxTokens ?? 2000);
    const timeoutMs = options?.timeoutMs ?? QwenProvider.TIMEOUT_MS;
    const maxRetries = options?.retryCount ?? QwenProvider.MAX_RETRIES;

    if (!prompt) {
      const error = 'QwenProvider: prompt is required';
      this._log({ modelId, prompt: '', durationMs: 0, success: false, error });
      return { success: false, error, durationMs: 0 };
    }

    let lastError: string | undefined;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        // 模拟模式：不发起真实网络请求，直接返回模拟文本，避免无 API Key 时任务卡死
        if (!this.useRealApi) {
          const mockText = `[模拟模式] 针对「${prompt.slice(0, 60)}」的模拟LLM响应。模型=${modelId}，provider=${this.providerId}。请配置 USE_REAL_QWEN=true 和 QWEN_API_KEY 以启用真实调用。`;
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: 0, success: true });
          return {
            success: true,
            result: {
              output: { type: DataType.TEXT, value: mockText, metadata: { modelId, tokens: mockText.length, mock: true } },
            },
            rawResponse: { mock: true },
            durationMs: 0,
          };
        }
        const testError = (inputs.params as Record<string, unknown>)?.error as string | undefined;
        if (testError && !this.useRealApi) throw new Error('Mock error: ' + testError);

        const abortController = new AbortController();
        const timeoutId = setTimeout(() => abortController.abort(), timeoutMs);
        const messages: Array<{ role: string; content: string }> = [];
        if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
        messages.push({ role: 'user', content: prompt });

        const response = await fetch(this.endpoint + '/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (this.apiKey ?? '') },
          body: JSON.stringify({ model: this._mapModelId(modelId), messages, temperature, max_tokens: maxTokens }),
          signal: abortController.signal,
        });
        clearTimeout(timeoutId);
        const durationMs = Date.now() - startTime;

        if (!response.ok) {
          let errorMessage = 'HTTP ' + response.status;
          try { const ej = await response.json() as Record<string, unknown>; errorMessage = String((ej.error as any)?.message ?? ej.message ?? errorMessage); } catch {}
          lastError = 'Qwen API error (' + response.status + '): ' + errorMessage;
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError, httpStatus: response.status });
          if (attempt < maxRetries) await this._delay(QwenProvider.RETRY_BASE_MS * attempt);
          continue;
        }
        const data = await response.json() as Record<string, unknown>;
        const choices = data.choices as Array<{ message: { content: string } }> | undefined;
        const text = (choices?.[0] as any)?.message?.content ?? '';
        if (!text) { lastError = 'Qwen API returned empty response'; this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError }); continue; }
        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: true });
        return { success: true, result: { output: { type: DataType.TEXT, value: text, metadata: { modelId, tokens: text.length } } }, rawResponse: data, durationMs };
      } catch (err) {
        const error = err instanceof Error ? err?.message ?? "API error" : String(err);
        lastError = error.includes('abort') || error.includes('AbortError') ? 'Qwen API timeout after ' + timeoutMs + 'ms' : 'Network error: ' + error;
        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: lastError });
        if (attempt < maxRetries) await this._delay(QwenProvider.RETRY_BASE_MS * attempt);
      }
    }
    return { success: false, error: lastError ?? 'Unknown error', durationMs: Date.now() - startTime };
  }

  async queryStatus(_taskId: string): Promise<TaskStatus> { return { taskId: _taskId, status: "failed" }; }
  async cancel(_taskId: string): Promise<void> {}

  private _mapModelId(modelId: string): string {
    const m: Record<string, string> = { 'qwen-plus': 'qwen-plus', 'qwen-turbo': 'qwen-turbo', 'qwen-max': 'qwen-max', 'qwen-long': 'qwen-long' };
    return m[modelId] ?? modelId;
  }
  private _delay(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }
}