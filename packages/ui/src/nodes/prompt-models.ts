/**
 * 提示词节点的 Provider/Model 框架配置
 * 后续添加新模型时，只需在此文件中扩展对应 Provider 的模型列表
 *
 * 分类说明：
 * - TEXT_MODELS: 纯文本模型，用于「大模型生成提示词」模式
 * - VISION_MODELS: 多模态/视觉模型，用于「图片反推提示词」模式
 * - 视觉模型通常也支持纯文本，但文本模型不支持图像输入
 */

// Provider 选项（用于 Provider 下拉框）
export const PROMPT_PROVIDER_OPTIONS: Array<{ value: string; label: string }> = [
  // 国内直连 Provider
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'qwen', label: '通义千问' },
  { value: 'glm', label: 'GLM' },
  { value: 'siliconflow', label: 'SiliconFlow' },
  { value: 'poloapi', label: 'PoloAPI' },
  // 国际 Provider（需代理或中转站）
  { value: 'claude', label: 'Claude' },
  { value: 'openai', label: 'GPT' },
];

// 各 Provider 对应的文本模型选项（用于 llm_generate 模式）
export const PROMPT_TEXT_MODEL_OPTIONS: Record<string, Array<{ value: string; label: string }>> = {
  // DeepSeek 官方 - 国内直连
  deepseek: [
    { value: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro' },
    { value: 'deepseek-v4-flash', label: 'DeepSeek V4 Flash' },
    { value: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash' },
  ],
  // 通义千问 - 国内直连
  qwen: [
    { value: 'qwen3.8-max', label: '通义 Qwen3.8 Max' },
    { value: 'qwen3.6-plus', label: '通义 Qwen3.6 Plus' },
    { value: 'qwen3.6-flash', label: '通义 Qwen3.6 Flash' },
  ],
  // GLM 智谱 - 国内直连
  glm: [
    { value: 'glm-4.7', label: 'GLM 4.7' },
    { value: 'glm-5.3-flash', label: 'GLM 5.3 Flash' },
  ],
  // SiliconFlow 中转 - 国内直连
  siliconflow: [
    { value: 'anthropic/claude-sonnet-4.6', label: 'Claude Sonnet 4.6' },
    { value: 'anthropic/claude-opus-4.7', label: 'Claude Opus 4.7' },
    { value: 'openai/gpt-4.1', label: 'GPT-4.1' },
    { value: 'deepseek/deepseek-v4-pro', label: 'DeepSeek V4 Pro' },
  ],
  // PoloAPI 中转 - 国内直连
  poloapi: [
    { value: 'claude-sonnet-4.6', label: 'Claude Sonnet 4.6' },
    { value: 'claude-opus-4.7', label: 'Claude Opus 4.7' },
    { value: 'gpt-4.1', label: 'GPT-4.1' },
    { value: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro' },
  ],
  // Claude 官方 - 需代理
  claude: [
    { value: 'claude-opus-4.7', label: 'Claude Opus 4.7' },
    { value: 'claude-sonnet-4.6', label: 'Claude Sonnet 4.6' },
    { value: 'claude-haiku-4.5', label: 'Claude Haiku 4.5' },
  ],
  // GPT 官方 - 需代理
  openai: [
    { value: 'gpt-5.6-luna', label: 'GPT-5.6 Luna' },
    { value: 'gpt-4.1', label: 'GPT-4.1' },
    { value: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
  ],
};

// 各 Provider 对应的视觉模型选项（用于 image_reverse 模式）
export const PROMPT_VISION_MODEL_OPTIONS: Record<string, Array<{ value: string; label: string }>> = {
  // Qwen VL - 国内直连，专业视觉
  qwen: [
    { value: 'qwen-vl-max', label: 'Qwen VL Max' },
    { value: 'qwen-vl-plus', label: 'Qwen VL Plus' },
  ],
  // GLM - 原生多模态
  glm: [
    { value: 'glm-5.3-flash', label: 'GLM 5.3 Flash' },
  ],
  // DeepSeek - 原生多模态
  deepseek: [
    { value: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash' },
  ],
  // SiliconFlow - 中转视觉模型
  siliconflow: [
    { value: 'zai-org/GLM-5.3-Flash', label: 'GLM 5.3 Flash' },
    { value: 'openai/gpt-4.1', label: 'GPT-4.1 Vision' },
  ],
  // PoloAPI - 中转视觉模型
  poloapi: [
    { value: 'glm-5.3-flash', label: 'GLM 5.3 Flash' },
    { value: 'gpt-4.1', label: 'GPT-4.1 Vision' },
  ],
  // Claude - 支持图像输入
  claude: [
    { value: 'claude-opus-4.7', label: 'Claude Opus 4.7' },
    { value: 'claude-sonnet-4.6', label: 'Claude Sonnet 4.6' },
  ],
  // GPT - 支持图像输入
  openai: [
    { value: 'gpt-4.1', label: 'GPT-4.1' },
    { value: 'gpt-5.6-luna', label: 'GPT-5.6 Luna' },
  ],
};

// 文本模型（llm_generate 模式使用）
export const PROMPT_MODEL_OPTIONS = PROMPT_TEXT_MODEL_OPTIONS;

// 视觉模型（image_reverse 模式使用）
export const PROMPT_VISION_MODELS = PROMPT_VISION_MODEL_OPTIONS;

// 提示词来源模式选项
export const PROMPT_SOURCE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'manual', label: '手动输入' },
  { value: 'llm_generate', label: '大模型生成' },
  { value: 'image_reverse', label: '图片反推提示词' },
];

// Provider base_url 映射（用于 API 调用）
export const PROVIDER_BASE_URLS: Record<string, string> = {
  deepseek: 'https://api.deepseek.com/v1',
  qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  glm: 'https://open.bigmodel.cn/api/paas/v4',
  siliconflow: 'https://api.siliconflow.cn/v1',
  poloapi: 'https://api.poloapi.com/v1',
  claude: 'https://api.anthropic.com/v1',
  openai: 'https://api.openai.com/v1',
};

// Provider API 格式标识
export const PROVIDER_API_FORMAT: Record<string, 'openai' | 'anthropic'> = {
  deepseek: 'openai',
  qwen: 'openai',
  glm: 'openai',
  siliconflow: 'openai',
  poloapi: 'openai',
  claude: 'anthropic',
  openai: 'openai',
};
