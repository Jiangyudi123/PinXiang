/**
 * 节点与连线注册表
 * ------------------------------------------------------------------
 * 从 App.tsx 拆出来的第一块：全部是"跟 React 状态无关"的纯定义。
 *   · 节点类型 -> 对应组件
 *   · 连线类型 -> 对应样式
 *   · 每种节点的默认输入 / 输出 / 参数
 *   · 新建节点的工厂函数
 * 拆出来后 App.tsx 只负责状态与交互，改这些定义不用再翻两千多行。
 * ------------------------------------------------------------------
 */
import React from "react";
import type { Node } from "reactflow";
import {
  StartNode,
  MaterialInputNode,
  PromptNode,
  ImageModelNode,
  VideoModelNode,
  OutputNode,
  HumanInputNode,
  GenericNode,
  ImageBgRemoveNode,
  BatchImageNode,
  ImageBatchGenNode,
  ResultWallNode,
  SellPointTierNode,
  PromptAllocNode,
  PromptReceiverNode,
  PromptReceiverGroup,
  PromptExpandNode,
  ProductIdentityNode,
  SkuCrawlerNode,
} from "../nodes/index.ts";
import { SmoothEdge } from "../edges/SmoothEdge.tsx";
import { ColoredSmoothEdge } from "../edges/ColoredSmoothEdge.tsx";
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
  ModelRegistry,
} from "pinxiang-core";

const DeprecatedModelNode: React.FC<any> = ({ data }) => (
  <div style={{ padding: '8px', background: '#2d333b', border: '1px solid #f0883e', borderRadius: '6px', color: '#f0883e', fontSize: '11px', textAlign: 'center' }}>
    ⚠️ 已迁移为「图像模型」节点
  </div>
);

// 向后兼容占位组件：已移除的节点类型（llm/planner/constant/params）
const DeprecatedNode: React.FC<any> = ({ data }) => (
  <div style={{ padding: '8px', background: '#2d333b', border: '1px solid #f0883e', borderRadius: '6px', color: '#f0883e', fontSize: '11px', textAlign: 'center', maxWidth: '160px' }}>
    ⚠️ 该节点已移除，请删除后重新搭建工作流
  </div>
);

// 初始化模型注册（幂等：singleton 里已注册的同款模型会被跳过，
// 避免 Fast Refresh / 模块重评估时重复 register 抛 "already registered"）
try {
  const registry = ModelRegistry.getInstance();
  for (const defs of [
    AGNES_MODELS, QWEN_IMAGE_MODELS, VIDU_MODELS,
    HAILUO_MODELS, SEEDANCE_MODELS, FLUX_MODELS, WAN_MODELS,
    GPT_IMAGE_MODELS, LUMA_MODELS, RUNWAY_MODELS,
  ]) {
    for (const m of defs) {
      try { registry.register(m); } catch { /* already registered — skip */ }
    }
  }
} catch (e) {
  console.warn('Model registration warning:', e);
}

