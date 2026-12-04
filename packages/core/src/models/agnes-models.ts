import { ModelType } from './types.ts';
import type { ModelDefinition } from './types.ts';
import { DataType } from '../types/data-types.ts';

/**
 * Agnes 内置模型定义
 * 注册到 ModelRegistry 供 ApiExecuteNode 使用
 *
 * 真实 API 端点：
 *   图片：POST https://apihub.agnes-ai.com/v1/images/generations
 *   视频：POST https://apihub.agnes-ai.com/v1/video/generations
 *   查询：GET  https://apihub.agnes-ai.com/v1/videos/{taskId}
 *
 * 模型更新日志：
 *   2026-06-28: 新增 agnes-image-2.1-flash（Agnes AI 最新图像模型）
 *   2026-06-28: 新增 agnes-video-2.5 / agnes-video-2.5-flash（最新视频模型）
 */

// ============ 图像模型 ============

/** Agnes Image 2.1 Flash — 最新图像模型（2026-06 起可用） */
export const AGNES_IMAGE_2_1_FLASH_MODEL: ModelDefinition = {
  modelId: "agnes-image-2.1-flash",
  name: "Agnes Image 2.1 Flash",
  zhName: "Agnes 图像 2.1 极速版",
  provider: "agnes",
  type: ModelType.IMAGE,
  apiEndpoint: "https://apihub.agnes-ai.com/v1/images/generations",
  defaultParams: {
    size: "1024x1024",
    n: 1,
  },
  paramSchema: [
    {
      key: "size",
      label: "输出尺寸",
      type: "select",
      default: "1024x1024",
      options: [
        { label: "1:1 1024×1024", value: "1024x1024" },
        { label: "16:9 1280×720", value: "1280x720" },
        { label: "9:16 720×1280", value: "720x1280" },
        { label: "3:2 1536×1024", value: "1536x1024" },
        { label: "2:3 1024×1536", value: "1024x1536" },
        { label: "2K 2048×2048", value: "2048x2048" },
      ],
    },
    { key: "n", label: "生成数量", type: "number", default: 1, min: 1, max: 4 },
  ],
  inputTypes: [DataType.TEXT, DataType.PROMPT],
  outputTypes: [DataType.IMAGE, DataType.RESULT],
  description: "Agnes 最新图像生成模型 (2.1 Flash) | 文生图、图生图、局部编辑",
  isActive: true,
};

/** Agnes Image 2.0 Flash — 稳定版 */
export const AGNES_IMAGE_MODEL: ModelDefinition = {
  modelId: "agnes-image-2.0-flash",
  name: "Agnes Image 2.0 Flash",
  zhName: "Agnes 图像 2.0 稳定版",
  provider: "agnes",
  type: ModelType.IMAGE,
  apiEndpoint: "https://apihub.agnes-ai.com/v1/images/generations",
  defaultParams: {
    size: "1024x1024",
    n: 1,
  },
  paramSchema: [
    {
      key: "size",
      label: "输出尺寸",
      type: "select",
      default: "1024x1024",
      options: [
        { label: "1:1 1024×1024", value: "1024x1024" },
        { label: "16:9 1280×720", value: "1280x720" },
        { label: "9:16 720×1280", value: "720x1280" },
        { label: "3:2 1536×1024", value: "1536x1024" },
        { label: "2:3 1024×1536", value: "1024x1536" },
        { label: "2K 2048×2048", value: "2048x2048" },
      ],
    },
    { key: "n", label: "生成数量", type: "number", default: 1, min: 1, max: 4 },
  ],
  inputTypes: [DataType.TEXT, DataType.PROMPT],
  outputTypes: [DataType.IMAGE, DataType.RESULT],
  description: "Agnes 图像生成模型 (2.0 Flash) | 稳定版",
  isActive: true,
};

// ============ 视频模型 ============

