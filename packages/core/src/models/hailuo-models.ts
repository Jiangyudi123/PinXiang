import { ModelType } from "./types.ts";
import type { ModelDefinition } from "./types.ts";
import { DataType } from '../types/data-types.ts';

/**
 * Hailuo (MiniMax) 视频生成模型定义
 *
 * 官方端点：POST https://api.minimaxi.com/v1/videos/generations（HAILUO_API_KEY 直连）
 * 中转端点：POST {OPENAI_ENDPOINT}/videos（apigoto 等 OpenAI 兼容中转，OPENAI_API_KEY）
 *           — HailuoProvider 根据 key 来源自动切换提交/查询路径与 model id 大小写
 *
 * MiniMax H3 = Hailuo 3.0，是 MiniMax 最新一代多模态视频模型
 * 2026年7月31日发布，支持 2K 分辨率 + 原生立体声音频
 */
export const HAILUO_MODELS: ModelDefinition[] = [
  // H3 = Hailuo 3.0，最新一代
  {
    modelId: "MiniMax-H3",
    name: "H3",
  zhName: "海螺 3.0",
    provider: "hailuo",
    type: ModelType.VIDEO,
    apiEndpoint: "https://api.minimaxi.com/v1/videos/generations",
    defaultParams: { size: "1920x1080", duration: 10, fps: 30 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1920x1080", 
        options: [
          { label: "16:9 1920×1080", value: "1920x1080" },
          { label: "16:9 1280×720", value: "1280x720" },
          { label: "9:16 720×1280 竖屏", value: "720x1280" },
          { label: "2K 2560×1440", value: "2560x1440" },
        ]
      },
      { key: "duration", label: "时长", type: "select", default: "10", options: [
        { label: "5秒", value: "5" },
        { label: "10秒", value: "10" },
        { label: "15秒", value: "15" },
      ]},
      { key: "fps", label: "帧率", type: "select", default: "30", options: [
        { label: "30 FPS", value: "30" },
        { label: "60 FPS", value: "60" },
      ]},
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.VIDEO, DataType.RESULT, DataType.AUDIO],
    description: "H3 (海螺3.0) - MiniMax最新一代多模态视频模型，支持 2K + 原生立体声音频",
    isActive: true,
  },
  {
    modelId: "MiniMax-Hailuo-2.3",
    name: "Hailuo 2.3",
  zhName: "海螺 2.3",
    provider: "hailuo",
    type: ModelType.VIDEO,
    apiEndpoint: "https://api.minimaxi.com/v1/videos/generations",
    defaultParams: { size: "1280x720", duration: 6, fps: 30 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1920x1080", 
        options: [
          { label: "16:9 1280×720", value: "1280x720" },
          { label: "9:16 720×1280 竖屏", value: "720x1280" },
          { label: "16:9 1920×1080", value: "1920x1080" },
        ]
      },
      { key: "duration", label: "时长", type: "select", default: "6", options: [
        { label: "1秒", value: "1" },
        { label: "5秒", value: "5" },
        { label: "6秒", value: "6" },
        { label: "10秒", value: "10" },
        { label: "15秒", value: "15" },
        { label: "20秒", value: "20" },
        { label: "25秒", value: "25" },
        { label: "30秒", value: "30" },
      ]},
      { key: "fps", label: "帧率", type: "select", default: "30", options: [
        { label: "30 FPS", value: "30" },
        { label: "60 FPS", value: "60" },
      ]},
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.VIDEO, DataType.RESULT],
    description: "Hailuo 2.3 视频生成模型 (T2V + I2V)",
    isActive: true,
  },
  {
    modelId: "MiniMax-Hailuo-2.3-Fast",
    name: "Hailuo 2.3 Fast",
  zhName: "海螺 2.3 极速",
    provider: "hailuo",
    type: ModelType.VIDEO,
    apiEndpoint: "https://api.minimaxi.com/v1/videos/generations",
    defaultParams: { size: "1280x720", duration: 6, fps: 30 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1920x1080", 
        options: [
          { label: "16:9 1280×720", value: "1280x720" },
          { label: "9:16 720×1280 竖屏", value: "720x1280" },
        ]
      },
      { key: "duration", label: "时长", type: "select", default: "6", options: [
        { label: "1秒", value: "1" },
        { label: "5秒", value: "5" },
        { label: "6秒", value: "6" },
        { label: "10秒", value: "10" },
        { label: "15秒", value: "15" },
      ]},
      { key: "fps", label: "帧率", type: "select", default: "30", options: [
        { label: "30 FPS", value: "30" },
        { label: "60 FPS", value: "60" },
      ]},
    ],
    inputTypes: [DataType.IMAGE],
    outputTypes: [DataType.VIDEO, DataType.RESULT],
    description: "Hailuo 2.3 Fast | 仅支持图生视频 (I2V)",
    isActive: true,
  },
  {
    modelId: "MiniMax-Hailuo-02",
    name: "Hailuo 02",
  zhName: "海螺 02",
    provider: "hailuo",
    type: ModelType.VIDEO,
    apiEndpoint: "https://api.minimaxi.com/v1/videos/generations",
    defaultParams: { size: "1280x720", duration: 6, fps: 30 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1920x1080", 
        options: [
          { label: "16:9 1280×720", value: "1280x720" },
          { label: "9:16 720×1280 竖屏", value: "720x1280" },
        ]
      },
      { key: "duration", label: "时长", type: "select", default: "6", options: [
        { label: "1秒", value: "1" },
        { label: "5秒", value: "5" },
        { label: "6秒", value: "6" },
        { label: "10秒", value: "10" },
        { label: "15秒", value: "15" },
        { label: "20秒", value: "20" },
        { label: "25秒", value: "25" },
        { label: "30秒", value: "30" },
      ]},
      { key: "fps", label: "帧率", type: "select", default: "30", options: [
        { label: "30 FPS", value: "30" },
        { label: "60 FPS", value: "60" },
      ]},
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.VIDEO, DataType.RESULT],
    description: "Hailuo 02 视频生成模型 (T2V + I2V)",
    isActive: true,
  },
];

export const { modelId: H3_MODEL_ID, name: H3_NAME } = HAILUO_MODELS[0];
export const { modelId: HAILUO_2_3_MODEL_ID, name: HAILUO_2_3_NAME } = HAILUO_MODELS[1];
export const { modelId: HAILUO_2_3_FAST_MODEL_ID, name: HAILUO_2_3_FAST_NAME } = HAILUO_MODELS[2];
export const { modelId: HAILUO_02_MODEL_ID, name: HAILUO_02_NAME } = HAILUO_MODELS[3];

