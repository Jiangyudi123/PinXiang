/**
 * 节点功能 → 模型下拉分组表
 * 按节点功能分配 Provider/Model 下拉框列表（不同节点看到不同模型集合）
 *
 * 核心原则（修图 bug）：下拉严格等于「后端 core 真正能调用的模型」，不列调不通的。
 * - 文本扩写/卖点/SKU（text_llm）：写文字 → TEXT_LLM_MODELS（含方舟 ep 推理接入点）
 * - 看图反推/质检（vlm）：能读图 → VLM_MODELS（含方舟 ep 多模态接入点）
 * - 出图（image_gen）：生图 → BULK_IMAGE_MODELS 对齐（5 家 provider 各 1~2 个生图模型）
 *   · 出图走 core MultiImageProvider，只支持 agnes/qwen_image/flux/openai，
 *     deepseek/glm/claude 没有出图 adapter，所以出图节点不给它们 provider 选项（选进也调不通）。
 *   · 方舟 ep 推理接入点是"写文/看图"模型，不能生图 → 只出现在 text_llm/vlm，不出现在出图。
 *   · 
 *
 * 出图 provider 的 value 与 core `_routeProviderByModelId` + MultiImageProvider 路由一致：
 *   agnes / qwen_image / flux / openai（localmock 仅开发假图）
 */

type ModelOption = { value: string; label: string };

export const NODE_PROVIDER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: '（请选择，不默认）' },
  // 国内直连（有 key 直接跑）
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'qwen', label: '通义千问' },
  { value: 'glm', label: 'GLM' },
  { value: 'agnes', label: 'Agnes' },
  { value: 'openai', label: 'GPT' },
  { value: 'qwen_image', label: '通义万相' },
  { value: 'flux', label: 'FLUX' },
  { value: 'claude', label: 'Claude' },
  { value: 'localmock', label: 'Local Mock' },
];

