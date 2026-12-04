import { NodeRegistry, ProviderRegistry, ModelRegistry } from "pinxiang-core";
import {
  AgnesProvider,
  QwenProvider,
  QwenImageProvider,
  SeedanceProvider,
  ViduProvider,
  HailuoProvider,
  FluxProvider,
  MultiImageProvider,
  GPTImageProvider,
  LumaProvider,
  RunwayProvider,
} from "pinxiang-core";
import {
  AGNES_MODELS,
  QWEN_IMAGE_MODELS,
  VIDU_MODELS,
  HAILUO_MODELS,
  SEEDANCE_MODELS,
  FLUX_MODELS,
  WAN_MODELS,
  GPT_IMAGE_MODELS,
  LUMA_MODELS,
  RUNWAY_MODELS,
} from "pinxiang-core";
import {
  StartNode,
  ProcessNode,
  OutputNode,
  HumanInputNode,
  MaterialInputNode,
  AgnesImageNode,
  AgnesVideoNode,
  PromptNode,
  ImageModelNode,
  VideoModelNode,
  TTSENode,
  FirstLastFrameNode,
  CharacterReferenceNode,
  VideoContinuationNode,
  MultiShotNode,
  SubtitleNode,
  MotionControlNode,
  CameraControlNode,
  BackgroundRemoveNode,
  ReframeNode,
  UpscaleNode,
  ColorMatchNode,
  StyleTransferNode,
  LipSyncNode,
  RetryNode,
  RateLimitQueueNode,
  SubWorkflowNode,
  ThumbnailExtractNode,
  BGMNode,
  ExportPlatformNode,
  PromptTemplateNode,
  QualityScoreNode,
  AssetManagerNode,
  WatermarkNode,
  ScriptImportNode,
  ProviderQuotaNode,
  AutoDirectorNode,
  // 电商一体化节点
  ImageBgRemoveNode,
  BatchImageNode,
  ImageBatchGenNode,
  ResultWallNode,
  SellPointTierNode,
  PromptAllocNode,
  PromptReceiverNode,
  PromptExpandNode,
  ProductIdentityNode,
  SkuCrawlerNode,
} from "pinxiang-core";

/**
 * 统一注册所有节点类型
 */
export function registerAllNodeTypes(): void {
  const reg = NodeRegistry.getInstance();
  const nodeDefs: [string, typeof StartNode][] = [
    ["start", StartNode],
    ["process", ProcessNode],
    ["output", OutputNode],
    ["human_input", HumanInputNode],
    ["material_input", MaterialInputNode],
    ["image_gen", AgnesImageNode],
    ["video_gen", AgnesVideoNode],
    ["universal_image", AgnesImageNode],
    ["prompt", PromptNode],
    ["image_model", ImageModelNode],
    ["video_model", VideoModelNode],
    ["tts", TTSENode],
    ["first_last_frame", FirstLastFrameNode],
    ["character_reference", CharacterReferenceNode],
    ["video_continuation", VideoContinuationNode],
    ["multi_shot", MultiShotNode],
    ["subtitle", SubtitleNode],
    ["motion_control", MotionControlNode],
    ["camera_control", CameraControlNode],
    ["background_remove", BackgroundRemoveNode],
    ["reframe", ReframeNode],
    ["upscale", UpscaleNode],
    ["color_match", ColorMatchNode],
    ["style_transfer", StyleTransferNode],
    ["lip_sync", LipSyncNode],
    ["retry", RetryNode],
    ["rate_limit_queue", RateLimitQueueNode],
    ["sub_workflow", SubWorkflowNode],
    ["thumbnail_extract", ThumbnailExtractNode],
    ["bgm", BGMNode],
    ["export_platform", ExportPlatformNode],
    ["prompt_template", PromptTemplateNode],
    ["quality_score", QualityScoreNode],
    ["asset_manager", AssetManagerNode],
    ["watermark", WatermarkNode],
    ["script_import", ScriptImportNode],
    ["provider_quota", ProviderQuotaNode],
    ["auto_director", AutoDirectorNode],
    // 电商一体化
    ["image_bg_remove", ImageBgRemoveNode],
    ["batch_image", BatchImageNode],
    ["image_batch_gen", ImageBatchGenNode],
    ["result_wall", ResultWallNode],
    ["sellpoint_tier", SellPointTierNode],
    ["prompt_alloc", PromptAllocNode],
    ["prompt_receiver", PromptReceiverNode],
    ["prompt_expand", PromptExpandNode],
    ["product_identity", ProductIdentityNode],
    ["sku_crawler", SkuCrawlerNode],
  ];
  for (const [type, Ctor] of nodeDefs) {
    try { reg.registerConstructor(type, Ctor); } catch { /* already registered */ }
  }
}

/**
 * 统一注册所有 Provider 和模型
 */
export function ensureProvidersRegistered(): void {
  const reg = ProviderRegistry.getInstance();
  const providers: [string, any][] = [
    ["agnes", AgnesProvider],
    ["qwen", QwenProvider],
    ["qwen_image", QwenImageProvider],
      ["vidu", ViduProvider],
    ["hailuo", HailuoProvider],
    ["seedance", SeedanceProvider],
    ["flux", FluxProvider],
    ["multi_image", MultiImageProvider],
    ["openai", GPTImageProvider],
    ["luma", LumaProvider],
    ["runway", RunwayProvider],
  ];
  for (const [id, Ctor] of providers) {
    if (!reg.has(id)) reg.register(new Ctor() as any);
  }

  const modelReg = ModelRegistry.getInstance();
  // Agnes 模型（含最新 agnes-image-2.1-flash / agnes-video-2.5-flash）
  try { modelReg.registerBuiltin(AGNES_MODELS); } catch { /* 已注册 */ }
  try { modelReg.registerBuiltin(QWEN_IMAGE_MODELS); } catch { /* 已注册 */ }
  try { modelReg.registerBuiltin(VIDU_MODELS); } catch { /* 已注册 */ }
  try { modelReg.registerBuiltin(HAILUO_MODELS); } catch { /* 已注册 */ }
  try { modelReg.registerBuiltin(SEEDANCE_MODELS); } catch { /* 已注册 */ }
  try { modelReg.registerBuiltin(FLUX_MODELS); } catch { /* 已注册 */ }
  try { modelReg.registerBuiltin(WAN_MODELS); } catch { /* 已注册 */ }
  try { modelReg.registerBuiltin(GPT_IMAGE_MODELS); } catch { /* 已注册 */ }
  try { modelReg.registerBuiltin(LUMA_MODELS); } catch { /* 已注册 */ }
  try { modelReg.registerBuiltin(RUNWAY_MODELS); } catch { /* 已注册 */ }
}
