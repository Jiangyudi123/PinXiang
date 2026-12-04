/**
 * ConfigProvider — 集中管理所有外部服务配置
 *
 * 从 process.env 读取配置，不硬编码任何密钥。
 * 未设置的环境变量使用默认值或 undefined。
 *
 * 使用方式：
 *   export const AGNES_API_KEY = ConfigProvider.getRequired("AGNES_API_KEY");
 */
export class ConfigProvider {
  private static cache: Map<string, string | undefined> = new Map();

  /**
   * 获取环境变量（带缓存）
   */
  static get(key: string): string | undefined {
    if (!ConfigProvider.cache.has(key)) {
      ConfigProvider.cache.set(key, process.env[key]);
    }
    return ConfigProvider.cache.get(key);
  }

  /**
   * 获取环境变量，不存在时抛出错误
   */
  static getRequired(key: string): string {
    const value = ConfigProvider.get(key);
    if (!value) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
    return value;
  }

  /**
   * 获取环境变量，不存在时使用默认值
   */
  static getWithDefault(key: string, defaultValue: string): string {
    return ConfigProvider.get(key) ?? defaultValue;
  }

  /**
   * 获取布尔值
   */
  static getBoolean(key: string, defaultValue = false): boolean {
    const val = ConfigProvider.get(key);
    if (val === undefined) return defaultValue;
    return val.toLowerCase() !== "false" && val !== "0" && val !== "";
  }

  /**
   * 获取数字
   */
  static getNumber(key: string, defaultValue: number): number {
    const val = ConfigProvider.get(key);
    if (val === undefined) return defaultValue;
    const num = Number(val);
    return isNaN(num) ? defaultValue : num;
  }

  /**
   * 检查环境变量是否已设置
   */
  static has(key: string): boolean {
    return ConfigProvider.get(key) !== undefined;
  }

  /**
   * 清除缓存（测试用）
   */
  static clearCache(): void {
    ConfigProvider.cache.clear();
  }

  // ========== Agnes 相关配置 ==========

  /** Agnes API Key */
  static get agnesApiKey(): string | undefined {
    return ConfigProvider.get("AGNES_API_KEY");
  }

  /** Agnes API Endpoint */
  static get agnesEndpoint(): string {
    return ConfigProvider.getWithDefault("AGNES_ENDPOINT", "https://api.agnes-ai.com/api/v1");
  }

  /** 是否使用真实 Agnes API（而非模拟模式） */
  static get useRealAgnesApi(): boolean {
    return ConfigProvider.getBoolean("USE_REAL_AGNES_API", false);
  }

  // ========== FLUX / Stability AI 配置 ==========

  /** FLUX API Key */
  static get fluxApiKey(): string | undefined {
    return ConfigProvider.get("FLUX_API_KEY");
  }

  /** FLUX API Base URL */
  static get fluxBaseUrl(): string {
    return ConfigProvider.getWithDefault("FLUX_BASE_URL", "https://api.stability.ai/v1");
  }

  // ========== Qwen 配置 ==========

  /** Qwen DashScope API Key */
  static get qwenApiKey(): string | undefined {
    return ConfigProvider.get("QWEN_API_KEY");
  }

  /** Qwen DashScope API Endpoint */
  static get qwenEndpoint(): string {
    return ConfigProvider.getWithDefault("QWEN_ENDPOINT", "https://dashscope.aliyuncs.com/compatible-mode/v1");
  }

  // ========== Seedream/Seedance (火山方舟) 配置 ==========

  /** Seedream API Key (与 Seedance 共用) */
  static get seedreamApiKey(): string | undefined {
    return ConfigProvider.get("SEEDREAM_API_KEY");
  }

  /** Seedream API Endpoint */
  static get seedreamEndpoint(): string {
    return ConfigProvider.getWithDefault("SEEDREAM_ENDPOINT", "https://ark.cn-beijing.volces.com/api/v3");
  }

  // ========== Wan (阿里通义万相) 配置 ==========

  /** Wan API Key */
  static get wanApiKey(): string | undefined {
    return ConfigProvider.get("WAN_API_KEY");
  }

  /** Wan API Endpoint */
  static get wanEndpoint(): string {
    return ConfigProvider.getWithDefault("WAN_ENDPOINT", "https://dashscope.aliyuncs.com/compatible-mode/api/v1");
  }

  // ========== Apigoto (apigoto.com 中转网关) 配置 ==========

  /** Apigoto API Key（sk-routercode-...） */
  static get apigotoApiKey(): string | undefined {
    return ConfigProvider.get("APIGOTO_API_KEY");
  }

  /** Apigoto Base URL（默认 https://www.apigoto.com/v1） */
  static get apigotoEndpoint(): string {
    return ConfigProvider.getWithDefault("APIGOTO_ENDPOINT", "https://www.apigoto.com/v1");
  }

  // ========== OpenAI (GPT Image) 配置 ==========

  /** OpenAI API Key */
  static get openaiApiKey(): string | undefined {
    return ConfigProvider.get("OPENAI_API_KEY");
  }

  /** OpenAI API Endpoint */
  static get openaiEndpoint(): string {
    return ConfigProvider.getWithDefault("OPENAI_ENDPOINT", "https://api.openai.com/v1");
  }
}
