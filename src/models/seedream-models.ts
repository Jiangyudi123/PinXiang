import { ModelType } from "./types.ts";
import type { ModelDefinition } from "./types.ts";
import { DataType } from '../types/data-types.ts';

/**
 * Seedream 图像生成模型定义（火山方舟）
 *
 * API 端点：POST https://ark.cn-beijing.volces.com/api/v3/images/generations
 * Auth: Bearer token (Volcengine API Key)
 */
export const SEEDREAM_MODELS: ModelDefinition[] = [
  {
    modelId: "seedream-5.0-pro",
    name: "Seedream 5.0 Pro",
  zhName: "即梦图像 5.0 专业版",
    provider: "seedream",
    type: ModelType.IMAGE,
    apiEndpoint: "https://ark.cn-beijing.volces.com/api/v3/images/generations",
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
          { label: "2:3 1024×1536 长竖", value: "1024x1536" },
          { label: "2K 2048×2048", value: "2048x2048" },
        ]
      },
      { key: "n", label: "生成数量", type: "number", default: 1, min: 1, max: 4 },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.IMAGE, DataType.RESULT],
    description: "Seedream 5.0 Pro | ByteDance 专业级图像生成，支持精确编辑和多参考融合",
    isActive: true,
  },
  {
    modelId: "seedream-5.0-lite",
    name: "Seedream 5.0 Lite",
  zhName: "即梦图像 5.0 轻量版",
    provider: "seedream",
    type: ModelType.IMAGE,
    apiEndpoint: "https://ark.cn-beijing.volces.com/api/v3/images/generations",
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
          { label: "2:3 1024×1536 长竖", value: "1024x1536" },
        ]
      },
      { key: "n", label: "生成数量", type: "number", default: 1, min: 1, max: 4 },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT],
    outputTypes: [DataType.IMAGE, DataType.RESULT],
    description: "Seedream 5.0 Lite 图像生成模型",
    isActive: true,
  },
  {
    modelId: "seedream-4.5",
    name: "Seedream 4.5",
  zhName: "即梦图像 4.5",
    provider: "seedream",
    type: ModelType.IMAGE,
    apiEndpoint: "https://ark.cn-beijing.volces.com/api/v3/images/generations",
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
    description: "Seedream 4.5 图像生成模型",
    isActive: true,
  },
];

export const { modelId: SEEDREAM_5_0_PRO_MODEL_ID, name: SEEDREAM_5_0_PRO_NAME } = SEEDREAM_MODELS[0];
export const { modelId: SEEDREAM_5_0_LITE_MODEL_ID, name: SEEDREAM_5_0_LITE_NAME } = SEEDREAM_MODELS[1];
export const { modelId: SEEDREAM_4_5_MODEL_ID, name: SEEDREAM_4_5_NAME } = SEEDREAM_MODELS[2];
