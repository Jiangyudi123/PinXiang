import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { IApiProvider } from '../../providers/types.ts';
import { WorkflowBuilder } from '../../engine/WorkflowBuilder.ts';

/**
 * PlannerNode — AI 任务规划节点
 *
 * 输入：user_goal (TEXT) — 自然语言需求描述
 * 输出：workflow_plan (RESULT) — 标准 Workflow JSON
 *
 * 能力：
 * 1. 调用 LLM 生成工作流规划
 * 2. 解析规划并构建 Workflow
 * 3. 支持节点选择：LLMNode、AgnesImageNode、AgnesVideoNode、HumanInputNode、OutputNode
 *
 * 使用示例：
 *   输入：生成一个跨境电商产品宣传视频
 *   输出：{ id, name, nodes: [...], connections: [...] }
 */
export class PlannerNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "planner",
    label: "AI 任务规划",
    category: "Processing",
    inputs: [
      { id: "goal", name: "需求描述", type: DataType.TEXT, description: "自然语言需求，如'生成一个产品宣传视频'" },
      { id: "context", name: "上下文", type: DataType.TEXT, optional: true },
      { id: "params", name: "参数", type: DataType.PARAMS, optional: true },
    ],
    outputs: [
      { id: "workflow", name: "工作流", type: DataType.RESULT },
      { id: "plan_json", name: "规划JSON", type: DataType.JSON },
      { id: "text", name: "规划文本", type: DataType.TEXT },
    ],
    params: [
      { key: "providerId", label: "Provider", type: "select", default: "qwen", options: [
        { label: "Qwen", value: "qwen" },
        { label: "自动选择", value: "auto" },
      ]},
      { key: "modelId", label: "模型", type: "select", default: "qwen-plus", options: [
        { label: "qwen-plus", value: "qwen-plus" },
        { label: "qwen-turbo", value: "qwen-turbo" },
        { label: "qwen-max", value: "qwen-max" },
      ]},
      { key: "temperature", label: "Temperature", type: "number", default: 0.3 },
      { key: "maxTokens", label: "Max Tokens", type: "number", default: 4000 },
      { key: "maxRetries", label: "最大重试", type: "number", default: 2 },
    ],
    icon: "",
    description: "调用 LLM 分析需求，自动生成可执行的工作流规划",
    version: 2,
    metadata: { category: "planner" },
  };

  /** 预定义的 prompt 模板，用于引导 LLM 输出标准工作流规划 */
  private static readonly SYSTEM_PROMPT = `你是一个 AI 工作流规划专家。用户会给你一个自然语言需求，你需要将其转换为一个结构化的工作流规划。

可用节点类型：
- start: 开始节点，输出 task_id
- material_input: 素材输入（图片/视频），存储到上下文
- llm: LLM 文本生成（分析/优化 prompt）
- image_gen: 图像生成
- video_gen: 视频生成
- human_input: 人工审核/输入
- output: 最终输出
工作流规划格式（JSON）：
{
  "name": "工作流名称",
  "nodes": [
    {"type": "节点类型", "params": {...}, "label": "显示名称"}
  ],
  "connections": [
    {"from": 0, "fromPort": "port_id", "to": 1, "toPort": "port_id"}
  ]
}

要求：
1. 只输出合法 JSON，不要有其他内容
2. 确保连接合理，形成从 start 到 output 的完整流程
3. 根据需求选择合适的节点类型`;

  constructor(instanceId: string) {
    super(instanceId, "planner", PlannerNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const goalResult = ctx.inputs.get("goal");
    if (!goalResult) throw new Error(`PlannerNode: missing required input "goal"`);

    const goal = String(goalResult.value ?? "");
    const contextResult = ctx.inputs.get("context");
    const context = contextResult ? String(contextResult.value ?? "") : "";

    const providerId = String(ctx.params.providerId ?? "qwen");
    const modelId = String(ctx.params.modelId ?? "qwen-plus");
    const temperature = Number(ctx.params.temperature ?? 0.3);
    const maxTokens = Number(ctx.params.maxTokens ?? 4000);
    const maxRetries = Number(ctx.params.maxRetries ?? 2);

    // 获取 Provider（支持 auto 模式）
    const providerReg = ProviderRegistry.getInstance();
    let provider: IApiProvider | undefined;

    if (providerId === "auto") {
      const candidates = providerReg.list().filter(p => p.providerId === "qwen" || p.providerId === "agnes");
      if (candidates.length === 0) {
        throw new Error("PlannerNode: 没有可用的 LLM Provider（请配置 API Key）");
      }
      provider = candidates[0];
    } else {
      provider = providerReg.get(providerId);
      if (!provider) {
        throw new Error(`PlannerNode: Provider "${providerId}" not found. 支持: ${providerReg.list().map(p => p.providerId).join(", ")}`);
      }
    }
    if (!provider) throw new Error(`PlannerNode: Provider "${providerId}" not available`);

    // 构建完整 prompt
    const fullPrompt = context
      ? `需求：${goal}\n\n上下文：${context}`
      : `需求：${goal}`;

    const modelConfig = { modelId, provider: providerId, temperature, maxTokens, systemPrompt: PlannerNode.SYSTEM_PROMPT };

    // 执行 with retry
    let lastError: string | undefined;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const result = await provider.execute(
          { prompt: fullPrompt, modelConfig },
          { timeoutMs: 120000 },
        );

        if (result.success && result.result) {
          const rawText = String((result.result.output as { value?: string })?.value ?? "");

          // 尝试解析 JSON
          let parsed: Record<string, unknown> | null = null;
          try {
            // 提取 JSON 块（处理 LLM 可能输出 markdown 代码块的情况）
            const jsonMatch = rawText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              parsed = JSON.parse(jsonMatch[0]);
            }
          } catch {
            // ignore parse errors
          }

          if (parsed && parsed.nodes && Array.isArray(parsed.nodes)) {
            // 成功解析为工作流规划
            const workflow = WorkflowBuilder.fromPlan(parsed as { nodes: any[], connections: any[] });

            const nodeResults = new Map<string, NodeResult>();
            nodeResults.set("workflow", {
              portId: "workflow",
              type: DataType.RESULT,
              value: workflow,
              metadata: { planSource: providerId, modelId, tokens: rawText.length },
            });
            nodeResults.set("plan_json", {
              portId: "plan_json",
              type: DataType.JSON,
              value: parsed,
              metadata: { provider: providerId, modelId },
            });
            nodeResults.set("text", {
              portId: "text",
              type: DataType.TEXT,
              value: rawText,
              metadata: { provider: providerId, modelId, tokens: rawText.length },
            });
            return nodeResults;
          }

          // 无法解析为 JSON，返回原始文本
          const nodeResults = new Map<string, NodeResult>();
          nodeResults.set("text", {
            portId: "text",
            type: DataType.TEXT,
            value: rawText,
            metadata: { provider: providerId, modelId },
          });
          nodeResults.set("plan_json", {
            portId: "plan_json",
            type: DataType.JSON,
            value: { raw: rawText, parsed: false },
          });
          nodeResults.set("workflow", {
            portId: "workflow",
            type: DataType.RESULT,
            value: null,
            metadata: { error: "Failed to parse workflow plan" },
          });
          return nodeResults;
        }

        throw new Error(result.error ?? "API returned no result");
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (attempt < maxRetries) await this._delay(1000 * attempt);
      }
    }

    throw new Error(`PlannerNode: 所有重试失败，最后错误 ${lastError}`);
  }

  private _delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
