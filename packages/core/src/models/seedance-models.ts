import { ModelType } from "./types.ts";
import type { ModelDefinition } from "./types.ts";
import { DataType } from '../types/data-types.ts';

/**
 * Seedance (火山方舟) 视频生成模型定义
 *
 * API 端点：POST https://ark.cn-beijing.volces.com/api/v3/videos/generations
 * Auth: Bearer token (Volcengine API Key)
 */
export const SEEDANCE_MODELS: ModelDefinition[] = [
  {
    modelId: "seedance-2.5",
    name: "Seedance 2.5",
  zhName: "即梦 2.5",
    provider: "seedance",
    type: ModelType.VIDEO,
    apiEndpoint: "https://ark.cn-beijing.volces.com/api/v3/videos/generations",
    defaultParams: { size: "1920x1080", duration: 15, fps: 30 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1920x1080", 
        options: [
          { label: "16:9 1920×1080", value: "1920x1080" },
          { label: "9:16 720×1280 竖屏", value: "720x1280" },
          { label: "16:9 1280×720", value: "1280x720" },
          { label: "2K 2560×1440", value: "2560x1440" },
        ]
      },      { key: "duration", label: "时长", type: "select", default: "15", options: [
        { label: "1秒", value: "1" },
        { label: "5秒", value: "5" },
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
    description: "Seedance 2.5 | ByteDance 最新视频生成模型，支持 30秒 + 多参考输入",
    isActive: true,
  },
  {
    modelId: "seedance-2.0",
    name: "Seedance 2.0",
  zhName: "即梦 2.0",
    provider: "seedance",
    type: ModelType.VIDEO,
    apiEndpoint: "https://ark.cn-beijing.volces.com/api/v3/videos/generations",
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
          { label: "16:9 1920×1080", value: "1920x1080" },
        ]
      },
      { key: "duration", label: "时长", type: "select", default: "5", options: [
        { label: "1秒", value: "1" },
        { label: "5秒", value: "5" },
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
    description: "Seedance 2.0 视频生成模型 (T2V + I2V)",
    isActive: true,
  },
  {
    modelId: "seedance-1.5-pro",
    name: "Seedance 1.5 Pro",
  zhName: "即梦 1.5 专业版",
    provider: "seedance",
    type: ModelType.VIDEO,
    apiEndpoint: "https://ark.cn-beijing.volces.com/api/v3/videos/generations",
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
        { label: "1秒", value: "1" },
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
    outputTypes: [DataType.VIDEO, DataType.RESULT],
    description: "Seedance 1.5 Pro 视频生成模型 (T2V + I2V)",
    isActive: true,
  },
];

export const { modelId: SEEDANCE_2_5_MODEL_ID, name: SEEDANCE_2_5_NAME } = SEEDANCE_MODELS[0];
export const { modelId: SEEDANCE_2_0_MODEL_ID, name: SEEDANCE_2_0_NAME } = SEEDANCE_MODELS[1];
export const { modelId: SEEDANCE_1_5_PRO_MODEL_ID, name: SEEDANCE_1_5_PRO_NAME } = SEEDANCE_MODELS[2];
