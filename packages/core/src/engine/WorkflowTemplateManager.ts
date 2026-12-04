import type { Workflow } from '../types/workflow-types.ts';
import { WorkflowBuilder } from './WorkflowBuilder.ts';

/**
 * WorkflowTemplate — 工作流模板定义
 */
export interface WorkflowTemplate {
  /** 模板唯一 ID */
  id: string;
  /** 模板名称 */
  name: string;
  /** 模板描述 */
  description: string;
  /** 分类 */
  category: string;
  /** 图标 */
  icon: string;
  /** 创建的工作流（预填充默认参数） */
  workflow: Workflow;
  /** 标签 */
  tags: string[];
}

/**
 * WorkflowTemplateManager — 管理工作流模板
 *
 * 职责：
 * - 注册预置模板（如电商视频生成）
 * - 根据意图选择/生成模板
 * - 支持自定义模板添加
 */
export class WorkflowTemplateManager {
  private templates: Map<string, WorkflowTemplate> = new Map();
  private static _instance: WorkflowTemplateManager | null = null;

  static getInstance(): WorkflowTemplateManager {
    if (!WorkflowTemplateManager._instance) {
      WorkflowTemplateManager._instance = new WorkflowTemplateManager();
    }
    return WorkflowTemplateManager._instance;
  }

  private constructor() {
    this._registerBuiltins();
  }

  /** 注册所有内置模板 */
  private _registerBuiltins(): void {
    // 电商产品视频生成模板
    this.register(this._buildEcommerceVideoTemplate());
    // 图片生成模板
    this.register(this._buildImageGenTemplate());
    // 纯文本分析模板
    this.register(this._buildTextAnalysisTemplate());
    // 新增模板
    this.register(this._buildTextToVideoTemplate());
    this.register(this._buildBatchImageTemplate());
    this.register(this._buildChatAssistantTemplate());
    this.register(this._buildSocialMediaTemplate());
    this.register(this._buildImageEnhanceTemplate());
  }

  /** 文本转视频模板 */
  private _buildTextToVideoTemplate(): WorkflowTemplate {
    const builder = WorkflowBuilder.create("文本转视频");
    builder.addNode("start", {}, { x: 50, y: 200, label: "开始" });
    builder.addNode("llm", {
      providerId: "qwen", modelId: "qwen-plus",
      systemPrompt: "你是一位专业视频导演。将用户描述转化为高质量的视频生成Prompt，包含：场景、主体、动作、镜头运动、风格、时长。直接输出Prompt文本。"
    }, { x: 300, y: 200, label: "脚本编写" });
    builder.addNode("video_gen", { providerId: "agnes", modelId: "agnes-video-v2.0", duration: 5, fps: 30 }, { x: 550, y: 200, label: "视频生成" });
    builder.addNode("output", {}, { x: 800, y: 200, label: "输出" });
    builder.connect("node-2", "text", "node-3", "prompt");
    builder.connect("node-3", "result", "node-4", "result");
    return {
      id: "template-text-to-video",
      name: "文本转视频",
      description: "输入文字描述，AI自动编写脚本并生成视频",
      category: "视频",
      icon: "",
      workflow: builder.build(),
      tags: ["视频", "文本", "生成", "AI"],
    };
  }

  /** 批量图片生成模板 */
  private _buildBatchImageTemplate(): WorkflowTemplate {
    const builder = WorkflowBuilder.create("批量图片生成");
    builder.addNode("start", {}, { x: 50, y: 200, label: "开始" });
    builder.addNode("llm", {
      providerId: "qwen", modelId: "qwen-plus",
      systemPrompt: "将用户输入的主题扩展为5张不同角度的图片生成提示词，每行一个。要求涵盖：正面、侧面、细节、场景、风格化。"
    }, { x: 300, y: 200, label: "提示词扩展" });
    builder.addNode("image_gen", { providerId: "agnes", modelId: "agnes-image-2.0-flash", size: "1024x1024" }, { x: 550, y: 200, label: "图片生成" });
    builder.addNode("optimization", {}, { x: 800, y: 200, label: "优化调整" });
    builder.addNode("output", {}, { x: 1050, y: 200, label: "输出" });
    builder.connect("node-2", "text", "node-3", "prompt");
    builder.connect("node-3", "result", "node-4", "image");
    builder.connect("node-4", "result", "node-5", "result");
    return {
      id: "template-batch-image",
      name: "批量图片生成",
      description: "一个主题生成多角度图片，可人工优化后输出",
      category: "图片",
      icon: "",
      workflow: builder.build(),
      tags: ["图片", "批量", "多角度", "AI"],
    };
  }

