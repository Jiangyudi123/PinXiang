function _ep(raw: string): string { return String(raw || '').replace(/\/+$/, ''); }
import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from '../types.ts';
import { DataType } from '../../types/data-types.ts';
import { ConfigProvider } from '../../config/ConfigProvider.ts';
import { appendFileSync } from 'node:fs';

/**
 * QwenImageProvider — 阿里云 DashScope 文生图 Provider
 *
 * 双模式（2026-10-13 实测确认）：
 *   1) 同步模式：POST {endpoint}/images/generations（OpenAI 兼容层）
 *      — qwen-image 系模型可用；wanx 系在专属 MaaS 端点 404、在原生 compatible-mode 端点也 404
 *   2) 异步任务模式（wanx 系走这里，实测 200 出图）：
 *      POST https://dashscope.aliyuncs.com/api/v1/services/aigc/text2image/image-synthesis
 *        headers: X-DashScope-Async: enable
 *        body: { model, input: { prompt }, parameters: { size: '1024*1024', n } }
 *      → 返回 output.task_id → 轮询 GET https://dashscope.aliyuncs.com/api/v1/tasks/{task_id}
 *        直到 output.task_status === 'SUCCEEDED'（output.results[0].url）/ 'FAILED'
 *      — 原生端点与 QWEN_ENDPOINT 配置无关（免费额度挂在原生 dashscope.aliyuncs.com 账号下）
 *
 * 尺寸约束（wanx-v1 实测 InvalidParameter 报错）：
 *   仅支持 1024*1024 / 720*1280 / 1280*720 / 768*1152，其余尺寸自动就近映射
 *
 * 环境变量：
 *   QWEN_API_KEY    — DashScope API Key（必填）
 *   QWEN_ENDPOINT   — 可选，默认 https://dashscope.aliyuncs.com/compatible-mode/v1（仅同步模式用）
 */
export class QwenImageProvider implements IApiProvider {
  readonly providerId = 'qwen_image';
  readonly name = 'Qwen Image (通义万相)';

  private static readonly DEFAULT_ENDPOINT = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
  /** wanx 系异步任务原生端点（与 QWEN_ENDPOINT 无关，免费额度在原生账号下） */
  private static readonly NATIVE_ENDPOINT = 'https://dashscope.aliyuncs.com';
  /** 异步任务模式：wanx 系模型走这里 */
  private static readonly ASYNC_MODELS = new Set([
    'wanx-v1', 'wanx-v1-plus',
    'wanx2.0-t2i-turbo', 'wanx2.1-t2i-turbo', 'wanx2.1-t2i-plus', 'wanx2.1-t2i-pro',
    'wanx2.1-imageedit', 'wanx-style-repaint-v1', 'wanx-sketch-to-image-lite',
    'wan2.6-image', 'wan2.5-i2i',
  ]);
  private static readonly MAX_RETRIES = 3;
  private static readonly RETRY_BASE_MS = 2000;
  private static readonly TIMEOUT_MS = 120_000;
  private static readonly POLL_INTERVAL_MS = 3000;
  private static readonly POLL_MAX_ATTEMPTS = 80; // 80 * 3s = 240s（wanx2.1-imageedit 编辑类偶发 >120s）
  private static readonly WANX_V1_SIZES = ['1024*1024', '720*1280', '1280*720', '768*1152'];

  private logs: Array<{ timestamp: number; modelId: string; prompt: string; durationMs: number; success: boolean; error?: string; httpStatus?: number }> = [];
  private _options: ProviderOptions | null = null;

  private _log(entry: Omit<typeof this.logs[number], 'timestamp'>): void {
    this.logs.push({ timestamp: Date.now(), ...entry });
    console.log(`[QwenImage][${entry.success ? 'OK' : 'ERR'}] model=${entry.modelId} duration=${entry.durationMs}ms ${entry.error ? 'error=' + entry.error : ''}`);
  }
  getLogs(): ReadonlyArray<typeof this.logs[number]> { return this.logs; }
  clearLogs(): void { this.logs = []; }

  private get apiKey(): string | undefined {
    if (this._options?.apiKey) return this._options.apiKey;
    return ConfigProvider.get('QWEN_API_KEY');
  }
  private get endpoint(): string {
    if (this._options?.apiEndpoint) return this._options.apiEndpoint;
    return ConfigProvider.getWithDefault('QWEN_ENDPOINT', QwenImageProvider.DEFAULT_ENDPOINT);
  }

