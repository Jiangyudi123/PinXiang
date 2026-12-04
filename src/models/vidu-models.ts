import { ModelType } from "./types.ts";
import type { ModelDefinition } from "./types.ts";
import { DataType } from '../types/data-types.ts';

/**
 * Vidu 视频生成模型定义
 *
 * API 端点：POST https://api.vidu.ai/v1/videos/generations
 * Auth: Bearer token (Vidu API Key)
 */
export const VIDU_MODELS: ModelDefinition[] = [
  {
    modelId: "viduq3-pro",
    name: "Vidu Q3 Pro",
  zhName: "Vidu Q3 专业版",
    provider: "vidu",
    type: ModelType.VIDEO,
    apiEndpoint: "https://api.vidu.ai/v1/videos/generations",
    defaultParams: { size: "1280x720", duration: 5, n: 1 },
    paramSchema: [
      { key: "size", label: "输出尺寸", type: "select", default: "1280x720", options: [
        { label: "16:9 1280×720 横屏", value: "1280x720" },
        { label: "9:16 720×1280 竖屏", value: "720x1280" },
        { label: "16:9 1920×1080", value: "1920x1080" },
      ]},
      { key: "duration", label: "时长", type: "select", default: "5", options: [
        { label: "1秒", value: "1" },
        { label: "5秒", value: "5" },
        { label: "10秒", value: "10" },
        { label: "15秒", value: "15" },
        { label: "20秒", value: "20" },
        { label: "25秒", value: "25" },
        { label: "30秒", value: "30" },
      ]},
      { key: "n", label: "生成数量", type: "number", default: 1, min: 1, max: 4 },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.VIDEO, DataType.RESULT],
    description: "Vidu Q3 Pro 视频生成模型 (T2V + I2V)",
    isActive: true,
  },
  {
    modelId: "viduq3-turbo",
    name: "Vidu Q3 Turbo",
  zhName: "Vidu Q3 极速版",
    provider: "vidu",
    type: ModelType.VIDEO,
    apiEndpoint: "https://api.vidu.ai/v1/videos/generations",
    defaultParams: { size: "1280x720", duration: 5, n: 1 },
    paramSchema: [
      { key: "size", label: "输出尺寸", type: "select", default: "1280x720", options: [
        { label: "16:9 1280×720 横屏", value: "1280x720" },
        { label: "9:16 720×1280 竖屏", value: "720x1280" },
      ]},
      { key: "duration", label: "时长", type: "select", default: "5", options: [
        { label: "1秒", value: "1" },
        { label: "5秒", value: "5" },
        { label: "10秒", value: "10" },
        { label: "15秒", value: "15" },
      ]},
      { key: "n", label: "生成数量", type: "number", default: 1, min: 1, max: 4 },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.VIDEO, DataType.RESULT],
    description: "Vidu Q3 Turbo 快速视频生成模型 (T2V + I2V)",
    isActive: true,
  },
];

export const { modelId: VIDU_Q3_PRO_MODEL_ID, name: VIDU_Q3_PRO_NAME } = VIDU_MODELS[0];
export const { modelId: VIDU_Q3_TURBO_MODEL_ID, name: VIDU_Q3_TURBO_NAME } = VIDU_MODELS[1];