  /** AI 对话助手模板 */
  private _buildChatAssistantTemplate(): WorkflowTemplate {
    const builder = WorkflowBuilder.create("AI对话助手");
    builder.addNode("start", {}, { x: 50, y: 200, label: "开始" });
    builder.addNode("constant", { text: "你是一位乐于助人的AI助手，请用简洁明了的语言回答问题。" }, { x: 250, y: 100, label: "系统设定" });
    builder.addNode("llm", {
      providerId: "qwen", modelId: "qwen-plus",
      systemPrompt: ""
    }, { x: 500, y: 200, label: "对话引擎" });
    builder.addNode("output", {}, { x: 750, y: 200, label: "输出" });
    builder.connect("node-1", "task_id", "node-2", "prompt");
    builder.connect("node-2", "text", "node-3", "prompt");
    builder.connect("node-3", "text", "node-4", "prompt");
    builder.connect("node-4", "result", "node-5", "result");
    return {
      id: "template-chat-assistant",
      name: "AI对话助手",
      description: "基于LLM的对话问答，支持系统设定",
      category: "文本",
      icon: "",
      workflow: builder.build(),
      tags: ["对话", "LLM", "问答", "助手"],
    };
  }

  /** 社交媒体内容生成模板 */
  private _buildSocialMediaTemplate(): WorkflowTemplate {
    const builder = WorkflowBuilder.create("社交媒体内容生成");
    builder.addNode("start", {}, { x: 50, y: 200, label: "开始" });
    builder.addNode("llm", {
      providerId: "qwen", modelId: "qwen-plus",
      systemPrompt: "你是一位社交媒体运营专家。根据用户主题生成：1.吸引眼球的标题(50字内) 2.正文文案(200字) 3.3个相关话题标签。用JSON格式输出。"
    }, { x: 300, y: 200, label: "文案生成" });
    builder.addNode("llm", {
      providerId: "qwen", modelId: "qwen-plus",
      systemPrompt: "将以下社交媒体文案转化为AI图片生成提示词，风格为现代社交媒体封面图，横版16:9比例。"
    }, { x: 550, y: 200, label: "封面图Prompt" });
    builder.addNode("image_gen", { providerId: "agnes", modelId: "agnes-image-2.0-flash", size: "1920x1080" }, { x: 800, y: 200, label: "封面生成" });
    builder.addNode("output", {}, { x: 1050, y: 200, label: "输出" });
    builder.connect("node-2", "text", "node-3", "prompt");
    builder.connect("node-3", "text", "node-4", "prompt");
    builder.connect("node-4", "result", "node-5", "result");
    return {
      id: "template-social-media",
      name: "社交媒体内容",
      description: "自动生成社交文案 + 配套封面图",
      category: "营销",
      icon: "",
      workflow: builder.build(),
      tags: ["社交", "营销", "文案", "封面"],
    };
  }

