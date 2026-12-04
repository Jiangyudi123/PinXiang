import { ModelType } from "./types.ts";
import type { ModelDefinition } from "./types.ts";
import { DataType } from '../types/data-types.ts';

/**
 * Qwen (阿里通义千问) 图像生成模型定义
 *
 * API 端点：POST https://dashscope.aliyuncs.com/compatible-mode/v1/images/generations
 * Auth: Bearer token (DashScope API Key)
 */
export const QWEN_IMAGE_MODELS: ModelDefinition[] = [
  {
    modelId: "qwen-image-3.0-pro",
    name: "Qwen Image 3.0 Pro",
  zhName: "通义万相 3.0 专业版",
    provider: "qwen",
    type: ModelType.IMAGE,
    apiEndpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1/images/generations",
    defaultParams: { size: "1024x1024", n: 1 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1024x1024", 
        options: [
          { label: "1:1 1024×1024 方形", value: "1024x1024" },
          { label: "16:9 1280×720 横屏", value: "1280x720" },
          { label: "9:16 720×1280 竖屏", value: "720x1280" },
          { label: "3:2 1536×1024 宽屏", value: "1536x1024" },
        ]
      },
      { key: "n", label: "生成数量", type: "number", default: 1, min: 1, max: 4 },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT],
    outputTypes: [DataType.IMAGE, DataType.RESULT],
    description: "Qwen Image 3.0 Pro | 通义万相专业级图像生成",
    isActive: true,
  },
  {
    modelId: "qwen-image-3.0",
    name: "Qwen Image 3.0",
  zhName: "通义万相 3.0 标准版",
    provider: "qwen",
    type: ModelType.IMAGE,
    apiEndpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1/images/generations",
    defaultParams: { size: "1024x1024", n: 1 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1024x1024", 
        options: [
          { label: "1:1 1024×1024 方形", value: "1024x1024" },
          { label: "16:9 1280×720 横屏", value: "1280x720" },
          { label: "9:16 720×1280 竖屏", value: "720x1280" },
        ]
      },
      { key: "n", label: "生成数量", type: "number", default: 1, min: 1, max: 4 },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT],
    outputTypes: [DataType.IMAGE, DataType.RESULT],
    description: "Qwen Image 3.0 | 通义万相标准图像生成",
    isActive: true,
  },
  {
    modelId: "qwen-image-2.0",
    name: "Qwen Image 2.0 Pro",
  zhName: "通义万相 2.0",
    provider: "qwen",
    type: ModelType.IMAGE,
    apiEndpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1/images/generations",
    defaultParams: { size: "1024x1024", n: 1 },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1024x1024", 
        options: [
          { label: "1:1 1024×1024 方形", value: "1024x1024" },
          { label: "16:9 1280×720 横屏", value: "1280x720" },
          { label: "9:16 720×1280 竖屏", value: "720x1280" },
        ]
      },
      { key: "n", label: "生成数量", type: "number", default: 1, min: 1, max: 4 },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT],
    outputTypes: [DataType.IMAGE, DataType.RESULT],
    description: "Qwen Image 2.0 Pro | 通义万相 Pro 级图像生成",
    isActive: true,
  },
];

export const { modelId: QWEN_IMAGE_3_0_PRO_MODEL_ID, name: QWEN_IMAGE_3_0_PRO_NAME } = QWEN_IMAGE_MODELS[0];
export const { modelId: QWEN_IMAGE_3_0_MODEL_ID, name: QWEN_IMAGE_3_0_NAME } = QWEN_IMAGE_MODELS[1];
export const { modelId: QWEN_IMAGE_2_0_MODEL_ID, name: QWEN_IMAGE_2_0_NAME } = QWEN_IMAGE_MODELS[2];
