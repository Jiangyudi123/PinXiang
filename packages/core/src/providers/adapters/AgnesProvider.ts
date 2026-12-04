function _ep(raw: string): string { return String(raw || '').replace(/\/+$/, ''); }
import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus } from '../types.ts';
import { DataType } from '../../types/data-types.ts';
import { ConfigProvider } from '../../config/ConfigProvider.ts';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

/**
 * 请求日志条目
 */
interface RequestLog {
  timestamp: number;
  providerId: string;
  modelId: string;
  modelType: string;
  prompt: string;
  durationMs: number;
  success: boolean;
  taskId?: string;
  error?: string;
  httpStatus?: number;
}

/**
 * AgnesProvider ?Agnes AI 模型适配?
 *
 * 支持?API 端点（OpenAI 兼容）：
 *   POST /v1/images/generations   ?图片生成（同步返回）
 *   POST /v1/video/generations    ?视频生成（异步，返回 taskId?
 *   GET  /v1/video/{taskId}      ?查询视频任务状?
 *
 * 环境变量?
 *   AGNES_API_KEY          ?API 密钥（必须）
 *   AGNES_ENDPOINT         ?API 基础地址（默?https://apihub.agnes-ai.com/v1?
 *   USE_REAL_AGNES_API     ?是否启用真实 API（false=模拟模式?
 */
export class AgnesProvider implements IApiProvider {
  readonly providerId = "agnes";
  readonly name = "Agnes AI";

  /** 请求日志 */
  private logs: RequestLog[] = [];

  /** 同步最大等待时间（ms?*/
  private static readonly SYNC_TIMEOUT_MS = 120_000;
  /** 异步轮询间隔（ms?*/
  private static readonly POLL_INTERVAL_MS = 3000;
  /** 异步最大轮询次?*/
  private static readonly MAX_POLL_ATTEMPTS = 40;
  /** 重试次数 */
  /** Bug3b：出图主通道 429 窗口通常 ~1h，原 3 次退避（2s/4s/8s）扛不住，加大到 5 次（2s/4s/8s/16s/32s）扛更长限流窗口；正常 200 不受影响 */
  private static readonly MAX_RETRIES = 5;
  /** 重试 base 延迟（ms?*/
  private static readonly RETRY_BASE_MS = 2000;
  /** 指数退避最大延迟（ms?*/
  private static readonly RETRY_MAX_DELAY_MS = 30_000;

  // ========== 日志 ==========

  private _log(entry: Omit<RequestLog, "timestamp">): void {
    const log: RequestLog = { timestamp: Date.now(), ...entry };
    this.logs.push(log);
    console.log(
      `[AgnesProvider][${entry.success ? "OK" : "ERR"}] `,
      `provider=${entry.providerId} modelId=${entry.modelId} modelType=${entry.modelType} `,
      `prompt="${entry.prompt.slice(0, 40)}${entry.prompt.length > 40 ? "..." : ""}" `,
      `duration=${entry.durationMs}ms${entry.taskId ? ` taskId=${entry.taskId}` : ""}${
        entry.error ? ` error=${entry.error}` : ""
      }${entry.httpStatus ? ` http=${entry.httpStatus}` : ""}`,
    );
  }

  getLogs(): ReadonlyArray<RequestLog> {
    return this.logs;
  }

  clearLogs(): void {
    this.logs = [];
  }

  // ========== 配置 ==========

  private get apiKey(): string | undefined {
    // options.apiKey takes precedence over env config
    if (this._options?.apiKey) return this._options.apiKey;
    return ConfigProvider.agnesApiKey;
  }
  private get apiEndpoint(): string {
    if (this._options?.apiEndpoint) return this._options.apiEndpoint;
    return ConfigProvider.agnesEndpoint;
  }
  private _options: ProviderOptions | null = null;
  /** 最近一次视频生成请求的 modelId，用于轮询查询端点 /agnesapi?model_name= */
  private _lastVideoModelId: string = "";

  private get endpoint(): string {
    // 节点内配置的 Base URL 优先，否则用环境变量
    return this._options?.apiEndpoint ?? ConfigProvider.agnesEndpoint;
  }

  private get useRealApi(): boolean {
    // 有任一真实凭据即走真实 API（节点内填的 key/baseUrl、或环境变量 AGNES_API_KEY）；
    // 全都没有才走"报错"分支（USE_REAL_AGNES_API 保留为强制开关注入点）
    if (this.apiKey || this._options?.apiEndpoint) return true;
    return ConfigProvider.useRealAgnesApi;
  }

