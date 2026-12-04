import type { IApiProvider } from './types.ts';

/**
 * Provider 注册表
 * 管理所有 API Provider 实例
 */
export class ProviderRegistry {
  private static instance: ProviderRegistry | null = null;

  private providers: Map<string, IApiProvider> = new Map();

  private constructor() {}

  static getInstance(): ProviderRegistry {
    if (!ProviderRegistry.instance) {
      ProviderRegistry.instance = new ProviderRegistry();
    }
    return ProviderRegistry.instance;
  }

  register(provider: IApiProvider): void {
    // 幂等：已注册则跳过（服务启动时多个注册点都会调，避免 throw 崩进程）
    if (this.providers.has(provider.providerId)) return;
    this.providers.set(provider.providerId, provider);
  }

  get(providerId: string): IApiProvider | undefined {
    return this.providers.get(providerId);
  }

  has(providerId: string): boolean {
    return this.providers.has(providerId);
  }

  list(): IApiProvider[] {
    return Array.from(this.providers.values());
  }

  unregister(providerId: string): void {
    this.providers.delete(providerId);
  }
}