// ReactFlow 要求 nodeTypes/edgeTypes 是稳定的 module-level 引用（每次渲染传新对象
// 会触发 "defined outside of component" 警告）。这些常量在模块顶层声明、引用不变，
// ReactFlow 在 dev 模式下检查引用稳定性，module-level 常量满足要求。
export const nodeTypes = {
  start: StartNode,
  material_input: MaterialInputNode,
  prompt: PromptNode,
  image_model: ImageModelNode,
  video_model: VideoModelNode,
  output: OutputNode,
  image_gen: ImageModelNode,   // 旧 image_gen 执行节点 → 统一为 image_model（参数内嵌）
  video_gen: VideoModelNode,   // 旧 video_gen 执行节点 → 统一为 video_model（参数内嵌）
  image_params: ImageModelNode,  // 旧独立参数节点 → 直接按图像模型节点渲染（合并后形态）
  video_params: VideoModelNode,  // 旧独立参数节点 → 直接按视频模型节点渲染（合并后形态）
  human_input: HumanInputNode,
  image_bg_remove: ImageBgRemoveNode,  // C4 图像抠主体/去背景（电商一体化）
  sellpoint_tier: SellPointTierNode,    // 模块1 卖点分层 VLM+动态比例（电商一体化）
  batch_image: BatchImageNode,          // C3 批量主图 N 路并发（电商一体化）
  image_batch_gen: ImageBatchGenNode,  // 方案B 图像批量生成：N 条提示词→N 张图（只配批量支持模型）
  result_wall: ResultWallNode,         // 方案B 结果墙：3×5 格子展示 N 张主图（点放大/单张保存）
  prompt_alloc: PromptAllocNode,       // 提示词分配：N 条槽位提示词拆开单条可调整（电商一体化）
  prompt_receiver: PromptReceiverGroup, // 提示词承接·多槽位：1 节点 = N 条提示词，每条可编辑/透传（替代 N 个承接节点）
  prompt_expand: PromptExpandNode,     // 提示词生成·卖点扩写：承接分层卖点 → LLM 批量扩写完整提示词（产品身份锚定）
  product_identity: ProductIdentityNode, // 产品特征向量化：VLM 提取 5 类特征向量（颜色/形态/材质/比例/Logo），锁死 N 张图外观不漂移
  sku_crawler: SkuCrawlerNode, // SKU 抓取器：爬取商品链接获取所有 SKU 变体（颜色/尺码等），输出结构化列表供槽位分配使用
  generic: GenericNode,
  model: DeprecatedModelNode, // 向后兼容：旧 model 节点类型
  // 向后兼容：旧节点类型渲染为占位
  llm: DeprecatedNode,
  planner: DeprecatedNode,
  constant: DeprecatedNode,
  params: DeprecatedNode,
};

export const edgeTypes = {
  smoothbezier: SmoothEdge,
};

export const edgeOptions = {
  animated: true,
  style: { stroke: "var(--color-info)", strokeWidth: 2 },
  markerEnd: { type: "arrowclosed", color: "var(--color-info)" },
};

let nodeIdCounter = 100;

export function generateNodeId(type: string): string {
  return type + "-" + (++nodeIdCounter);
}

// 节点中文标签（createNode 与后端加载映射共享）
export const NODE_LABELS: Record<string, string> = {
  start: "开始",
  material_input: "素材输入",
  prompt: "Prompt",
  params: "参数配置",
  image_model: "图像模型",
  video_model: "视频模型",
  image_params: "图像模型",
  video_params: "视频模型",
  output: "输出",
  llm: "LLM(已移除)",
  planner: "规划(已移除)",
  image_gen: "图像参数",
  video_gen: "视频参数",
  human_input: "人工审核",
  prompt_alloc: "提示词分配",
  prompt_receiver: "提示词承接",
  prompt_expand: "提示词生成（卖点扩写）",
  product_identity: "产品特征向量化",
  image_batch_gen: "图像批量生成",
  result_wall: "结果墙",
  constant: "常量(已移除)",
};

/**
 * 从 ReactFlow 完整 handle id（`${nodeId}-in-${portId}` / `${nodeId}-out-${portId}`）
 * 剥离节点前缀，返回纯端口 id（后端引擎使用纯端口 id 校验连线）。
 * 无法识别前缀时原样返回。
 */
export function stripPortId(handleId: string | undefined | null): string {
  if (!handleId) return "";
  const m = handleId.match(/-(?:in|out)-(.+)$/);
  return m ? m[1] : handleId;
}