  /** 图片增强/修复模板 */
  private _buildImageEnhanceTemplate(): WorkflowTemplate {
    const builder = WorkflowBuilder.create("图片增强");
    builder.addNode("start", {}, { x: 50, y: 200, label: "开始" });
    builder.addNode("material_input", { materialType: "image" }, { x: 250, y: 200, label: "原图" });
    builder.addNode("llm", {
      providerId: "qwen", modelId: "qwen-plus",
      systemPrompt: "分析这张图片的问题（模糊/噪点/过曝/欠曝/构图），并生成优化提示词用于重新生成改善后的图片。输出JSON: {issues:[], enhanced_prompt:''}"
    }, { x: 500, y: 200, label: "AI分析" });
    builder.addNode("image_gen", { providerId: "agnes", modelId: "agnes-image-2.0-flash", size: "1024x1024" }, { x: 750, y: 200, label: "增强生成" });
    builder.addNode("human_input", { inputKey: "approval", description: "对比原图与增强图，输入approve通过或提供修改意见" }, { x: 1000, y: 200, label: "对比审核" });
    builder.addNode("output", {}, { x: 1250, y: 200, label: "输出" });
    builder.connect("node-2", "material", "node-3", "prompt");
    builder.connect("node-3", "text", "node-4", "prompt");
    builder.connect("node-4", "result", "node-5", "context");
    builder.connect("node-5", "output", "node-6", "result");
    return {
      id: "template-image-enhance",
      name: "图片增强",
      description: "AI分析原图问题并生成增强版本，支持人工审核",
      category: "图片",
      icon: "",
      workflow: builder.build(),
      tags: ["图片", "增强", "修复", "AI"],
    };
  }

  /** 电商产品视频生成模板 */
  private _buildEcommerceVideoTemplate(): WorkflowTemplate {
    const builder = WorkflowBuilder.create("电商产品视频生成");

    // start
    builder.addNode("start", {}, { x: 50, y: 200, label: "开始" });
    // material_input
    builder.addNode("material_input", { materialType: "image" }, { x: 250, y: 200, label: "商品图片" });
    // llm - 商品分析
    builder.addNode("llm", {
      providerId: "qwen",
      modelId: "qwen-plus",
      systemPrompt: "你是一个电商文案专家，请分析商品图片并生成吸引人的产品描述和营销文案。输出格式：JSON {\"title\":\"标题\",\"desc\":\"描述\",\"keywords\":[]}"
    }, { x: 500, y: 100, label: "商品分析" });
    // llm - Prompt优化
    builder.addNode("llm", {
      providerId: "qwen",
      modelId: "qwen-plus",
      systemPrompt: "你是一个Prompt工程师，请将以下商品描述转化为高质量的AI视频生成Prompt，要求包含：镜头、运镜、风格、时长提示"
    }, { x: 500, y: 300, label: "Prompt优化" });
    // image_gen - 视觉素材
    builder.addNode("image_gen", {
      providerId: "agnes",
      modelId: "agnes-image-2.0-flash",
      size: "1024x1024"
    }, { x: 750, y: 100, label: "视觉素材生成" });
    // video_gen
    builder.addNode("video_gen", {
      providerId: "agnes",
      modelId: "agnes-video-v2.0",
      duration: 5,
      fps: 30
    }, { x: 750, y: 300, label: "视频生成" });
    // human_input
    builder.addNode("human_input", {
      inputKey: "approval",
      description: "请审核生成的视频，输入\"approve\"通过或提供修改意见"
    }, { x: 1000, y: 200, label: "人工审核" });
    // output
    builder.addNode("output", {}, { x: 1250, y: 200, label: "输出结果" });

    // 连接
    builder.connect("node-1", "task_id", "node-2", "url");
    builder.connect("node-2", "material", "node-3", "prompt");
    builder.connect("node-2", "material", "node-4", "prompt");
    builder.connect("node-3", "text", "node-5", "prompt");
    builder.connect("node-4", "text", "node-6", "prompt");
    builder.connect("node-5", "result", "node-6", "image");
    builder.connect("node-6", "result", "node-7", "context");
    builder.connect("node-7", "output", "node-8", "result");

    return {
      id: "template-ecommerce-video",
      name: "电商产品视频生成",
      description: "从商品图片自动生成产品宣传视频的完整流程",
      category: "电商",
      icon: "",
      workflow: builder.build(),
      tags: ["电商", "视频", "产品", "宣传"],
    };
  }