  async execute(inputs: Record<string, unknown>, options?: ProviderOptions): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const prompt = String(inputs.prompt ?? '');
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    // DashScope 模型 ID 映射（默认 qwen-image-3.0-pro：专属 MaaS 端点实测 200 出图；
    // wanx2.1-t2i-turbo 在专属端点 404，wan 系 400，均不可用，故默认走 qwen-image 系）
    // wan 系免费额度走百炼原生端点 https://dashscope.aliyuncs.com/compatible-mode/v1 实测 200（2026-10-13）
    const modelId = String(modelConfig?.modelId ?? modelConfig?.model_id ?? 'qwen-image-3.0-pro');
    const size = String(modelConfig?.size ?? '1024x1024');
    const numImages = Number(modelConfig?.n ?? modelConfig?.num_images ?? 1);
    const style = String(modelConfig?.style ?? 'auto');
    const timeoutMs = options?.timeoutMs ?? QwenImageProvider.TIMEOUT_MS;
    const maxRetries = options?.retryCount ?? QwenImageProvider.MAX_RETRIES;

    if (!prompt) {
      return { success: false, error: 'prompt is required', durationMs: 0 };
    }
    if (!this.apiKey) {
      return { success: false, error: 'QWEN_API_KEY not configured', durationMs: 0 };
    }

    // wanx 系 → 原生端点异步任务模式（2026-10-13 实测：专属/原生同步端点均 404，原生异步 200 出图）
    if (QwenImageProvider.ASYNC_MODELS.has(this._mapModelId(modelId))) {
      const refUrl = String((inputs as Record<string, any>).image?.url ?? '');
      // 编辑类模型（wanx2.1-imageedit 等）可显式指定 function / mask_image_url：
      //  - 抠图/去背景/去水印 → 'description_edit_with_mask'（官方推荐，需 mask_image_url）
      //  - 普通指令编辑（加元素/改颜色）→ 'description_edit'（默认，无需 mask）
      const editFunction = String((inputs as Record<string, any>).editFunction ?? '');
      const maskUrl = String((inputs as Record<string, any>).maskImage?.url ?? (inputs as Record<string, any>).maskImageUrl ?? '');
      return this._executeAsyncTask(modelId, prompt, size, numImages, refUrl, startTime, editFunction, maskUrl);
    }

    let lastError: string | undefined;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const abortController = new AbortController();
        const timeoutId = setTimeout(() => abortController.abort(), timeoutMs);

        // OpenAI 兼容入口：body 必须顶层 prompt/size/n（不是原生 DashScope 的 input/parameters 结构）
        // 参考图（i2i）通过 images 字段喂（百炼兼容层对 /images/generations 的参考图约定；
        // 若该字段被忽略则退化为纯文生图，下游结果墙仍可出图，但需观察漂移率再定是否切原生 I2I 端点）
        const imagesArr: string[] = [];
        const refUrl = String((inputs as Record<string, any>).image?.url ?? '');
        if (refUrl && !refUrl.startsWith('data:')) imagesArr.push(refUrl);

        const body: Record<string, unknown> = {
          model: this._mapModelId(modelId),
          prompt,
          size,
          n: numImages,
        };
        if (imagesArr.length > 0) body.images = imagesArr;

