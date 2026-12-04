import { DataType } from '../types/data-types.ts';

/** 模型类型 */
export enum ModelType {
  TEXT    = "text",
  IMAGE   = "image",
  VIDEO   = "video",
  AUDIO   = "audio",
}

/** 模型参数定义（用于 UI 表单动态生成） */
export interface ParamSchema {
  key: string;
  label: string;
  type: "number" | "string" | "boolean" | "select" | "range";
  default: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: Array<{ label: string; value: string | number }>;
  required?: boolean;
  description?: string;
}

/** 模型定义 */
export interface ModelDefinition {
  modelId: string;
  name: string;
  provider: string;     // 对应 ProviderRegistry 中的 providerId
  type: ModelType;
  apiEndpoint: string;
  /** 默认参数 */
  defaultParams: Record<string, unknown>;
  /** 参数 schema（用于 UI 表单） */
  paramSchema: ParamSchema[];
  /** 支持的输入数据类型 */
  inputTypes: DataType[];
  /** 支持的输出数据类型 */
  outputTypes: DataType[];
  description?: string;
  isActive: boolean;
  /** 是否为当前最新版本（用于界面显示标记） */
  isLatest?: boolean;
  /** 简体中文备注名（显示在模型下拉列表中，方便辨认） */
  zhName?: string;
}

/** 模型运行时配置（包含 API Key 等敏感信息） */
export interface ModelConfig extends ModelDefinition {
  apiKey?: string;
  customEndpoint?: string;
}