  /** 延迟等待（用于指数退避） */
  private static async _sleep(ms: number): Promise<void> {
    await new Promise((r) => setTimeout(r, ms));
  }

  /** 从节点输入中提取参考图 URL（image 输入端口） */
  private _extractImageInput(inputs: Record<string, unknown>): string | undefined {
    const image = inputs.image as { url?: string } | undefined;
    const url = image?.url?.trim();
    if (!url) return undefined;
    return url;
  }

  /** 判断是否应该重试?29/5xx?*/
  private static _shouldRetry(statusCode: number): boolean {
    return statusCode === 429 || (statusCode >= 500 && statusCode <= 503);
  }

  /** 计算指数退避延?*/
  private static _backoffDelay(attempt: number, httpStatus?: number): number {
    if (httpStatus === 429) {
      // 429 使用固定短延迟（API限流?
      return Math.min(1000 * Math.pow(2, attempt), 10_000);
    }
    return Math.min(AgnesProvider.RETRY_BASE_MS * Math.pow(2, attempt), AgnesProvider.RETRY_MAX_DELAY_MS);
  }

  // ========== IApiProvider 实现 ==========

  async execute(
    inputs: Record<string, unknown>,
    options?: ProviderOptions,
  ): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const timeoutMs = options?.timeoutMs ?? AgnesProvider.SYNC_TIMEOUT_MS;

    // 参数校验
    const validationErrors = this._validateInputs(inputs);
    if (validationErrors.length > 0) {
      const error = `参数错误: ${validationErrors.join(", ")}`;
      this._log({
        providerId: this.providerId,
        modelId: "unknown",
        modelType: "unknown",
        prompt: String(inputs.prompt ?? ""),
        durationMs: Date.now() - startTime,
        success: false,
        error,
      });
      return { success: false, error, durationMs: Date.now() - startTime };
    }

    // 测试错误注入（仅模拟模式?
    const testError = (inputs.params as Record<string, unknown>)?.error;
    if (testError && !this.useRealApi) {
      const prompt = String(inputs.prompt ?? "");
      const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
      const modelType = String(modelConfig?.type ?? "image");
      const error = `测试错误: ${testError}`;
      this._log({
        providerId: this.providerId,
        modelId: "test",
        modelType,
        prompt,
        durationMs: Date.now() - startTime,
        success: false,
        error,
      });
      return { success: false, error, durationMs: Date.now() - startTime };
    }

    const prompt = String(inputs.prompt ?? "");
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    // Support both modelId and model_id field names
    const rawModelId = (modelConfig as Record<string,unknown>)?.modelId ?? (modelConfig as Record<string,unknown>)?.model_id ?? "";
    const modelId = String(rawModelId);
    const modelType = String(modelConfig?.type ?? "image");
    const isAsync = String(modelConfig?.mode ?? "sync") === "async";

    const referenceImage = this._extractImageInput(inputs);

