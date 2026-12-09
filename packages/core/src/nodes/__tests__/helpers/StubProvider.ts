/**
 * 测试专用桩 provider
 *
 * 产品的 LocalMockProvider 已删除（假模型不对外）。这个类仅供单元测试使用：
 * 不出网、返回固定 URL，便于验证节点在"provider 可用"时的行为。
 * 不参与任何打包（只存在于 __tests__ 下）。
 */
import type { IApiProvider, ApiExecutionResult, ProviderOptions, TaskStatus, NodeOutput } from '../../../providers/types.ts';
import { DataType } from '../../../types/data-types.ts';
import * as path from 'path';

/**
 * LocalMockProvider —— 本地"假模型"，用于不花钱验证工作流全链路
 *
 * 行为：
 *   - 图像生成：返回项目根目录 test_assets/sample.jpg 的本地 URL（http://127.0.0.1:<MOCK_PORT>/）
 *   - 视频生成：返回一个本地 mp4 占位（test_assets/sample_video.mp4，若无则返回 .jpg 并标 type=video）
 *   - 请求体构造 / 路由 / 轮询 / 错误处理全部走真实代码路径（本 provider 只是 IApiProvider 的一个实现）
 *   - metadata.mock=true、echoSource='mock'、modelEchoed=<请求的 modelId>，UI 渲染灰色"本地mock"标签
 *
 * 启用方式：
 *   1. 节点 params 里 providerId 设为 "stub"（UI 下拉或 API 直接指定）
 *   2. 或在 .env 设 LOCAL_MOCK_PROVIDER=1 后由 server.ts 注册
 *
 * 本 provider 不读任何 API key，不花一分钱。
 */
export class StubProvider implements IApiProvider {
  readonly providerId = "stub";
  readonly name = "Stub（仅测试用，产品已移除假模型）";

  /** 本地静态服务端口（api-server 同时托管 test_assets/） */
  private static readonly MOCK_PORT = 4000;

  private _options: ProviderOptions | null = null;

  constructor(private readonly projectRoot: string = process.cwd()) {}

  /** 解析本地资源为可访问的 http URL（api-server 根目录托管 test_assets/） */
  private resolveAssetUrl(relPath: string): string {
    const abs = path.resolve(this.projectRoot, relPath);
    const name = path.basename(relPath);
    return `http://127.0.0.1:${StubProvider.MOCK_PORT}/test-assets/${name}`;
  }

  async execute(
    inputs: Record<string, unknown>,
    options?: ProviderOptions,
  ): Promise<ApiExecutionResult> {
    this._options = options ?? null;
    const startTime = Date.now();
    const modelConfig = inputs.modelConfig as Record<string, unknown> | undefined;
    const modelId = String((modelConfig as Record<string, unknown>)?.modelId ?? "stub");
    const modelType = String(modelConfig?.type ?? "image");
    const prompt = String(inputs.prompt ?? "");

    const echoMeta = {
      modelRequested: modelId,
      modelEchoed: modelId,
      echoSource: "mock" as const,
      mock: true,
      localMockAsset: modelType === "video" ? "sample_video.mp4" : "sample.jpg",
    };

    if (modelType === "video") {
      // 视频：返回本地 mp4 占位（若文件不存在，UI 播放会 404，但执行链路仍走通）
      const url = this.resolveAssetUrl("test_assets/sample_video.mp4");
      const durationMs = Date.now() - startTime;
      return {
        success: true,
        result: {
          output: {
            type: DataType.VIDEO,
            value: { url, prompt, modelId, mock: true },
            metadata: { modelId, prompt, durationMs, ...echoMeta },
          },
        },
        rawResponse: { mock: true, url },
        durationMs,
      };
    }

    // 图像
    const url = this.resolveAssetUrl("test_assets/sample.jpg");
    const durationMs = Date.now() - startTime;
    return {
      success: true,
      result: {
        output: {
          type: DataType.IMAGE,
          value: { url, prompt, modelId, mock: true },
          metadata: { modelId, prompt, durationMs, ...echoMeta },
        },
      },
      rawResponse: { mock: true, url },
      durationMs,
    };
  }

  /** mock 模式无异步任务；轮询直接返回 completed + 本地 URL */
  async queryStatus(taskId: string): Promise<TaskStatus> {
    const url = this.resolveAssetUrl("test_assets/sample.jpg");
    return {
      taskId,
      status: "completed",
      progress: 100,
      result: {
        type: DataType.IMAGE,
        value: { url, prompt: "", modelId: "stub", mock: true },
        metadata: { mock: true, localMock: true },
      },
    };
  }
}
