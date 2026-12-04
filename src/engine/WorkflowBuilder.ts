import { DataType } from '../types/data-types.ts';
import type { NodeDefinition, NodeInstance, Connection, Workflow } from '../types/workflow-types.ts';

/**
 * WorkflowBuilder — 根据规划自动生成可执行 Workflow
 * 
 * 用途：
 * - PlannerNode 输出自然语言计划  转换为 Workflow JSON
 * - UI 拖拽创建  序列化保存
 * - 导入导出  兼容不同 schema 版本
 */
export class WorkflowBuilder {
  private nodes: NodeInstance[] = [];
  private connections: Connection[] = [];
  private nodeIdCounter = 0;
  private connectionIdCounter = 0;

  /** 创建新 builder */
  static create(name: string = "未命名工作流"): WorkflowBuilder {
    return new WorkflowBuilder(name);
  }

  private constructor(private name: string) {}

  /** 添加节点 */
  addNode(
    nodeType: string,
    params: Record<string, unknown> = {},
    options: { x?: number; y?: number; label?: string } = {},
  ): this {
    this.nodeIdCounter++;
    const nodeId = `node-${this.nodeIdCounter}`;
    this.nodes.push({
      nodeId,
      nodeType,
      x: options.x ?? 50 + (this.nodes.length % 3) * 280,
      y: options.y ?? 200 + Math.floor(this.nodes.length / 3) * 100,
      params,
    });
    return this;
  }

  /** 连接两个端口 */
  connect(
    fromNodeId: string,
    fromPortId: string,
    toNodeId: string,
    toPortId: string,
  ): this {
    this.connectionIdCounter++;
    this.connections.push({
      id: `conn-${this.connectionIdCounter}`,
      fromNodeId,
      fromPortId,
      toNodeId,
      toPortId,
    });
    return this;
  }

  /** 构建完整 Workflow */
  build(): Workflow {
    const now = Date.now();
    return {
      id: crypto.randomUUID(),
      name: this.name,
      version: 1,
      nodes: this.nodes,
      connections: this.connections,
      createdAt: now,
      updatedAt: now,
    };
  }

  /** 从规划 JSON 构建 */
  static fromPlan(plan: Record<string, unknown>): Workflow {
    const builder = WorkflowBuilder.create(String(plan.name ?? "AI生成工作流"));

    const nodes = (plan.nodes as Array<{type: string; params?: Record<string,unknown>; label?: string}>) ?? [];
    nodes.forEach((n, i) => {
      builder.addNode(n.type, n.params ?? {}, { x: 50 + i * 260, y: 200, label: n.label });
    });

    const nodeIds = nodes.map((_, i) => `node-${i + 1}`);
    const connections = (plan.connections as Array<{from: number; fromPort: string; to: number; toPort: string}>) ?? [];
    connections.forEach((c) => {
      builder.connect(nodeIds[c.from], c.fromPort, nodeIds[c.to], c.toPort);
    });

    return builder.build();
  }

  /** 从自然语言计划构建常见模式 */
  static fromIntent(intent: string): Workflow {
    const lower = intent.toLowerCase();
    const builder = WorkflowBuilder.create("AI生成工作流");

    // 默认节点 ID
    const startId = "start";
    const materialId = "material";
    const llmId = "llm";
    const imageId = "image-gen";
    const videoId = "video-gen";
    const humanId = "human-review";
    const outputId = "output";

    // 添加节点
    builder.addNode("start", {}, { x: 50, y: 200, label: "开始" });
    builder.addNode("material_input", { materialType: "image" }, { x: 250, y: 200, label: "素材输入" });

    const isVideo = lower.includes("视频") || lower.includes("video");
    const isImage = lower.includes("图片") || lower.includes("image") || lower.includes("photo");
    const hasLLM = lower.includes("分析") || lower.includes("生成") || lower.includes("prompt") || lower.includes("创作");

    if (hasLLM) {
      builder.addNode("llm", { providerId: "qwen", modelId: "qwen-plus" }, { x: 510, y: 200, label: "LLM分析" });
    }

    if (isImage && !isVideo) {
      builder.addNode("image_gen", { providerId: "agnes", modelId: "agnes-image-2.0-flash", size: "1024x1024" }, { x: 770, y: 100, label: "图片生成" });
    }
    if (isVideo) {
      builder.addNode("video_gen", { providerId: "agnes", modelId: "agnes-video-v2.0", duration: 5 }, { x: 770, y: 300, label: "视频生成" });
    }

    builder.addNode("human_input", { inputKey: "approval", description: "请审核生成的内容" }, { x: 1030, y: 200, label: "人工审核" });
    builder.addNode("output", {}, { x: 1290, y: 200, label: "输出" });

    // 连接
    builder.connect(startId, "task_id", materialId, "url");
    builder.connect(materialId, "url", llmId, "prompt");
    builder.connect(materialId, "url", imageId, "image");
    builder.connect(materialId, "url", videoId, "image");
    if (hasLLM) {
      builder.connect(llmId, "text", imageId, "prompt");
      builder.connect(llmId, "text", videoId, "prompt");
    }
    if (isImage && isVideo) {
      builder.connect(imageId, "result", videoId, "image");
    }
    if (!isImage && isVideo) {
      builder.connect(videoId, "result", humanId, "context");
    }
    if (isImage && !isVideo) {
      builder.connect(imageId, "result", humanId, "context");
    }
    builder.connect(humanId, "output", outputId, "result");

    return builder.build();
  }
}