/** Agnes Video 2.5 Flash — 最新视频模型（2026-06 起可用） */
export const AGNES_VIDEO_2_5_FLASH_MODEL: ModelDefinition = {
  modelId: "agnes-video-2.5-flash",
  name: "Agnes Video 2.5 Flash",
  zhName: "Agnes 视频 2.5 极速版",
  provider: "agnes",
  type: ModelType.VIDEO,
  apiEndpoint: "https://apihub.agnes-ai.com/v1/video/generations",
  defaultParams: {
    size: "1088x832",
    duration: 5,
    fps: 30,
  },
  paramSchema: [
    { 
      key: "size", 
      label: "输出尺寸", 
      type: "select", 
      default: "1088x832", 
      options: [
        { label: "4:3 1088×832", value: "1088x832" },
        { label: "9:16 720×1280 竖屏", value: "720x1280" },
        { label: "16:9 1280×720 横屏", value: "1280x720" },
      ]
    },
    { 
      key: "duration", 
      label: "时长", 
      type: "select", 
      default: "5",
      options: [
        { label: "5秒", value: "5" },
        { label: "10秒", value: "10" },
        { label: "15秒", value: "15" },
        { label: "20秒", value: "20" },
        { label: "25秒", value: "25" },
        { label: "30秒", value: "30" },
      ]
    },
    { key: "fps", label: "帧率", type: "select", default: "30", options: [
      { label: "30 FPS", value: "30" },
      { label: "60 FPS", value: "60" },
    ]},
  ],
  inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
  outputTypes: [DataType.VIDEO, DataType.RESULT],
  description: "Agnes 最新视频生成模型 (2.5 Flash) | 原生音画同步，多镜头运镜",
  isActive: true,
};

/** Agnes Video V2.0 — 稳定版 */
export const AGNES_VIDEO_MODEL: ModelDefinition = {
  modelId: "agnes-video-v2.0",
  name: "Agnes Video V2.0",
  zhName: "Agnes 视频 2.0 稳定版",
  provider: "agnes",
  type: ModelType.VIDEO,
  apiEndpoint: "https://apihub.agnes-ai.com/v1/video/generations",
  defaultParams: {
    size: "1088x832",
    duration: 5,
    fps: 30,
  },
  paramSchema: [
    { 
      key: "size", 
      label: "输出尺寸", 
      type: "select", 
      default: "1088x832", 
      options: [
        { label: "4:3 1088×832", value: "1088x832" },
        { label: "9:16 720×1280 竖屏", value: "720x1280" },
        { label: "16:9 1280×720 横屏", value: "1280x720" },
      ]
    },
    { 
      key: "duration", 
      label: "时长", 
      type: "select", 
      default: "5",
      options: [
        { label: "5秒", value: "5" },
        { label: "10秒", value: "10" },
        { label: "15秒", value: "15" },
        { label: "20秒", value: "20" },
        { label: "25秒", value: "25" },
        { label: "30秒", value: "30" },
      ]
    },
    { key: "fps", label: "帧率", type: "select", default: "30", options: [
      { label: "30 FPS", value: "30" },
      { label: "60 FPS", value: "60" },
    ]},
  ],
  inputTypes: [DataType.TEXT, DataType.PROMPT],
  outputTypes: [DataType.VIDEO, DataType.RESULT],
  description: "Agnes 视频生成模型 (V2.0) | 稳定版",
  isActive: true,
};

/** 所有 Agnes 模型列表（用于批量注册）— 最新在前 */
export const AGNES_MODELS: ModelDefinition[] = [
  AGNES_IMAGE_2_1_FLASH_MODEL,
  AGNES_IMAGE_MODEL,
  AGNES_VIDEO_2_5_FLASH_MODEL,
  AGNES_VIDEO_MODEL,
];

export const AGNES_IMAGE_2_1_FLASH_MODEL_ID = "agnes-image-2.1-flash";
export const AGNES_IMAGE_2_0_FLASH_MODEL_ID = "agnes-image-2.0-flash";
export const AGNES_VIDEO_2_5_FLASH_MODEL_ID = "agnes-video-2.5-flash";
export const AGNES_VIDEO_V2_0_MODEL_ID = "agnes-video-v2.0";