        // 诊断：百炼 400 "Field 'prompt' must be a non-empty string" 定位——记下实际发出的 body
        appendFileSync(process.cwd() + '/n2_diag.log', `[${new Date().toISOString()}] endpoint=${this.endpoint}\n  modelConfig=${JSON.stringify(modelConfig)}\n  prompt=${JSON.stringify(prompt).slice(0, 200)}\n  body=${JSON.stringify(body).slice(0, 400)}\n`);
        const response = await fetch(_ep(this.endpoint) + "/images/generations", {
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
          lastError = 'Qwen API error (' + response.status + '): ' + errorMessage;
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError, httpStatus: response.status });
          if (attempt < maxRetries) await this._delay(QwenImageProvider.RETRY_BASE_MS * attempt);
          continue;
        }

        // OpenAI 兼容响应：data[].url；兜底再试原生 output.results[] 结构（不同地域端点行为可能不同）
        const data = await response.json() as Record<string, unknown>;
        const openaiResults = (data.data as any[]) ?? [];
        const nativeResults = ((data.output as any)?.results as any[]) ?? [];
        const results = openaiResults.length > 0 ? openaiResults : nativeResults;
        if (results.length === 0) {
          lastError = 'Qwen API returned no results';
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError });
          continue;
        }

        const first = results[0];
        // b64_image 不能当 URL（会静默渲染失败但显示 success），需转 data URI；
        // revised_prompt 也不是图片，绝不能兜底进 url（原代码会显示纯文本当"图片"）
        let url = String(first.url ?? '');
        if (!url && first.b64_image) {
          url = 'data:image/png;base64,' + String(first.b64_image);
        }
        if (!url) {
          lastError = "Qwen API returned empty result URL";
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: false, error: lastError });
          continue;
        }
        const revisedPrompt = String(first.revised_prompt ?? '');

        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs, success: true });
        return {
          success: true,
          result: {
            output: {
              type: DataType.IMAGE,
              value: { url, type: 'image', prompt, revisedPrompt, width: Number(size.split('x')[0]) ?? 1024, height: Number(size.split('x')[1]) ?? 1024 },
              metadata: { modelId, size },
            },
          },
          rawResponse: data,
          durationMs,
        };
      } catch (err) {
        const error = err instanceof Error ? err?.message ?? 'API error' : String(err);
        lastError = error.includes('abort') || error.includes('AbortError') ? 'Qwen API timeout after ' + timeoutMs + 'ms' : 'Network error: ' + error;
        this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: lastError });
        if (attempt < maxRetries) await this._delay(QwenImageProvider.RETRY_BASE_MS * attempt);
      }
    }
    return { success: false, error: lastError ?? 'Unknown error', durationMs: Date.now() - startTime };
  }

  async queryStatus(_taskId: string): Promise<TaskStatus> {
    return { taskId: _taskId, status: 'failed' };
  }

  /** DashScope 实际模型名称映射（专属 MaaS 端点实测：qwen-image 系可同步出图；wan 系免费额度走百炼原生端点） */
  private _mapModelId(modelId: string): string {
    const m: Record<string, string> = {
      'qwen-image-3.0-pro': 'qwen-image-3.0-pro',
      'qwen-image-3.0':     'qwen-image-3.0',
      'qwen-image-2.0':     'qwen-image-2.0',
      // 通义万相 wan 系（百炼免费额度：各 500 张/50 张，到期 2027-01-10）
      'wanx-v1':            'wanx-v1',
      'wanx-v1-plus':       'wanx-v1-plus',
      'wanx2.0-t2i-turbo':  'wanx2.0-t2i-turbo',
      'wanx2.1-t2i-turbo':  'wanx2.1-t2i-turbo',
      'wanx2.1-t2i-plus':   'wanx2.1-t2i-plus',
      'wanx2.1-t2i-pro':    'wanx2.1-t2i-pro',
      'wanx2.1-imageedit':  'wanx2.1-imageedit',
      'wanx-style-repaint-v1': 'wanx-style-repaint-v1',
      'wanx-sketch-to-image-lite': 'wanx-sketch-to-image-lite',
      'wan2.6-image':       'wan2.6-image',
      'wan2.5-i2i':         'wan2.5-i2i',
      // 兜底：未知模型名原样透传，让百炼自己报"模型不存在"
    };
    return m[modelId] ?? modelId;
  }

  /** 异步任务模式（wanx 系）：原生 image-synthesis 提交 + 轮询 /api/v1/tasks/{id} 拿图 */
  private async _executeAsyncTask(modelId: string, prompt: string, size: string, numImages: number, refUrl: string, startTime: number, editFunction?: string, maskUrl?: string): Promise<ApiExecutionResult> {
    const isEdit = modelId.includes('imageedit') || modelId === 'wan2.5-i2i' || modelId === 'wan2.6-image';
    const taskPath = isEdit
      ? 'image2image/image-synthesis'   // 图生图/编辑类走 i2i 服务（wanx2.1-imageedit / wan2.5-i2i / wan2.6-image）
      : 'text2image/image-synthesis';  // 文生图
    const apiBase = QwenImageProvider.NATIVE_ENDPOINT + '/api/v1';

    // 尺寸映射：原生端点只收 '宽*高' 格式，且 wanx-v1 仅 4 档合法尺寸，就近取
    const mappedSize = this._mapNativeSize(size, modelId);

    try {
      // 参考图处理：i2i 编辑模型（wanx2.1-imageedit 等）必填 base_image_url（官方 API 确认），
      // 且百炼云端拉不到本地 4000 的相对路径 /api/assets/... → 本地可访问的 URL 先下载转 base64 data URL
      let baseImageUrl: string = '';
      if (refUrl) {
        if (refUrl.startsWith('data:')) {
          baseImageUrl = refUrl;
        } else if (/^https?:\/\//.test(refUrl) && !/127\.0\.0\.1|localhost/.test(refUrl)) {
          baseImageUrl = refUrl; // 公网 URL 百炼可直接拉取
        } else {
          // 本地 /api/assets/... 或本机 http://127.0.0.1:4000/... → 下载转 base64
          const localBase = process.env.API_BASE || 'http://127.0.0.1:4000';
          const absUrl = refUrl.startsWith('http')
            ? refUrl
            : localBase + (refUrl.startsWith('/') ? refUrl : '/' + refUrl);
          try {
            const buf = await (await fetch(absUrl)).arrayBuffer();
            const b64 = Buffer.from(buf).toString('base64');
            baseImageUrl = 'data:image/jpeg;base64,' + b64;
            this._log({ modelId, prompt: 'local asset → base64 for i2i (' + buf.byteLength + 'B)', durationMs: Date.now() - startTime, success: true });
          } catch (dlErr) {
            return {
              success: false,
              error: 'Qwen i2i: 本地参考图下载失败（' + absUrl + '）: ' + (dlErr instanceof Error ? dlErr.message : String(dlErr)),
              durationMs: Date.now() - startTime,
            };
          }
        }
      }

      const input: Record<string, unknown> = { prompt };
      if (isEdit) {
        // wanx2.1-imageedit 官方必填：function + base_image_url（2026-10 实测确认）
        if (!baseImageUrl) {
          return { success: false, error: 'Qwen i2i: 编辑类模型（' + modelId + '）需要参考图 base_image_url，但输入 image 为空', durationMs: Date.now() - startTime };
        }
        // function 可显式指定，默认 description_edit（向后兼容）；抠图/去背景用 description_edit_with_mask（官方推荐）
        const func = editFunction || 'description_edit';
        input.function = func;
        input.base_image_url = baseImageUrl;
        // 若指定了 mask_image_url，透传给百炼（description_edit_with_mask 必需）
        if (maskUrl) {
          let maskImageUrl: string = '';
          if (maskUrl.startsWith('data:')) {
            maskImageUrl = maskUrl;
          } else if (/^https?:\/\//.test(maskUrl) && !/127\.0\.0.1|localhost/.test(maskUrl)) {
            maskImageUrl = maskUrl;
          } else {
            const localBase2 = process.env.API_BASE || 'http://127.0.0.1:4000';
            const absMaskUrl = maskUrl.startsWith('http')
              ? maskUrl
              : localBase2 + (maskUrl.startsWith('/') ? maskUrl : '/' + maskUrl);
            try {
              const buf = await (await fetch(absMaskUrl)).arrayBuffer();
              const b64 = Buffer.from(buf).toString('base64');
              maskImageUrl = 'data:image/png;base64,' + b64;
              this._log({ modelId, prompt: 'local mask → base64 for i2i (' + buf.byteLength + 'B)', durationMs: Date.now() - startTime, success: true });
            } catch (dlErr) {
              return {
                success: false,
                error: 'Qwen i2i: 本地 mask 下载失败（' + absMaskUrl + '）: ' + (dlErr instanceof Error ? dlErr.message : String(dlErr)),
                durationMs: Date.now() - startTime,
              };
            }
          }
          input.mask_image_url = maskImageUrl;
        }
      } else if (baseImageUrl) {
        // wanx-v1 文生图忽略参考图字段，不塞（避免多字段被校验拒）
      }

      const submitBody = JSON.stringify({
        model: this._mapModelId(modelId),
        input,
        parameters: { n: numImages, ...(isEdit ? {} : { size: mappedSize }) },
      });
      // 诊断：异步 i2i/t2i 提交 body 落盘（base_image_url 只记长度，不记完整 base64）
      try {
        appendFileSync(process.cwd() + '/qwen_i2i_diag.log', '[' + new Date().toISOString() + '] taskPath=' + taskPath + ' model=' + this._mapModelId(modelId) + ' prompt=' + JSON.stringify(prompt).slice(0, 200) + ' base_image_url=' + (input.base_image_url ? 'data_url(' + String(input.base_image_url).length + ' chars)' : '(none)') + ' size=' + mappedSize + ' n=' + numImages + '\n');
      } catch { /* 诊断失败不影响主流程 */ }
      const submitRes = await fetch(apiBase + '/services/aigc/' + taskPath, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + this.apiKey,
          'X-DashScope-Async': 'enable',
        },
        body: submitBody,
      });
      const submitData = await submitRes.json() as Record<string, unknown>;
      if (!submitRes.ok) {
        const msg = String((submitData as any)?.message ?? (submitData as any)?.error ?? submitData);
        return { success: false, error: 'Qwen async submit failed (' + submitRes.status + '): ' + msg, durationMs: Date.now() - startTime, rawResponse: submitData };
      }
      const taskId = String((submitData.output as any)?.task_id ?? '');
      if (!taskId) {
        return { success: false, error: 'Qwen async submit returned no task_id', durationMs: Date.now() - startTime, rawResponse: submitData };
      }

      // 轮询任务状态（3s 间隔 × 40 次 = 120s，对齐出图超时）
      let pollCount = 0;
      for (let i = 0; i < QwenImageProvider.POLL_MAX_ATTEMPTS; i++) {
        await this._delay(QwenImageProvider.POLL_INTERVAL_MS);
        const pollRes = await fetch(apiBase + '/tasks/' + taskId, {
          headers: { 'Authorization': 'Bearer ' + this.apiKey },
        });
        const pollData = await pollRes.json() as Record<string, unknown>;
        const output = (pollData.output as any) ?? {};
        const status = String(output.task_status ?? '');
        pollCount++;
        // 逐次轮询诊断（限前 20 次，避免刷屏）：定位 PENDING/RUNNING/FAILED 卡在哪
        if (pollCount <= 20) {
          try {
            appendFileSync(process.cwd() + '/qwen_i2i_diag.log', '[' + new Date().toISOString() + '] taskId=' + String(taskId).slice(0, 24) + ' poll=' + pollCount + ' status=' + status + ' code=' + String(output.code ?? '') + ' msg=' + String(output.message ?? '').slice(0, 200) + '\n');
          } catch { /* 诊断失败不影响主流程 */ }
        }
        if (status === 'SUCCEEDED') {
          const results: any[] = output.results ?? [];
          if (results.length === 0) {
            return { success: false, error: 'Qwen async task SUCCEEDED but no results: ' + JSON.stringify(output).slice(0, 300), durationMs: Date.now() - startTime, rawResponse: pollData };
          }
          const url = String(results[0].url ?? '');
          if (!url) {
            return { success: false, error: 'Qwen async task succeeded but empty result url', durationMs: Date.now() - startTime, rawResponse: pollData };
          }
          const revisedPrompt = String(results[0].revised_prompt ?? '');
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: true });
          return {
            success: true,
            result: {
              output: {
                type: DataType.IMAGE,
                value: { url, type: 'image', prompt, revisedPrompt, width: 1024, height: 1024 },
                metadata: { modelId, size: mappedSize, taskId },
              },
            },
            rawResponse: pollData,
            durationMs: Date.now() - startTime,
          };
        }
        if (status === 'FAILED' || status === 'UNKNOWN') {
          const msg = String(output.message ?? output.code ?? 'task failed');
          this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: msg });
          return { success: false, error: 'Qwen async task ' + status + ': ' + msg + ' raw=' + JSON.stringify(output).slice(0, 300), durationMs: Date.now() - startTime, rawResponse: pollData };
        }
        // PENDING / RUNNING → 继续轮询
      }
      this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error: 'task poll timeout after ' + QwenImageProvider.POLL_MAX_ATTEMPTS + ' attempts' });
      return { success: false, error: 'Qwen async task poll timeout (' + taskId + ')', durationMs: Date.now() - startTime };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this._log({ modelId, prompt: prompt.slice(0, 40), durationMs: Date.now() - startTime, success: false, error });
      return { success: false, error: 'Qwen async error: ' + error, durationMs: Date.now() - startTime };
    }
  }

  /** 尺寸映射：'1024x1024'→'1024*1024'；wanx-v1 仅 4 档合法（1024*1024/720*1280/1280*720/768*1152），就近取 */
  private _mapNativeSize(size: string, modelId: string): string {
    const [w, h] = size.toLowerCase().split(/x|\*/).map(Number);
    const fmt = (a: number, b: number) => a + '*' + b;
    if (modelId === 'wanx-v1' || modelId === 'wanx-v1-plus') {
      const legal = QwenImageProvider.WANX_V1_SIZES;
      if (legal.includes(fmt(w || 1024, h || 1024))) return fmt(w || 1024, h || 1024);
      // 非合法尺寸：按宽高比就近选
      const ratio = (w && h) ? w / h : 1;
      const targets = legal.map(s => { const [a, b] = s.split('*').map(Number); return { s, r: a / b }; });
      targets.sort((a, b) => Math.abs(a.r - ratio) - Math.abs(b.r - ratio));
      return targets[0].s;
    }
    return fmt(w || 1024, h || 1024);
  }

  private _delay(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }
}