  /** 图片生成模板 */
  private _buildImageGenTemplate(): WorkflowTemplate {
    const builder = WorkflowBuilder.create("图片生成");
    builder.addNode("start", {}, { x: 50, y: 200, label: "开始" });
    builder.addNode("material_input", { materialType: "image" }, { x: 250, y: 200, label: "参考图" });
    builder.addNode("llm", { providerId: "qwen", modelId: "qwen-plus" }, { x: 500, y: 200, label: "Prompt优化" });
    builder.addNode("image_gen", { providerId: "agnes", modelId: "agnes-image-2.0-flash" }, { x: 750, y: 200, label: "图片生成" });
    builder.addNode("output", {}, { x: 1000, y: 200, label: "输出" });
    builder.connect("node-1", "task_id", "node-2", "url");
    builder.connect("node-2", "material", "node-3", "prompt");
    builder.connect("node-3", "text", "node-4", "prompt");
    builder.connect("node-4", "result", "node-5", "result");

    return {
      id: "template-image-gen",
      name: "图片生成",
      description: "参考图 + LLM优化Prompt  AI图片生成",
      category: "图片",
      icon: "",
      workflow: builder.build(),
      tags: ["图片", "生成", "AI"],
    };
  }

  /** 文本分析模板 */
  private _buildTextAnalysisTemplate(): WorkflowTemplate {
    const builder = WorkflowBuilder.create("文本分析");
    builder.addNode("start", {}, { x: 50, y: 200, label: "开始" });
    builder.addNode("constant", { text: "" }, { x: 250, y: 200, label: "输入文本" });
    builder.addNode("llm", { providerId: "qwen", modelId: "qwen-plus" }, { x: 500, y: 200, label: "LLM分析" });
    builder.addNode("output", {}, { x: 750, y: 200, label: "输出" });
    // node-2 (constant) has no inputs, skip connection
    builder.connect("node-2", "value", "node-3", "prompt");
    builder.connect("node-3", "text", "node-4", "result");

    return {
      id: "template-text-analysis",
      name: "文本分析",
      description: "输入文本，调用LLM进行分析/总结/翻译",
      category: "文本",
      icon: "",
      workflow: builder.build(),
      tags: ["文本", "分析", "LLM"],
    };
  }

  /** 注册模板 */
  register(template: WorkflowTemplate): void {
    this.templates.set(template.id, template);
  }

  /** 获取所有模板 */
  list(): WorkflowTemplate[] {
    return Array.from(this.templates.values());
  }

  /** 按 ID 获取 */
  get(id: string): WorkflowTemplate | null {
    return this.templates.get(id) ?? null;
  }

  /** 按分类过滤 */
  listByCategory(category: string): WorkflowTemplate[] {
    return this.list().filter((t) => t.category === category);
  }

  /** 按标签搜索 */
  searchByTag(tag: string): WorkflowTemplate[] {
    return this.list().filter((t) => t.tags.includes(tag));
  }

  /** 根据意图推荐模板 */
  recommendForIntent(intent: string): WorkflowTemplate | null {
    const lower = intent.toLowerCase();

    // 关键词匹配
    const scoreMap = new Map<string, number>();
    for (const t of this.templates.values()) {
      let score = 0;
      for (const tag of t.tags) {
        if (lower.includes(tag.toLowerCase())) score += 2;
      }
      if (lower.includes("视频") || lower.includes("video")) score += t.id.includes("video") ? 3 : 0;
      if (lower.includes("图片") || lower.includes("image")) score += t.id.includes("image") ? 3 : 0;
      if (lower.includes("电商") || lower.includes("商品")) score += t.id.includes("ecommerce") ? 3 : 0;
      if (score > 0) scoreMap.set(t.id, score);
    }

    if (scoreMap.size === 0) return null;
    let bestId = "";
    let bestScore = 0;
    for (const [id, score] of scoreMap) {
      if (score > bestScore) { bestScore = score; bestId = id; }
    }
    return this.templates.get(bestId) ?? null;
  }

  /** 加载模板创建工作流 */
  loadTemplate(id: string): Workflow | null {
    const t = this.templates.get(id);
    if (!t) return null;
    // 深拷贝避免共享引用
    return JSON.parse(JSON.stringify(t.workflow)) as Workflow;
  }
}
