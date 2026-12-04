import { ModelRegistry } from "pinxiang-core";

/**
 * 获取模型动态参数 schema
 * 根据 modelId 查找该模型支持的参数配置（不同模型参数各不相同）
 * 模型定义在 App.tsx 初始化时注册到 ModelRegistry
 */
export function getModelParamSchema(
  modelId: string
): Array<{
  key: string;
  label: string;
  type: "number" | "string" | "boolean" | "select" | "range";
  default: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: Array<{ label: string; value: string | number }>;
}> {
  if (!modelId) return [];
  try {
    const registry = ModelRegistry.getInstance();
    const def = registry.getDefinition(modelId);
    return def?.paramSchema ?? [];
  } catch {
    return [];
  }
}

/**
 * 获取模型默认参数
 */
export function getModelDefaultParams(modelId: string): Record<string, unknown> {
  if (!modelId) return {};
  try {
    const registry = ModelRegistry.getInstance();
    const def = registry.getDefinition(modelId);
    return def?.defaultParams ?? {};
  } catch {
    return {};
  }
}