/** 按 provider 分组的模型表（节点按功能类型取对应子集） */
export const MODEL_OPTIONS_BY_PROVIDER: Record<string, ModelOption[]> = {
  // ===== 文本 LLM（扩写/抓取/卖点）=====
  deepseek: [
    { value: '', label: '（请选模型）' },
    { value: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash' },
    { value: 'deepseek-v4-flash', label: 'DeepSeek V4 Flash' },
    { value: 'deepseek-chat', label: 'DeepSeek V3 Chat' },
  ],
  qwen: [
    { value: '', label: '（请选模型）' },
    { value: 'qwen3.8-max', label: '通义 Qwen3.8 Max' },
    { value: 'qwen3.6-plus', label: '通义 Qwen3.6 Plus' },
    { value: 'qwen3.6-flash', label: '通义 Qwen3.6 Flash' },
  ],
  glm: [
    { value: '', label: '（请选模型）' },
    { value: 'glm-4.7', label: 'GLM 4.7' },
    { value: 'glm-5.3-flash', label: 'GLM 5.3 Flash' },
  ],
  agnes: [
    { value: '', label: '（请选模型）' },
    { value: 'agnes-3.0-flash', label: 'agnes-3.0-flash' },
    { value: 'agnes-2.5-flash', label: 'agnes-2.5-flash' },
  ],
  openai: [
    { value: '', label: '（请选模型）' },
    { value: 'gpt-5.6-luna', label: 'GPT-5.6 Luna' },
    { value: 'gpt-4.1', label: 'GPT-4.1' },
    { value: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
  ],
  claude: [
    { value: '', label: '（请选模型）' },
    { value: 'claude-opus-4.7', label: 'Claude Opus 4.7' },
    { value: 'claude-sonnet-4.6', label: 'Claude Sonnet 4.6' },
  ],
  localmock: [
    { value: 'mock', label: 'mock' },
  ],
};

/**
 * P5 修复：出图专用模型表（按 provider 列，严格对齐 core BULK_IMAGE_MODELS + MultiImageProvider 路由）
 * 出图 provider 的 modelId 前缀必须匹配 _routeProviderByModelId 路由规则：
 *   agnes*→agnes / gpt*→openai / qwen*→qwen_image / flux*→flux
 * 文字模型（agnes-3.0-flash 等）不出现在这里——出图走 images/generations 端点，选文字模型会 400
 */
export const IMAGE_MODEL_OPTIONS_BY_PROVIDER: Record<string, ModelOption[]> = {
  agnes: [
    { value: '', label: '（请选生图模型）' },
    { value: 'agnes-image-2.1-flash', label: 'agnes-image-2.1-flash' },
  ],
  qwen_image: [
    { value: '', label: '（请选生图模型）' },
    { value: 'wanx-v1', label: 'wanx-v1' },
    { value: 'wanx2.1-t2i-turbo', label: 'wanx2.1-t2i-turbo' },
    { value: 'wanx2.1-imageedit', label: 'wanx2.1-imageedit' },
    // 已剔除：wan2.6-image（400 url error）、qwen-image-3.0-pro（403 额度耗尽）
  ],
  flux: [
    { value: '', label: '（请选生图模型）' },
    { value: 'flux2-max', label: 'flux2-max' },
  ],
  openai: [
    { value: '', label: '（请选生图模型）' },
    { value: 'gpt-image-2.5-sunburst', label: 'gpt-image-2.5-sunburst' },
    { value: 'gpt-image-2.5-flare', label: 'gpt-image-2.5-flare' },
    { value: 'gpt-image-2.5', label: 'gpt-image-2.5' },
    { value: 'gpt-image-2', label: 'gpt-image-2' },
  ],
  seedream: [
    { value: '', label: '（请选生图模型）' },
    // 已剔除：ep-* ID 在 apigoto 通道返回 403（免费额度仅限 RouterCode），需直连火山方舟 API
  ],
  localmock: [
    { value: '', label: '（请选假图）' },
    { value: 'mock', label: 'mock' },
  ],
};

/** 各节点功能类型能用的 Provider（按功能过滤，避免出图节点列文本模型） */
export const PROVIDERS_BY_FEATURE: Record<string, string[]> = {
  // 文本扩写/卖点分层/SKU抓取：文本 LLM 强
  text_llm: ['deepseek', 'qwen', 'glm', 'agnes', 'openai', 'claude'],
  // 看图反推/质检：多模态 VLM（能读图）
  vlm: ['agnes', 'qwen', 'glm', 'deepseek', 'openai', 'claude'],
  // 出图：图像生成。provider value 与 core MultiImageProvider._resolveProvider 严格一致：
  // agnes / qwen_image / flux / openai / seedream / localmock
  // deepseek·glm·claude 没有出图 adapter，选进会 _routeProviderByModelId 路由到未注册 provider 直接报错，故不出现在出图框
  image_gen: ['agnes', 'qwen_image', 'flux', 'openai', 'seedream', 'localmock'],
};/** 取某节点功能的 Provider 下拉（过滤 NODE_PROVIDER_OPTIONS） */
export function getProviderOptions(feature: string): Array<{ value: string; label: string }> {
  const allowed = PROVIDERS_BY_FEATURE[feature] || [];
  const opts = NODE_PROVIDER_OPTIONS.filter(o => o.value === '' || allowed.includes(o.value));
  return opts.length ? opts : NODE_PROVIDER_OPTIONS;
}

/** 取某 provider 的模型下拉。feature='image_gen' 时返回出图专用表（生图模型），否则返回文本/多模态表 */
export function getModelOptions(provider: string, feature: string = 'text_llm'): ModelOption[] {
  if (feature === 'image_gen') {
    return IMAGE_MODEL_OPTIONS_BY_PROVIDER[provider] || [
      { value: '', label: '（请选生图模型）' },
    ];
  }
  return MODEL_OPTIONS_BY_PROVIDER[provider] || [
    { value: '', label: '（请选模型）' },
  ];
}
