// ===== 类型系统 =====
export {
  DataType,
  isDataTypeCompatible,
  dataTypeLabel,
  type MediaDataType,
  type StructuredDataType,
} from './types/data-types.ts';

export {
  ExecutionStatus,
  type NodeResult,
  type NodeExecutionState,
  type WorkflowExecutionState,
} from './types/execution-types.ts';

export {
  type NodePort,
  type NodeParamDefinition,
  type NodeDefinition,
  type NodeInstance,
  type Connection,
  type Workflow,
  CURRENT_SCHEMA_VERSION,
} from './types/workflow-types.ts';

export {
  type MaterialEntry,
  type PromptEntry,
  type ParamsSnapshot,
  type ModelSelection,
  type GenerationResult,
  type GenerationVersion,
  WorkflowContext,
} from './types/workflow-context.ts';

export {
  WorkflowEvent,
  type WorkflowEventPayload,
  type NodeEventPayload,
} from './types/event-types.ts';

// ===== P3.1 工具（纯 JS，浏览器兼容，无 node:zlib 依赖）=====
export { zipStore } from './utils/zipStore.ts';

// ===== 配置系统 =====
export { ConfigProvider } from './config/index.ts';

// ===== 节点系统 =====
export { BaseNode, type NodeExecutionContext } from './nodes/BaseNode.ts';
export { NodeRegistry } from './nodes/NodeRegistry.ts';
export { InputPort } from './nodes/io/InputPort.ts';
export { OutputPort } from './nodes/io/OutputPort.ts';
export {
  StartNode,
  ConstantNode,
  ProcessNode,
  PromptNode,
  OutputNode,
  BranchNode,
  HumanInputNode,
  ApiExecuteNode,
  AgnesImageNode,
  AgnesVideoNode,
  UniversalImageNode,
  MaterialInputNode,
  LLMNode,
  PlannerNode,
  OptimizationNode,
  ParamsNode,
  ImageModelNode,
  VideoModelNode,
  TTSENode,
  // ===== P0/P1/P2 新增节点 =====
  FirstLastFrameNode,
  CharacterReferenceNode,
  VideoContinuationNode,
  MultiShotNode,
  SubtitleNode,
  MotionControlNode,
  CameraControlNode,
  BackgroundRemoveNode,
  ImageBgRemoveNode,
  BatchImageNode,
  ImageBatchGenNode,
  ResultWallNode,
  ReframeNode,
  PromptReceiverGroupNode,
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
  PromptGeneratorNode,
  PromptReverseNode,
  SellPointTierNode,
  PromptAllocNode,
  PromptReceiverNode,
  PromptExpandNode,
  ProductIdentityNode,
  SkuCrawlerNode,
} from './nodes/builtins/index.ts';
export { PLATFORM_SHEET, PLATFORM_KEYS, computeTierSizes } from './nodes/builtins/platformSheet.ts';
// 8-3：卖点缓存管理（清缓存端点用）
export { clearAllSellpointCache, setSellpointCacheWriteDisabled, isSellpointCacheWriteDisabled } from './nodes/builtins/sellpointCache.ts';

// ===== 连接系统 =====
export { WorkflowConnection } from './connections/Connection.ts';
export { ConnectionValidator } from './connections/ConnectionValidator.ts';
export { DAGDetector } from './connections/DAGDetector.ts';

// ===== 工作流引擎 =====
export { WorkflowEngine } from './engine/WorkflowEngine.ts';
export { DataFlowManager } from './engine/DataFlow.ts';
export { EventBus } from './engine/EventBus.ts';
export { PluginRegistry } from './engine/PluginRegistry.ts';
export { WorkflowBuilder } from './engine/WorkflowBuilder.ts';
export { WorkflowValidator } from './engine/WorkflowValidator.ts';
export { AsyncTaskManager } from './engine/AsyncTaskManager.ts';
export { type AsyncTask, type AsyncTaskSummary, AsyncTaskStatus } from './engine/AsyncTaskManager.ts';
export { AgnesVideoWorker } from './engine/AgnesVideoWorker.ts';
export type { PollCallback } from './engine/AgnesVideoWorker.ts';
export { ExecutionManager } from './engine/ExecutionManager.ts';
export type { ExecutionSummary, ExecutionDetails, ExecutionLogEntry } from './engine/ExecutionManager.ts';
export type { ExecutionResult, PartialExecuteOptions } from './engine/WorkflowEngine.ts';
export type { PluginDefinition, PluginContext } from './engine/PluginRegistry.ts';

// ===== 序列化 =====
export { WorkflowSerializer } from './serializer/WorkflowSerializer.ts';

// ===== Provider 系统 =====
export { ProviderRegistry, AgnesProvider, QwenProvider, QwenImageProvider, FluxProvider, MultiImageProvider, WanProvider, GPTImageProvider, LumaProvider, RunwayProvider, SeedreamProvider } from './providers/index.ts';
export { ViduProvider, HailuoProvider, SeedanceProvider } from './providers/index.ts';
export { LocalMockProvider } from './providers/index.ts';
export type {
  IApiProvider,
  ProviderOptions,
  ApiExecutionResult,
  NodeOutput,
  TaskStatus,
} from './providers/types.ts';

// ===== 模型管理 =====
export { ModelRegistry } from './models/ModelRegistry.ts';
export type {
  ModelType,
  ModelDefinition,
  ModelConfig,
  ParamSchema,
} from './models/types.ts';
export {
  AGNES_IMAGE_MODEL,
  AGNES_IMAGE_2_1_FLASH_MODEL,
  AGNES_VIDEO_MODEL,
  AGNES_VIDEO_2_5_FLASH_MODEL,
  AGNES_MODELS,
} from './models/agnes-models.ts';

export { SEEDREAM_MODELS } from './models/seedream-models.ts';

export { WorkflowTemplateManager } from './engine/WorkflowTemplateManager.ts';
export { type Asset, type AssetUploadRequest, type AssetUploadResponse } from './types/asset-types.ts';
export { type IAssetStorage } from './types/asset-storage.ts';

// ===== 新增多 Provider 模型 =====
export {
  QWEN_IMAGE_MODELS,
  VIDU_MODELS,
  HAILUO_MODELS,
  WAN_MODELS,
  GPT_IMAGE_MODELS,
  SEEDANCE_MODELS,
  FLUX_MODELS,
  LUMA_MODELS,
  RUNWAY_MODELS,
} from './models/index.ts';
export { PROVIDER_CATALOG, getProviderEntry, providerOptions, type ProviderCatalogEntry } from './providers/catalog.ts';
