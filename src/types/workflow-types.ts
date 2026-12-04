import { DataType } from './data-types.ts';

/** 端口定义 */
export interface NodePort {
  /** 端口唯一 ID（在同一节点内唯一） */
  id: string;
  /** 显示名称 */
  name: string;
  /** 数据类型 */
  type: DataType;
  /** 是否可选（不连接时不影响执行） */
  optional?: boolean;
  /** 端口描述 */
  description?: string;
}

/** 节点参数定义（用于 UI 表单生成） */
export interface NodeParamDefinition {
  key: string;
  label: string;
  type: "string" | "number" | "boolean" | "select" | "textarea";
  default?: string | number | boolean;
  options?: Array<{ label: string; value: string | number }>;
  placeholder?: string;
  required?: boolean;
  description?: string;
}

/** 节点类型注册定义（蓝图） */
export interface NodeDefinition {
  /** 节点类型标识，全局唯一，如 "input.material" */
  nodeId: string;
  /** 显示名称 */
  label: string;
  /** 分类，如 "Input" / "Processing" / "Output" / "Model" */
  category: string;
  /** 输入端口列表 */
  inputs: NodePort[];
  /** 输出端口列表 */
  outputs: NodePort[];
  /** 参数配置定义 */
  params: NodeParamDefinition[];
  /** 图标（Emoji 或类名） */
  icon?: string;
  /** 描述 */
  description?: string;
  /** 节点版本（用于向后兼容检查） */
  version?: number;
  /** 最小工作流 schema 版本（兼容性下限） */
  minVersion?: number;
  /** 最大工作流 schema 版本（兼容性上限） */
  maxVersion?: number;
  /** 扩展元数据（供 Provider/Plugin 使用） */
  metadata?: Record<string, unknown>;
  /** 节点超时(ms) */
  timeoutMs?: number;
  /** 最大重试次数 */
  maxRetries?: number;
}

/** 画布上的节点实例 */
export interface NodeInstance {
  /** 节点实例唯一 ID（UUID） */
  nodeId: string;
  /** 引用的节点类型 */
  nodeType: string;
  /** 画布坐标 X */
  x: number;
  /** 画布坐标 Y */
  y: number;
  /** 当前参数值 */
  params: Record<string, unknown>;
}

/** 节点间的连接 */
export interface Connection {
  /** 连接唯一 ID */
  id: string;
  /** 源节点 ID */
  fromNodeId: string;
  /** 源端口 ID */
  fromPortId: string;
  /** 目标节点 ID */
  toNodeId: string;
  /** 目标端口 ID */
  toPortId: string;
}

/** 工作流定义 */
export interface Workflow {
  /** 工作流唯一 ID */
  id: string;
  /** 名称 */
  name: string;
  /** 描述 */
  description?: string;
  /** Schema 版本 */
  version: number;
  /** 节点列表 */
  nodes: NodeInstance[];
  /** 连接列表 */
  connections: Connection[];
  /** 创建时间戳 */
  createdAt: number;
  /** 更新时间戳 */
  updatedAt: number;
}

/** 当前 schema 版本 */
export const CURRENT_SCHEMA_VERSION = 1;