    try {
      if (this.useRealApi) {
        return await this._executeReal(prompt, modelType, modelId, modelConfig, referenceImage, startTime, timeoutMs, inputs);
      } else {
        // 无真实 API 配置（USE_REAL_AGNES_API=false 或无 AGNES_API_KEY）时不再返回模拟假数据，
        // 直接报错，避免"假成功"误导用户以为真实调用了所选模型。
        const errMsg =
          `agnes provider 未配置真实 API：请设置 AGNES_API_KEY 并将 USE_REAL_AGNES_API=true` +
          `（或在 UI 节点内填写 API Key / Base URL 后重新运行），当前不会生成任何假数据`;
        this._log({
          providerId: this.providerId, modelId, modelType, prompt,
          durationMs: Date.now() - startTime, success: false, error: errMsg,
        });
        return { success: false, error: errMsg, durationMs: Date.now() - startTime };
      }
    } catch (err) {
      const error = err instanceof Error ? err?.message ?? "API error" : String(err);
      this._log({
        providerId: this.providerId,
        modelId,
        modelType,
        prompt,
        durationMs: Date.now() - startTime,
        success: false,
        error,
      });
      return { success: false, error, durationMs: Date.now() - startTime };
    }
  }

  async queryStatus(taskId: string): Promise<TaskStatus> {
    if (this.useRealApi) {
      return this._queryStatusReal(taskId);
    }
    return {
      taskId,
      status: "failed",
      error: "agnes provider 未配置真实 API，无法轮询任务状态（请设置 AGNES_API_KEY 并开启 USE_REAL_AGNES_API）",
    };
  }

  // ========== 参数校验 ==========

  private _validateInputs(inputs: Record<string, unknown>): string[] {
    const errors: string[] = [];
    const prompt = inputs.prompt;
    if (prompt === undefined || prompt === null || String(prompt).trim() === "") {
      errors.push("prompt 不能为空");
    }
    return errors;
  }

  // ========== 真实 API ==========

  private async _executeReal(
    prompt: string,
    modelType: string,
    modelId: string,
    modelConfig: Record<string, unknown> | undefined,
    imageInput: string | undefined,
    startTime: number,
    timeoutMs: number,
    inputs?: Record<string, unknown>,
  ): Promise<ApiExecutionResult> {
    const apiKey = this.apiKey;
    if (!apiKey) {
      throw new Error("AGNES_API_KEY not configured");
    }
    const endpoint = this.endpoint;

    if (modelType === "image") {
      return await this._executeImageReal(prompt, modelId, modelConfig, imageInput, startTime, endpoint, apiKey, timeoutMs);
    } else {
      // duration/size/mode 等执行参数在 inputs.params（节点侧传入），合并进 modelConfig 供 _buildVideoBody 使用
      const nodeParams = (inputs?.params as Record<string, unknown>) ?? {};
      const videoConfig: Record<string, unknown> = { ...modelConfig, ...nodeParams };
      return await this._executeVideoReal(prompt, modelId, videoConfig, imageInput, startTime, endpoint, apiKey, timeoutMs);
    }
  }

  /**
   * 图片生成：POST /v1/images/generations
   * 返回 { data: [{url, b64_json}], task_id }
   */
  private async _executeImageReal(
    prompt: string,
    modelId: string,
    modelConfig: Record<string, unknown> | undefined,
    imageInput: string | undefined,
    startTime: number,
    endpoint: string,
    apiKey: string,
    timeoutMs: number,
  ): Promise<ApiExecutionResult> {
    const body = await this._buildImageBody(prompt, modelId, modelConfig, imageInput);
    let lastError: string | undefined;
    let httpStatus: number | undefined;

    for (let attempt = 0; attempt <= AgnesProvider.MAX_RETRIES; attempt++) {
      if (attempt > 0) {
        const waitMs = AgnesProvider._backoffDelay(attempt, httpStatus);
        console.warn(`[AgnesProvider] 429/5xx retry ${attempt}/${AgnesProvider.MAX_RETRIES}, waiting ${waitMs}ms...`);
        await AgnesProvider._sleep(waitMs);
      }

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        const response = await fetch(_ep(endpoint) + "/images/generations", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        clearTimeout(timer);

        const httpStatus = response.status;

        if (!response.ok) {
          let errorMessage = `HTTP ${httpStatus}`;
          try {
            const errJson = await response.json() as Record<string, unknown>;
            errorMessage = String((errJson.error as any)?.message ?? errJson.message ?? errorMessage);
          } catch {
            // ignore
          }
          lastError = `Agnes API error (${httpStatus}): ${errorMessage}`;
          this._log({ providerId: this.providerId, modelId, modelType: "image", prompt, durationMs: Date.now()-startTime, success: false, error: lastError, httpStatus });
          continue;
        }

        const data = await response.json() as Record<string, unknown>;
        const dataArr = data.data as Array<{ url?: string; b64_json?: string; revised_prompt?: string; model?: string }> | undefined;
        const firstItem = dataArr?.[0];
        // 与 GPTImageProvider 保持一致：provider 只返回 b64_json 时不能当 URL，转 data URI
        let resultUrl = String(firstItem?.url ?? "");
        if (!resultUrl && firstItem?.b64_json) {
          resultUrl = "data:image/png;base64," + String(firstItem.b64_json);
        }

        if (!resultUrl) {
          lastError = `API returned no image URL: ${JSON.stringify(data).slice(0, 200)}`;
          this._log({ providerId: this.providerId, modelId, modelType: "image", prompt, durationMs: Date.now()-startTime, success: false, error: lastError });
          continue;
        }

        const durationMs = Date.now() - startTime;
        const outputValue = {
          url: resultUrl,
          type: "image",
          prompt,
          width: Number(modelConfig?.width ?? 1024),
          height: Number(modelConfig?.height ?? 1024),
          // P5: 本地缓存标记占位 —— api-server 出图后把远程图缓存到 /generated，
          // 重写 url/thumbUrl/originalUrl（前端结果墙走本地回环，不再跨网拉 CDN）
          thumbUrl: undefined as string | undefined,
          originalUrl: undefined as string | undefined,
        };
        // 回显：provider 响应里带回的实际模型（若响应带 model 字段则以它为准）
        const echoModel = String(dataArr?.[0]?.model ?? data.model ?? "");

        this._log({ providerId: this.providerId, modelId, modelType: "image", prompt, durationMs, success: true, httpStatus });
        return {
          success: true,
          result: {
            output: {
              type: DataType.IMAGE,
              value: outputValue,
              metadata: {
                modelId, prompt, durationMs, httpStatus,
                // 模型回显信息，UI 侧用于向用户展示"实际调用的模型"
                modelRequested: modelId,
                modelEchoed: echoModel || modelId,
                echoSource: echoModel ? "response" : "requested",
                mock: false,
                // P5: 本地化标记（api-server 把远程图缓存到 /generated 后由 BatchImageNode 透传到结果）
                localizable: /^https?:\/\//i.test(resultUrl),
              },
            },
          },
          rawResponse: data,
          durationMs,
        };
      } catch (err) {
        const error = err instanceof Error ? err?.message ?? "API error" : String(err);
        if (error.includes("abort") || error.includes("AbortError")) {
          lastError = `Agnes API timeout after ${timeoutMs}ms`;
        } else {
          lastError = `Network error: ${error}`;
        }
        this._log({ providerId: this.providerId, modelId, modelType: "image", prompt, durationMs: Date.now()-startTime, success: false, error: lastError });
      }
    }

    return { success: false, error: lastError ?? "Unknown error", durationMs: Date.now() - startTime };
  }

  /**
   * 视频生成：POST /v1/video/generations
   * 返回 { task_id, status: "queued", video_id }
   */
  private async _executeVideoReal(
    prompt: string,
    modelId: string,
    modelConfig: Record<string, unknown> | undefined,
    imageInput: string | undefined,
    startTime: number,
    endpoint: string,
    apiKey: string,
    timeoutMs: number,
  ): Promise<ApiExecutionResult> {
    this._lastVideoModelId = modelId;
    const body = this._buildVideoBody(prompt, modelId, modelConfig, imageInput);
    let lastError: string | undefined;
    let httpStatus: number | undefined;

    for (let attempt = 0; attempt <= AgnesProvider.MAX_RETRIES; attempt++) {
      if (attempt > 0) {
        const waitMs = AgnesProvider._backoffDelay(attempt, httpStatus);
        console.warn(`[AgnesProvider] 429/5xx retry ${attempt}/${AgnesProvider.MAX_RETRIES}, waiting ${waitMs}ms...`);
        await AgnesProvider._sleep(waitMs);
      }

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        const response = await fetch(`${endpoint}/videos`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        clearTimeout(timer);

        const httpStatus = response.status;

        if (!response.ok) {
          let errorMessage = `HTTP ${httpStatus}`;
          try {
            const errText = await response.text();
            try {
              const errJson = JSON.parse(errText) as Record<string, unknown>;
              // 兼容 { error: { message } }（OpenAI 风格）与 { code, message }（Agnes 风格）
              errorMessage = String((errJson.error as any)?.message ?? errJson.message ?? errText.slice(0, 200));
            } catch {
              errorMessage = errText.slice(0, 200) || `HTTP ${httpStatus}`;
            }
          } catch {
            // ignore
          }
          // 429/503 是限流/队列满：指数退避重试（_backoffDelay 已按 httpStatus 计算）；
          // 400/401 是参数或凭据问题，重试无意义，直接失败
          if (httpStatus === 400 || httpStatus === 401 || httpStatus === 403 || httpStatus === 404) {
            lastError = `Agnes API error (${httpStatus}): ${errorMessage}`;
            this._log({ providerId: this.providerId, modelId, modelType: "video", prompt, durationMs: Date.now()-startTime, success: false, error: lastError, httpStatus });
            break;
          }
          lastError = `Agnes API error (${httpStatus}): ${errorMessage}`;
          this._log({ providerId: this.providerId, modelId, modelType: "video", prompt, durationMs: Date.now()-startTime, success: false, error: lastError, httpStatus });
          continue;
        }

        const data = await response.json() as Record<string, unknown>;
        const taskId = String(data.task_id ?? data.id ?? `agnes-real-${Date.now()}`);
        const status = String(data.status ?? "queued");
        const durationMs = Date.now() - startTime;
        const echoModel = String(data.model ?? "");
        const videoEchoMeta = {
          modelRequested: modelId,
          modelEchoed: echoModel || modelId,
          echoSource: (echoModel ? "response" : "requested") as "response" | "requested",
          mock: false,
        };

        // 如果服务端已同步完成
        if (status === "completed" && data.url) {
          const outputValue = { url: String(data.url), type: "video", prompt };
          this._log({ providerId: this.providerId, modelId, modelType: "video", prompt, durationMs, success: true, httpStatus, taskId });
          return {
            success: true,
            result: {
              output: { type: DataType.VIDEO, value: outputValue, metadata: { modelId, prompt, durationMs, ...videoEchoMeta } },
            },
            rawResponse: data,
            durationMs,
          };
        }

        // 异步任务：返回 taskId，由调用方轮询
        this._log({ providerId: this.providerId, modelId, modelType: "video", prompt, durationMs, success: true, httpStatus, taskId });
        return {
          success: true,
          taskId,
          rawResponse: data,
          durationMs,
        };
      } catch (err) {
        const error = err instanceof Error ? err?.message ?? "API error" : String(err);
        if (error.includes("abort") || error.includes("AbortError")) {
          lastError = `Agnes API timeout after ${timeoutMs}ms`;
        } else {
          lastError = `Network error: ${error}`;
        }
        this._log({ providerId: this.providerId, modelId, modelType: "video", prompt, durationMs: Date.now()-startTime, success: false, error: lastError });
      }
    }

    return { success: false, error: lastError ?? "Unknown error", durationMs: Date.now() - startTime };
  }

  /**
   * 查询视频任务状态：GET /v1/video/{taskId}
   * 返回完整 video 对象：{ status, progress, url?, error? }
   */
  private async _queryStatusReal(taskId: string): Promise<TaskStatus> {
    const apiKey = this.apiKey;
    if (!apiKey) return { taskId, status: "failed", error: "AGNES_API_KEY not configured" };
    const endpoint = this.endpoint;

    for (let i = 0; i < AgnesProvider.MAX_POLL_ATTEMPTS; i++) {
      await new Promise((r) => setTimeout(r, AgnesProvider.POLL_INTERVAL_MS));

      try {
        const modelName = (this._lastVideoModelId ?? "").trim();
        const qs = new URLSearchParams();
        qs.set("video_id", taskId);
        if (modelName) qs.set("model_name", modelName);
        // /agnesapi 挂在 Base URL 根下（endpoint 形如 https://host/v1），需去掉 /v1
        const rootUrl = endpoint.replace(/\/v\d+.*$/i, "");
        const pollUrl = `${rootUrl}/agnesapi?${qs.toString()}`;
        const response = await fetch(pollUrl, {
          headers: { "Authorization": `Bearer ${apiKey}` },
        });

        if (!response.ok) {
          const errText = await response.text();
          return { taskId, status: "failed", error: `HTTP ${response.status}: ${errText.slice(0, 100)}` };
        }

        const data = await response.json() as Record<string, unknown>;
        const status = String(data.status ?? "unknown");

        if (status === "completed") {
          return {
            taskId,
            status: "completed",
            progress: 100,
            result: { type: DataType.VIDEO, value: { url: String(data.url ?? ""), type: "video", prompt: "" }, metadata: data },
          };
        }
        if (status === "failed" || status === "error") {
          return { taskId, status: "failed", error: String(data.error ?? "unknown failure") };
        }
        // queued / processing ?继续轮询
      } catch (err) {
        const error = err instanceof Error ? err?.message ?? "API error" : String(err);
        if (i === AgnesProvider.MAX_POLL_ATTEMPTS - 1) {
          return { taskId, status: "failed", error: `Poll error: ${error}` };
        }
        // 网络错误继续重试
      }
    }
    return { taskId, status: "failed", error: "Polling timeout" };
  }

  // ========== 请求体构?==========

  /**
   * 参考图归一化：本地文件路径 → base64 data URI（Agnes API 只收 data URI / URL，不收本地路径）
   * http(s) URL、data URI 原样透传；本地路径且文件存在时读文件转 base64。
   */
  private _toImageRef(imageInput: string): string {
    // 本地文件路径 → base64 data URI
    if (!imageInput.startsWith('data:') && !imageInput.startsWith('http://') && !imageInput.startsWith('https://')) {
      let p = imageInput;
      if (p.startsWith('file://')) p = new URL(p).pathname;
      if (existsSync(p)) {
        try {
          const buf = readFileSync(p);
          const ext = path.extname(p).replace('.', '').toLowerCase();
          const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
          return 'data:' + mime + ';base64,' + buf.toString('base64');
        } catch (e: any) {
          console.warn('[AgnesProvider] 本地参考图读取失败，原样透传:', p, e?.message);
        }
      }
      return imageInput;
    }
    // 远程 URL：下载成 base64 data URI（Agnes API 不接受远程 URL，只收 data URI）
    if (imageInput.startsWith('http://') || imageInput.startsWith('https://')) {
      return imageInput; // 返回标记，让调用方走 async 下载
    }
    return imageInput;
  }

  private async _toImageRefAsync(imageInput: string): Promise<string> {
    if (imageInput.startsWith('data:')) return imageInput;
    // 本地文件
    if (!imageInput.startsWith('http://') && !imageInput.startsWith('https://')) {
      let p = imageInput;
      if (p.startsWith('file://')) p = new URL(p).pathname;
      if (existsSync(p)) {
        try {
          const buf = readFileSync(p);
          const ext = path.extname(p).replace('.', '').toLowerCase();
          const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
          return 'data:' + mime + ';base64,' + buf.toString('base64');
        } catch (e: any) {
          console.warn('[AgnesProvider] 本地参考图读取失败:', p, e?.message);
        }
      }
      return imageInput;
    }
    // 远程 URL → 下载
    try {
      const res = await fetch(imageInput);
      if (!res.ok) {
        console.warn('[AgnesProvider] 远程参考图下载失败', res.status, imageInput.slice(0, 100));
        return imageInput;
      }
      const buf = await res.arrayBuffer();
      const contentType = res.headers.get('content-type') || 'image/png';
      const mime = contentType.split(';')[0].trim();
      console.log('[AgnesProvider] 远程参考图下载为 base64（' + buf.byteLength + ' bytes, ' + mime + '）');
      return 'data:' + mime + ';base64,' + Buffer.from(buf).toString('base64');
    } catch (e: any) {
      console.warn('[AgnesProvider] 远程参考图下载异常:', e?.message);
      return imageInput;
    }
  }
  private async _buildImageBody(
    prompt: string,
    modelId: string,
    modelConfig: Record<string, unknown> | undefined,
    imageInput?: string,
  ): Promise<Record<string, unknown>> {
    const body: Record<string, unknown> = { prompt, model: modelId };
    const size = String(modelConfig?.size ?? "1024x1024");
    body.size = size;
    body.n = Number(modelConfig?.n ?? 1);
    if (imageInput) {
      const ref = await this._toImageRefAsync(imageInput);
      body.extra_body = { image: [ref] };
    }
    return body;
  }

  private async _buildVideoBody(
    prompt: string,
    modelId: string,
    modelConfig: Record<string, unknown> | undefined,
    imageInput?: string,
  ): Promise<Record<string, unknown>> {
    const cfg = modelConfig as Record<string, unknown> | undefined;
    const isFlash = String(modelId).toLowerCase().includes("flash");

    const body: Record<string, unknown> = { prompt, model: modelId };

    // mode 必填（text / keyframe / reference）
    let mode = String(cfg?.mode ?? "");
    if (!mode || mode === "sync" || mode === "async_poll" || mode === "ti2vid") {
      // 旧配置/引擎参数里传入的 mode 不是 API 模式，按输入重新推导
      if (imageInput) {
        mode = "keyframe";
        body.first_frame = await this._toImageRefAsync(imageInput);
      } else {
        mode = "text";
      }
    }
    body.mode = mode;

    // Flash 模型：size 固定 "720P"，duration 映射到 seconds（字符串），n 固定 1
    if (isFlash) {
      const dur = Number(cfg?.duration ?? 5);
      body.seconds = String(Math.max(4, Math.min(12, dur)));
      body.size = "720P";
      body.aspect_ratio = String(cfg?.aspectRatio ?? cfg?.aspect_ratio ?? "16:9");
      body.n = 1;
    } else {
      body.n = Number(cfg?.n ?? 1);
      const size = String(cfg?.size ?? "1088x832");
      body.size = size;
      // 非 Flash 模型的图生视频：通过 extra_body 传递参考图
      if (imageInput && mode === "keyframe" && !body.first_frame) {
        body.first_frame = imageInput;
      }
      if (imageInput && mode === "reference") {
        body.images = [imageInput];
      }
    }

    return body;
  }
}







