import { ModelType } from "./types.ts";
import type { ModelDefinition } from "./types.ts";
import { DataType } from '../types/data-types.ts';

/**
 * Luma 视频生成模型定义
 *
 * 2026 最新型号：
 *   Ray 3.2  — 2026-06-16 发布，Luma 最新视频模型，完整导演级控制
 *   Ray 2    — 经典版
 *
 * API 端点：POST https://api.lumalabs.ai/dream-machine/video/generations
 * Auth: Bearer token (LUMA_API_KEY)
 */
export const LUMA_MODELS: ModelDefinition[] = [
  {
    modelId: "luma-ray-3.2",
    name: "Luma Ray 3.2",
  zhName: "Luma 射线 3.2",
    provider: "luma",
    type: ModelType.VIDEO,
    apiEndpoint: "https://api.lumalabs.ai/dream-machine/video/generations",
    defaultParams: { size: "1920x1080", duration: 10, fps: 30 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1920x1080", 
        options: [
          { label: "16:9 1920×1080", value: "1920x1080" },
          { label: "9:16 720×1280 竖屏", value: "720x1280" },
          { label: "1:1 1024×1024 方形", value: "1024x1024" },
        ]
      },
      { key: "duration", label: "时长", type: "select", default: "10", options: [
        { label: "5秒", value: "5" },
        { label: "10秒", value: "10" },
        { label: "15秒", value: "15" },
        { label: "20秒", value: "20" },
        { label: "30秒", value: "30" },
      ]},
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.VIDEO, DataType.RESULT],
    description: "Luma Ray 3.2 (2026-06 最新) | 导演级控制，跨镜头一致性，电影级画质",
    isActive: true,
  },
  {
    modelId: "luma-ray-2",
    name: "Luma Ray 2",
  zhName: "Luma 射线 2 经典版",
    provider: "luma",
    type: ModelType.VIDEO,
    apiEndpoint: "https://api.lumalabs.ai/dream-machine/video/generations",
    defaultParams: { size: "1280x720", duration: 5, fps: 30 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1280x720", 
        options: [
          { label: "16:9 1280×720", value: "1280x720" },
          { label: "9:16 720×1280 竖屏", value: "720x1280" },
        ]
      },
      { key: "duration", label: "时长", type: "select", default: "5", options: [
        { label: "5秒", value: "5" },
        { label: "10秒", value: "10" },
      ]},
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.VIDEO, DataType.RESULT],
    description: "Luma Ray 2 / Dream Machine | 快速高质量文生视频 / 图生视频",
    isActive: true,
  },
];

export const { modelId: LUMA_RAY_3_2_MODEL_ID, name: LUMA_RAY_3_2_NAME } = LUMA_MODELS[0];
export const { modelId: LUMA_RAY_2_MODEL_ID, name: LUMA_RAY_2_NAME } = LUMA_MODELS[1];
