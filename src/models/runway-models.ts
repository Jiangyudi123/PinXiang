import { ModelType } from "./types.ts";
import type { ModelDefinition } from "./types.ts";
import { DataType } from '../types/data-types.ts';

/**
 * Runway 视频生成模型定义
 *
 * 2026 最新型号：
 *   Gen-4.5  — 2025-12 发布，Artificial Analysis Video Arena #1，
 *              超越 OpenAI Sora 2 和 Google Veo 3.1
 *   Gen-4    — 2025-04 发布，世界一致性
 *
 * API 端点：POST https://api.runwayml.com/v1/videos/generations
 * Auth: Bearer token (RUNWAY_API_KEY)
 */
export const RUNWAY_MODELS: ModelDefinition[] = [
  {
    modelId: "runway-gen-4.5",
    name: "Runway Gen-4.5",
  zhName: "Runway 4.5",
    provider: "runway",
    type: ModelType.VIDEO,
    apiEndpoint: "https://api.runwayml.com/v1/videos/generations",
    defaultParams: { size: "1920x1080", duration: 10, fps: 30 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1280x720", 
        options: [
          { label: "16:9 1920×1080", value: "1920x1080" },
          { label: "9:16 720×1280 竖屏", value: "720x1280" },
          { label: "1:1 960×960 方形", value: "960x960" },
          { label: "4:3 1104×832", value: "1104x832" },
        ]
      },
      { key: "duration", label: "时长", type: "select", default: "10", options: [
        { label: "5秒", value: "5" },
        { label: "10秒", value: "10" },
        { label: "15秒", value: "15" },
      ]},
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.VIDEO, DataType.RESULT],
    description: "Runway Gen-4.5 (2026 最新) | 全球 #1 视频模型，电影级画质与物理一致性",
    isActive: true,
  },
  {
    modelId: "runway-gen-4",
    name: "Runway Gen-4",
  zhName: "Runway 4.0",
    provider: "runway",
    type: ModelType.VIDEO,
    apiEndpoint: "https://api.runwayml.com/v1/videos/generations",
    defaultParams: { size: "1280x720", duration: 10, fps: 30 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1280x720", 
        options: [
          { label: "16:9", value: "1280x720" },
          { label: "9:16", value: "720x1280" },
        ]
      },
      { key: "duration", label: "时长", type: "select", default: "10", options: [
        { label: "5秒", value: "5" },
        { label: "10秒", value: "10" },
      ]},
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.VIDEO, DataType.RESULT],
    description: "Runway Gen-4 | 世界一致性视频模型",
    isActive: true,
  },
];

export const { modelId: RUNWAY_GEN_4_5_MODEL_ID, name: RUNWAY_GEN_4_5_NAME } = RUNWAY_MODELS[0];
export const { modelId: RUNWAY_GEN_4_MODEL_ID, name: RUNWAY_GEN_4_NAME } = RUNWAY_MODELS[1];
