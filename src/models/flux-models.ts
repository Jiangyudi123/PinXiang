import { ModelType } from "./types.ts";
import type { ModelDefinition } from "./types.ts";
import { DataType } from '../types/data-types.ts';

/**
 * FLUX (Black Forest Labs) 图像生成模型定义
 *
 * 2026 最新型号（BFL 官方 API）：
 *   FLUX.2 [max]   — 旗舰，提示遵循 + 照片级真实感最强，最多 10 张参考图
 *   FLUX.2 [pro]   — 专业级，最高 4MP 输出
 *   FLUX.2 [flex]  — 中等质量，擅长文字渲染
 *   FLUX1.1 [pro]  — 快速稳定
 *   FLUX.1 [dev]   — 开源微调（非商用）
 *
 * API 端点：POST https://api.stability.ai/v2/text-to-image (FLUX.2 系列)
 * Auth: Bearer token (FLUX_API_KEY)
 */
export const FLUX_MODELS: ModelDefinition[] = [
  {
    modelId: 'flux2-max',
    name: 'FLUX.2 Max',
  zhName: "FLUX.2 旗舰版",
    provider: 'flux',
    type: ModelType.IMAGE,
    apiEndpoint: 'https://api.stability.ai/v2/text-to-image',
    defaultParams: { size: '1024x1024', n: 1 },
    paramSchema: [
      { 
        key: 'size', 
        label: '输出尺寸', 
        type: 'select', 
        default: '1024x1024', 
        options: [
          { label: '1:1 1024×1024 方形', value: '1024x1024' },
          { label: '16:9 1920×1080', value: '1920x1080' },
          { label: '9:16 1080×1920 竖屏', value: '1080x1920' },
          { label: '4MP 4096×4096', value: '4096x4096' },
        ]
      },
      { key: 'n', label: '生成数量', type: 'number', default: 1 },
      { key: 'negativePrompt', label: '负向提示词', type: 'string', default: '' },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.IMAGE, DataType.RESULT],
    description: 'FLUX.2 Max | BFL 旗舰图像模型 (2026)，提示遵循与照片级真实感最强',
    isActive: true,
  },
  {
    modelId: 'flux2-pro',
    name: 'FLUX.2 Pro',
  zhName: "FLUX.2 专业版",
    provider: 'flux',
    type: ModelType.IMAGE,
    apiEndpoint: 'https://api.stability.ai/v2/text-to-image',
    defaultParams: { size: '1024x1024', n: 1 },
    paramSchema: [
      { 
        key: 'size', 
        label: '输出尺寸', 
        type: 'select', 
        default: '1024x1024', 
        options: [
          { label: '1:1 1024×1024 方形', value: '1024x1024' },
          { label: '16:9 1920×1080', value: '1920x1080' },
          { label: '9:16 1080×1920 竖屏', value: '1080x1920' },
          { label: '4MP 4096×4096', value: '4096x4096' },
        ]
      },
      { key: 'n', label: '生成数量', type: 'number', default: 1 },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT],
    outputTypes: [DataType.IMAGE, DataType.RESULT],
    description: 'FLUX.2 Pro | BFL 专业级图像模型 (2026-11)，最高 4MP，适合电商与海报',
    isActive: true,
  },
  {
    modelId: 'flux2-flex',
    name: 'FLUX.2 Flex',
  zhName: "FLUX.2 均衡版",
    provider: 'flux',
    type: ModelType.IMAGE,
    apiEndpoint: 'https://api.stability.ai/v2/text-to-image',
    defaultParams: { size: '1024x1024', n: 1 },
    paramSchema: [
      { 
        key: 'size', 
        label: '输出尺寸', 
        type: 'select', 
        default: '1024x1024', 
        options: [
          { label: '1:1 1024×1024 方形', value: '1024x1024' },
          { label: '16:9 1280×720', value: '1280x720' },
          { label: '9:16 720×1280 竖屏', value: '720x1280' },
        ]
      },
      { key: 'n', label: '生成数量', type: 'number', default: 1 },
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT],
    outputTypes: [DataType.IMAGE, DataType.RESULT],
    description: 'FLUX.2 Flex | 中等质量，擅长文字渲染与中等场景',
    isActive: true,
  },
];

export const { modelId: FLUX_2_MAX_MODEL_ID, name: FLUX_2_MAX_NAME } = FLUX_MODELS[0];
export const { modelId: FLUX_2_PRO_MODEL_ID, name: FLUX_2_PRO_NAME } = FLUX_MODELS[1];
export const { modelId: FLUX_2_FLEX_MODEL_ID, name: FLUX_2_FLEX_NAME } = FLUX_MODELS[2];
// 兼容旧导出名
export const FLUX_REALISM_MODEL_ID = FLUX_2_MAX_MODEL_ID;
export const FLUX_ANIME_MODEL_ID = FLUX_2_PRO_MODEL_ID;
export const SD35_LARGE_MODEL_ID = FLUX_2_FLEX_MODEL_ID;
export const SDXL_MODEL_ID = 'sdxl';