// 模块级节点定义：UI 端口与后端 DEFINITION 完全对齐，供 createNode 和 migrateNodes 共享
export const nodeDefinitions: Record<string, { inputs: Array<{name: string, dataType: string}>; outputs: Array<{name: string, dataType: string}>; params: Record<string, any>; backendType?: string }> = {
  start: {
    inputs: [],
    outputs: [{ name: 'task_id', dataType: 'TASK_ID' }],
    params: {},
  },
  material_input: {
    inputs: [{ name: 'url', dataType: 'TEXT' }],
    outputs: [{ name: 'material', dataType: 'RESULT' }, { name: 'params', dataType: 'PARAMS' }],
    params: { materialType: 'image' },
  },
  prompt: {
    inputs: [{ name: 'subject', dataType: 'TEXT' }],
    outputs: [{ name: 'prompt', dataType: 'PROMPT' }, { name: 'prompt_text', dataType: 'TEXT' }],
    params: { mode: 'manual', manualPrompt: '', providerId: 'auto', modelId: 'agnes-turbo', systemPrompt: '', styleKeywords: '' },
  },
  image_model: {
    inputs: [
      { name: 'model_config', dataType: 'MODEL_CONFIG' },
      { name: 'prompt', dataType: 'PROMPT' },
      { name: 'image', dataType: 'IMAGE' },
      { name: 'params', dataType: 'PARAMS' },
    ],
    outputs: [
      { name: 'model_config', dataType: 'MODEL_CONFIG' },
      { name: 'provider', dataType: 'TEXT' },
      { name: 'model_id', dataType: 'TEXT' },
      { name: 'result', dataType: 'RESULT' },
      { name: 'status', dataType: 'TEXT' },
      { name: 'task_id', dataType: 'TASK_ID' },
    ],
    params: { providerId: 'agnes', modelId: 'agnes-image-2.1-flash' },
  },
  video_model: {
    inputs: [
      { name: 'model_config', dataType: 'MODEL_CONFIG' },
      { name: 'prompt', dataType: 'PROMPT' },
      { name: 'image', dataType: 'IMAGE' },
      { name: 'params', dataType: 'PARAMS' },
    ],
    outputs: [
      { name: 'model_config', dataType: 'MODEL_CONFIG' },
      { name: 'provider', dataType: 'TEXT' },
      { name: 'model_id', dataType: 'TEXT' },
      { name: 'result', dataType: 'RESULT' },
      { name: 'status', dataType: 'TEXT' },
      { name: 'task_id', dataType: 'TASK_ID' },
    ],
    params: { providerId: 'agnes', modelId: 'agnes-video-2.5-flash' },
  },
  output: {
    inputs: [{ name: 'result', dataType: 'RESULT' }],
    outputs: [],
    params: {},
  },
  llm: {
    inputs: [{ name: 'prompt', dataType: 'TEXT' }],
    outputs: [{ name: 'response', dataType: 'TEXT' }],
    params: {},
  },
  planner: {
    inputs: [{ name: 'task', dataType: 'TEXT' }],
    outputs: [{ name: 'plan', dataType: 'TEXT' }],
    params: {},
  },
  image_gen: {
    inputs: [{ name: 'prompt', dataType: 'TEXT' }, { name: 'image', dataType: 'IMAGE' }, { name: 'params', dataType: 'PARAMS' }],
    outputs: [{ name: 'result', dataType: 'IMAGE' }, { name: 'status', dataType: 'TEXT' }],
    params: { provider: 'agnes', model: 'agnes-image-2.0-flash' },
  },
  video_gen: {
    inputs: [{ name: 'prompt', dataType: 'TEXT' }, { name: 'image', dataType: 'IMAGE' }],
    outputs: [{ name: 'video', dataType: 'VIDEO' }],
    params: { duration: 5 },
  },
  image_bg_remove: {
    inputs: [{ name: 'image', dataType: 'IMAGE' }, { name: 'prompt', dataType: 'PROMPT' }, { name: 'params', dataType: 'PARAMS' }],
    outputs: [{ name: 'result', dataType: 'RESULT' }, { name: 'status', dataType: 'TEXT' }],
    params: { providerId: '', modelId: '', size: '1024x1024', removeWatermark: true, removeGrid: true },
  },
  sellpoint_tier: {
    inputs: [{ name: 'platform', dataType: 'TEXT' }, { name: 'sellpoints_raw', dataType: 'TEXT' }, { name: 'image', dataType: 'IMAGE' }, { name: 'params', dataType: 'PARAMS' }],
    outputs: [{ name: 'tiered', dataType: 'RESULT' }, { name: 'status', dataType: 'TEXT' }],
    params: { platform: '', overrideN: 0, providerId: '', modelId: '', manualSellpoints: '' },
  },
  prompt_alloc: {
    inputs: [{ name: 'tiered', dataType: 'RESULT' }, { name: 'prompts', dataType: 'PROMPT' }, { name: 'platform', dataType: 'TEXT' }],
    outputs: [{ name: 'slots', dataType: 'RESULT' }, { name: 'prompts', dataType: 'PROMPT' }, { name: 'status', dataType: 'TEXT' }],
    params: { overrides: '', category: '', personLevel: '', whiteTone: '' },
  },
  prompt_receiver: {
    inputs: [{ name: 'prompt_input', dataType: 'PROMPT' }, { name: 'text_input', dataType: 'TEXT' }],
    outputs: [{ name: 'prompts', dataType: 'PROMPT' }, { name: 'status', dataType: 'TEXT' }],
    params: { slot_count: '', prepend_platform: false, platform_prefix: '', edits: '' },
  },
  prompt_expand: {
    inputs: [{ name: 'tiered', dataType: 'RESULT' }, { name: 'image', dataType: 'IMAGE' }, { name: 'identity', dataType: 'RESULT' }],
    outputs: [{ name: 'prompts', dataType: 'PROMPT' }, { name: 'product_identity', dataType: 'TEXT' }, { name: 'status', dataType: 'TEXT' }],
    params: { providerId: '', modelId: '', product_identity: '', style_hint: '', site_language: '', identity: '', category: '' },
  },
  product_identity: {
    inputs: [{ name: 'image', dataType: 'IMAGE' }, { name: 'fallback_anchor', dataType: 'TEXT' }],
    outputs: [{ name: 'identity', dataType: 'RESULT' }, { name: 'anchor_text', dataType: 'TEXT' }, { name: 'status', dataType: 'TEXT' }],
    params: { providerId: '', modelId: '', use_vlm: 'true', manual_identity: '' },
  },
  batch_image: {
    inputs: [{ name: 'prompts', dataType: 'PROMPT' }, { name: 'image', dataType: 'IMAGE' }, { name: 'params', dataType: 'PARAMS' }],
    outputs: [{ name: 'result', dataType: 'RESULT' }, { name: 'status', dataType: 'TEXT' }, { name: 'error_code', dataType: 'TEXT' }],
    params: { providerId: '', modelId: '', size: '', platformKey: '', whiteRgb: false, consistencyCheck: true, consistencyProviderId: '', consistencyModelId: '', site_language: '', langCheck: true, category: '', personLevel: '', whiteTone: '', qcMode: 'spot', qcThreshold: '' },
  },
  image_batch_gen: {
    inputs: [{ name: 'prompts', dataType: 'PROMPT' }, { name: 'image', dataType: 'IMAGE' }, { name: 'platform', dataType: 'TEXT' }, { name: 'params', dataType: 'PARAMS' }],
    outputs: [{ name: 'result', dataType: 'RESULT' }, { name: 'status', dataType: 'TEXT' }, { name: 'error_code', dataType: 'TEXT' }],
    params: { platform: '', providerId: '', modelId: '', size: '1024x1024', n: 15, nMax: 15, concurrency: 0, maxFileSizeKB: 3072, whiteRgb: true },
  },
  result_wall: {
    inputs: [{ name: 'result', dataType: 'RESULT' }, { name: 'image', dataType: 'IMAGE' }],
    outputs: [],
    params: { cols: 5, maxSlots: 15, showPrompt: true, showSlotIndex: true, watermarkText: '', applyWatermark: false },
  },
  human_input: {
    inputs: [{ name: 'context', dataType: 'TEXT' }],
    outputs: [{ name: 'output', dataType: 'TEXT' }, { name: 'paused', dataType: 'TEXT' }],
    params: {},
  },
  constant: {
    inputs: [],
    outputs: [{ name: 'value', dataType: 'TEXT' }],
    params: {},
  },
};

export function createNode(type: string, x: number, y: number): Node {
  const id = generateNodeId(type);
  const base = { id, type, position: { x, y } } as Node;
  const def = nodeDefinitions[type] || { inputs: [], outputs: [], params: {} };
  return {
    ...base,
    data: {
      label: NODE_LABELS[type] || type,
      nodeType: type, // NodeBase 兜底端口用
      inputs: def.inputs,
      outputs: def.outputs,
      params: def.params,
    },
  };
}
