/**
 * 所有节点间传输的数据类型枚举
 * 引擎通过此类型系统校验端口连接合法性
 */
export enum DataType {
  // 基础类型
  TEXT        = 'text',
  NUMBER      = 'number',
  BOOLEAN     = 'boolean',

  // 媒体类型
  IMAGE       = 'image',
  VIDEO       = 'video',
  AUDIO       = 'audio',

  // 结构化数据
  JSON        = 'json',
  PROMPT      = 'prompt',
  PARAMS      = 'params',
  MODEL_CONFIG = 'model_config',

  // 文件与任务
  FILE        = 'file',
  TASK_ID     = 'task_id',
  RESULT      = 'result',
}

/**
 * 数据类型别名集合（用于类型守卫和校验）
 */
export type MediaDataType = DataType.IMAGE | DataType.VIDEO | DataType.AUDIO;
export type StructuredDataType = DataType.JSON | DataType.PROMPT | DataType.PARAMS | DataType.MODEL_CONFIG;

/**
 * 检查数据类型是否兼容（子类型兼容）
 */
export function isDataTypeCompatible(
  sourceType: DataType,
  targetType: DataType,
): boolean {
  if (sourceType === targetType) return true;

  // PROMPT 可以写入 TEXT 端口（Prompt 是特殊的 Text）
  if (sourceType === DataType.PROMPT && targetType === DataType.TEXT) return true;
  // TEXT 也可以写入 PROMPT 端口（通用文本可作为 prompt 输入）
  if (sourceType === DataType.TEXT && targetType === DataType.PROMPT) return true;
  // MODEL_CONFIG 包含 PARAMS，可写入 PARAMS 端口
  if (sourceType === DataType.MODEL_CONFIG && targetType === DataType.PARAMS) return true;
  // PARAMS 可以写入 MODEL_CONFIG 端口（参数包含模型配置信息）
  if (sourceType === DataType.PARAMS && targetType === DataType.MODEL_CONFIG) return true;
  // TEXT 可以写入 PARAMS 端口（JSON 字符串可作为参数）
  if (sourceType === DataType.TEXT && targetType === DataType.PARAMS) return true;
  // TEXT 可以写入 MODEL_CONFIG 端口
  if (sourceType === DataType.TEXT && targetType === DataType.MODEL_CONFIG) return true;
  // 任意类型可写入 RESULT 端口
  if (targetType === DataType.RESULT) return true;
  // 任意类型可从 RESULT 端口读取（运行时决定）
  if (sourceType === DataType.RESULT) return true;

  // PARAMS 可以写入 IMAGE 端口（素材参数对象携带图片 URL，
  // 下游图片类节点会读取 value.image / value.url 字段解析出参考图）
  if (sourceType === DataType.PARAMS && targetType === DataType.IMAGE) return true;

  // TEXT 可写入 IMAGE 端口（文本值为图片 URL，下游图片节点按 URL 字符串读取，
  // 如 sku_crawler.main_sku_image -> batch_image.image；运行时无二进制传输）
  if (sourceType === DataType.TEXT && targetType === DataType.IMAGE) return true;

  // TASK_ID 可写入 TEXT 端口（任务ID本质是字符串）
  if (sourceType === DataType.TASK_ID && targetType === DataType.TEXT) return true;
  // PROMPT 可写入 PARAMS 端口（Prompt 文本可作为参数的一部分）
  if (sourceType === DataType.PROMPT && targetType === DataType.PARAMS) return true;
  // NUMBER 可写入 TEXT 端口（数字转字符串）
  if (sourceType === DataType.NUMBER && targetType === DataType.TEXT) return true;
  // BOOLEAN 可写入 TEXT 端口（布尔转字符串）
  if (sourceType === DataType.BOOLEAN && targetType === DataType.TEXT) return true;
  return false;
}

/**
 * 返回数据类型的可读名称
 */
export function dataTypeLabel(type: DataType): string {
  const labels: Record<DataType, string> = {
    [DataType.TEXT]: '文本',
    [DataType.NUMBER]: '数字',
    [DataType.BOOLEAN]: '布尔',
    [DataType.IMAGE]: '图片',
    [DataType.VIDEO]: '视频',
    [DataType.AUDIO]: '音频',
    [DataType.JSON]: 'JSON',
    [DataType.PROMPT]: 'Prompt',
    [DataType.PARAMS]: '参数',
    [DataType.MODEL_CONFIG]: '模型配置',
    [DataType.FILE]: '文件',
    [DataType.TASK_ID]: '任务ID',
    [DataType.RESULT]: '结果',
  };
  return labels[type] ?? type;
}