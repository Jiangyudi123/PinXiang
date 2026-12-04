import type { ModelDefinition, ModelConfig } from './types.ts';
import { ModelType } from './types.ts';

/**
 * 模型注册中心
 * 管理所有可用 AI 模型的元数据和配置
 */
export class ModelRegistry {
  private static instance: ModelRegistry | null = null;

  private definitions: Map<string, ModelDefinition> = new Map();
  private configs: Map<string, ModelConfig> = new Map();

  private constructor() {}

  static getInstance(): ModelRegistry {
    if (!ModelRegistry.instance) {
      ModelRegistry.instance = new ModelRegistry();
    }
    return ModelRegistry.instance;
  }

  /**
   * 注册模型定义
   */
  register(model: ModelDefinition): void {
    // 幂等：已注册则跳过（服务启动时多个注册点都会调，避免 throw 崩进程）
    if (this.definitions.has(model.modelId)) return;
    this.definitions.set(model.modelId, model);
  }

  /**
   * 注册模型配置（含 API Key 等）
   */
  configure(modelId: string, config: Partial<ModelConfig>): void {
    const def = this.definitions.get(modelId);
    if (!def) {
      throw new Error(`Model "${modelId}" not found. Register it first.`);
    }
    const existing = this.configs.get(modelId) ?? { ...def };
    this.configs.set(modelId, { ...existing, ...config });
  }

  /**
   * 获取模型定义（不含敏感信息）
   */
  getDefinition(modelId: string): ModelDefinition | undefined {
    return this.definitions.get(modelId);
  }

  /**
   * 获取模型配置（含 API Key）
   */
  getConfig(modelId: string): ModelConfig | undefined {
    return this.configs.get(modelId);
  }

  /**
   * 按类型筛选模型
   */
  getByType(type: ModelType): ModelDefinition[] {
    return Array.from(this.definitions.values()).filter(
      (m) => m.type === type && m.isActive,
    );
  }

  /**
   * 按 provider 筛选
   */
  getByProvider(providerId: string): ModelDefinition[] {
    return Array.from(this.definitions.values()).filter(
      (m) => m.provider === providerId && m.isActive,
    );
  }

  /**
   * 列出所有模型
   */
  list(): ModelDefinition[] {
    return Array.from(this.definitions.values()).filter((m) => m.isActive);
  }

  /**
   * 列出所有模型（含未激活的）
   */
  listAll(): ModelDefinition[] {
    return Array.from(this.definitions.values());
  }

  /**
   * 删除模型
   */
  remove(modelId: string): void {
    this.definitions.delete(modelId);
    this.configs.delete(modelId);
  }

  /**
   * 批量注册内置模型
   */
  registerBuiltin(models: ModelDefinition[]): void {
    for (const model of models) {
      this.register(model);
    }
  }
}
