import { useState, useEffect, useCallback } from 'react';
import { ModelRegistry, type ModelDefinition, type ParamSchema } from 'pinxiang-core';

/**
 * 动态参数 Hook
 * 根据选中的模型 ID，自动加载该模型支持的参数配置
 */
export function useModelParams(modelId: string) {
  const [params, setParams] = useState<Record<string, unknown>>({});
  const [paramSchema, setParamSchema] = useState<ParamSchema[]>([]);
  const [modelDef, setModelDef] = useState<ModelDefinition | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!modelId) return;

    setLoading(true);
    setError(null);

    try {
      const registry = ModelRegistry.getInstance();
      const definition = registry.getDefinition(modelId);

      if (definition) {
        setModelDef(definition);
        setParamSchema(definition.paramSchema || []);
        // 使用模型默认参数
        setParams({ ...definition.defaultParams });
      } else {
        setError(`模型 "${modelId}" 未找到`);
        setParamSchema([]);
        setParams({});
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : '加载参数失败';
      setError(errMsg);
      setParamSchema([]);
      setParams({});
    } finally {
      setLoading(false);
    }
  }, [modelId]);

  /**
   * 更新单个参数
   */
  const updateParam = useCallback((key: string, value: unknown) => {
    setParams(prev => ({ ...prev, [key]: value }));
  }, []);

  /**
   * 批量更新参数
   */
  const updateParams = useCallback((newParams: Record<string, unknown>) => {
    setParams(newParams);
  }, []);

  /**
   * 重置为默认参数
   */
  const resetToDefault = useCallback(() => {
    if (modelDef) {
      setParams({ ...modelDef.defaultParams });
    }
  }, [modelDef]);

  /**
   * 获取参数的显示名称
   */
  const getParamLabel = useCallback((key: string): string => {
    const schema = paramSchema.find(s => s.key === key);
    return schema?.label || key;
  }, [paramSchema]);

  /**
   * 获取参数的描述
   */
  const getParamDescription = useCallback((key: string): string | undefined => {
    const schema = paramSchema.find(s => s.key === key);
    return schema?.description;
  }, [paramSchema]);

  return {
    params,
    paramSchema,
    modelDef,
    loading,
    error,
    updateParam,
    updateParams,
    resetToDefault,
    getParamLabel,
    getParamDescription,
  };
}
