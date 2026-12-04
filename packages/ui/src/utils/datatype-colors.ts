/**
 * 数据类型颜色映射 - ComfyUI 风格
 */

export const DataTypeColor: Record<string, string> = {
  // 文本类 - 蓝紫（ComfyUI 文本链路主色）
  TEXT: '#5865F2',
  STRING: '#5865F2',
  TASK_ID: '#58A6FF',
  PROMPT: '#5865F2',

  // 媒体类型
  IMAGE: '#00BCD4',
  VIDEO: '#F06292',
  AUDIO: '#4CAF50',

  // 模型类型 - 紫色系
  MODEL: '#8B5CF6',
  MODEL_CONFIG: '#8B5CF6',
  VAE: '#3F51B5',
  CLIP: '#5722AA',

  // 潜在空间类型 - 粉红
  LATENT: '#E91E63',
  CONDITIONING: '#5865F2',

  // 参数类型 - 钢蓝/灰蓝
  PARAMS: '#607D8B',
  NUMBER: '#607D8B',
  FLOAT: '#607D8B',
  INTEGER: '#607D8B',

  // 控制类型
  BOOLEAN: '#795548',
  CONTROL: '#009688',
  SAMPLER: '#3B82F6',
  NOISE: '#673AB7',

  // 结果/输出类型 - 翠绿
  RESULT: '#10B981',
  OUTPUT: '#10B981',
};

/**
 * 获取数据类型对应的颜色
 */
export function getDataTypeColor(dataType: string): string {
  const upperType = dataType?.toUpperCase() || '';
  return DataTypeColor[upperType] ?? '#8b949e'; // 默认灰色
}

/**
 * 获取数据类型对应的短标签
 */
export function getDataTypeLabel(dataType: string): string {
  const labels: Record<string, string> = {
    TEXT: 'TEXT',
    STRING: 'TXT',
    PROMPT: 'PROMPT',
    IMAGE: 'IMG',
    VIDEO: 'VID',
    AUDIO: 'AUD',
    MODEL: 'MOD',
    VAE: 'VAE',
    CLIP: 'CLIP',
    LATENT: 'LAT',
    CONDITIONING: 'COND',
    PARAMS: 'PRM',
    NUMBER: 'NUM',
    FLOAT: 'FLT',
    INTEGER: 'INT',
    BOOLEAN: 'BOOL',
    CONTROL: 'CTL',
    SAMPLER: 'SMP',
    NOISE: 'NOISE',
    RESULT: 'RES',
    OUTPUT: 'OUT',
  };
  return labels[dataType?.toUpperCase()] || dataType?.slice(0, 4) || '?';
}

/**
 * 颜色转 rgba
 */
export function colorToRgba(color: string, alpha: number = 0.3): string {
  const hex = color.replace('#', '');
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * 获取数据类型对应的颜色 (别名，兼容旧代码)
 */
export function getTypeColor(dataType: string): string {
  return getDataTypeColor(dataType);
}

/**
 * 检查是否为输出类型
 */
export function isOutputType(dataType: string): boolean {
  const outputTypes = ['RESULT', 'OUTPUT', 'IMAGE', 'VIDEO', 'AUDIO'];
  return outputTypes.includes(dataType?.toUpperCase());
}

/**
 * 检查是否为复杂类型（需要特殊处理）
 */
export function isComplexType(dataType: string): boolean {
  const complexTypes = ['MODEL', 'LATENT', 'CONDITIONING', 'PARAMS', 'CONTROLS'];
  return complexTypes.includes(dataType?.toUpperCase());
}
