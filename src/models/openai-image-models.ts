import { ModelType } from "./types.ts";
import type { ModelDefinition } from "./types.ts";
import { DataType } from '../types/data-types.ts';

/**
 * OpenAI GPT Image 图像生成模型定义
 *
 * API 端点：POST {OPENAI_ENDPOINT}/images/generations（OpenAI 兼容，可指向 apigoto 等中转站）
 * Auth: Bearer token (OPENAI_API_KEY)
 *
 * 2026-04：OpenAI 发布 GPT Image 2（gpt-image-2）
 * 2026-09：最新 GPT Image 2.5 Flare（apigoto 目录实测 model id = gpt-image-2.5-flare）
 */
export const GPT_IMAGE_MODELS: ModelDefinition[] = [
  {
    modelId: "gpt-image-2.5-flare",
    name: "GPT Image 2.5 Flare",
  zhName: "OpenAI 图像 2.5 Flare",
    provider: "openai",
    type: ModelType.IMAGE,
    apiEndpoint: "https://api.openai.com/v1/images/generations",
    defaultParams: { size: "1024x1024", n: 1, quality: "auto" },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1024x1024", 
        options: [
          { label: "1:1 1024×1024", value: "1024x1024" },
          { label: "16:9 1536×1024", value: "1536x1024" },
          { label: "9:16 1024×1536", value: "1024x1536" },
        ]
      },
      { 
        key: "quality", 
        label: "清晰度", 
        type: "select", 
        default: "auto", 
        options: [
          { label: "Auto", value: "auto" },
          { label: "低 1K", value: "low" },
          { label: "中 2K", value: "medium" },
          { label: "高 4K", value: "high" },
        ]
      },
      { key: "n", label: "生成数量", type: "number", default: 1, min: 1, max: 4 },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT],
    outputTypes: [DataType.IMAGE, DataType.RESULT],
    description: "GPT Image 2.5 Flare | OpenAI 最新图像生成模型（apigoto 中转 model id: gpt-image-2.5-flare）",
    isActive: true,
  },
  {
    modelId: "gpt-image-2",
    name: "GPT Image 2",
  zhName: "OpenAI 图像 2.0",
    provider: "openai",
    type: ModelType.IMAGE,
    apiEndpoint: "https://api.openai.com/v1/images/generations",
    defaultParams: { size: "1024x1024", n: 1, quality: "auto" },
    paramSchema: [
      { 
        key: "size", 
        label: "输出尺寸", 
        type: "select", 
        default: "1024x1024", 
        options: [
          { label: "1:1 1024×1024", value: "1024x1024" },
          { label: "16:9 1536×1024", value: "1536x1024" },
          { label: "9:16 1024×1536", value: "1024x1536" },
        ]
      },
      { 
        key: "quality", 
        label: "清晰度", 
        type: "select", 
        default: "auto", 
        options: [
          { label: "Auto", value: "auto" },
          { label: "低 1K", value: "low" },
          { label: "中 2K", value: "medium" },
          { label: "高 4K", value: "high" },
        ]
      },
      { key: "n", label: "生成数量", type: "number", default: 1, min: 1, max: 4 },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT],
    outputTypes: [DataType.IMAGE, DataType.RESULT],
    description: "GPT Image 2 | OpenAI 图像生成 (2026-04 发布)，综合能力最强",
    isActive: true,
  },
];

export const { modelId: GPT_IMAGE_2_5_MODEL_ID, name: GPT_IMAGE_2_5_NAME } = GPT_IMAGE_MODELS[0];
export const { modelId: GPT_IMAGE_2_MODEL_ID, name: GPT_IMAGE_2_NAME } = GPT_IMAGE_MODELS[1];
