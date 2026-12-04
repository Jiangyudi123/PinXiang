import { ModelType } from "./types.ts";
import type { ModelDefinition } from "./types.ts";
import { DataType } from '../types/data-types.ts';

/**
 * Wan (阿里通义万相) 视频生成模型定义
 *
 * 2026 最新型号：
 *   Wan 2.7  — 2026-03/04 发布，文生视频 + 图生视频 + 视频编辑 + 首尾帧控制，
 *              原生 1080p，最多 15 秒续写，支持多图参考（最多 9 张）
 *   Wan 3.0  — 2026-02 发布，30 秒 + 原生音频
 *
 * API 端点（DashScope）：
 *   文生视频：POST https://dashscope.aliyuncs.com/compatible-mode/api/v1/videos/generations
 *   图生视频：POST https://dashscope.aliyuncs.com/compatible-mode/api/v1/videos/generations
 * Auth: Bearer token (QWEN_API_KEY / DASHSCOPE_API_KEY)
 */
export const WAN_MODELS: ModelDefinition[] = [
  {
    modelId: "wan2.7-video",
    name: "Wan 2.7 万相",
  zhName: "万相 2.7",
    provider: "wan",
    type: ModelType.VIDEO,
    apiEndpoint: "https://dashscope.aliyuncs.com/compatible-mode/api/v1/videos/generations",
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
          { label: "1:1 1024×1024 方形", value: "1024x1024" },
        ]
      },
      { key: "duration", label: "时长", type: "select", default: "10", options: [
        { label: "2秒", value: "2" },
        { label: "5秒", value: "5" },
        { label: "10秒", value: "10" },
        { label: "15秒", value: "15" },
      ]},
      { key: "fps", label: "帧率", type: "select", default: "30", options: [
        { label: "30 FPS", value: "30" },
      ]},
    ],
    inputTypes: [DataType.TEXT, DataType.PROMPT, DataType.IMAGE],
    outputTypes: [DataType.VIDEO, DataType.RESULT],
    description: "Wan 2.7 (2026-03/04 最新) | 万相最新视频模型，原生 1080p，支持首尾帧控制 + 多图参考",
    isActive: true,
  },
  {
    modelId: "wan3.0-video",
    name: "Wan 3.0",
  zhName: "万相 3.0",
    provider: "wan",
    type: ModelType.VIDEO,
    apiEndpoint: "https://dashscope.aliyuncs.com/compatible-mode/api/v1/videos/generations",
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
        ]
      },
      { key: "duration", label: "时长", type: "select", default: "10", options: [
        { label: "2秒", value: "2" },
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
    description: "Wan 3.0 (2026-02) | 阿里新一代视频模型，30 秒 + 原生音频",
    isActive: true,
  },
];

export const { modelId: WAN_2_7_MODEL_ID, name: WAN_2_7_NAME } = WAN_MODELS[0];
export const { modelId: WAN_3_0_MODEL_ID, name: WAN_3_0_NAME } = WAN_MODELS[1];
