import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import type { WorkflowContext } from '../../types/workflow-context.ts';

/**
 * HumanInputNode — 人工输入节点
 * 
 * 工作流暂停于此，等待外部系统提供用户输入后继续执行。
 */
export class HumanInputNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "human_input",
    label: "人工输入",
    category: "Processing",
    inputs: [
      { id: "context", name: "上下文", type: DataType.RESULT, optional: true },
    ],
    outputs: [
      { id: "output", name: "输出", type: DataType.RESULT },
      { id: "paused", name: "已暂停", type: DataType.BOOLEAN },
    ],
    params: [
      { key: "inputKey", label: "输入键名", type: "string", default: "user_input", required: true },
      { key: "description", label: "提示语", type: "string", default: "请输入您的修改意见" },
      { key: "timeoutMs", label: "超时", type: "number", default: 300000 },
      { key: "autoApprove", label: "自动通过", type: "boolean", default: false },
    ],
    icon: "",
    description: "暂停工作流，等待用户输入后继续",
  };

  static readonly WORKFLOW_PAUSED = "WORKFLOW_PAUSED";

  constructor(instanceId: string) {
    super(instanceId, "human_input", HumanInputNode.DEFINITION);
  }

  override async execute(context: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // 优先从 context.params 读取（测试/外部覆盖），其次从定义默认值读取
    const defParam = this.definition.params;
    const inputKey = String(
      (context.params.inputKey as string | undefined) ??
      defParam.find((p) => p.key === "inputKey")?.default ?? "user_input",
    );
    const description = String(
      (context.params.description as string | undefined) ??
      defParam.find((p) => p.key === "description")?.default ?? "请输入您的修改意见",
    );
    const timeoutMs = Number(
      (context.params.timeoutMs as number | undefined) ??
      defParam.find((p) => p.key === "timeoutMs")?.default ?? 300000,
    );
    // autoApprove: 无人值守模式（AI 任务模式默认启用），直接自动通过不暂停
    const autoApprove = Boolean(
      (context.params.autoApprove as boolean | undefined) ??
      defParam.find((p) => p.key === "autoApprove")?.default ?? false,
    );

    const pendingValue = context.context.pendingInputs.get(inputKey);

    if (pendingValue !== undefined && pendingValue !== null) {
      context.context.pendingInputs.delete(inputKey);
      const results = new Map<string, NodeResult>();
      results.set("output", {
        portId: "output",
        type: DataType.RESULT,
        value: pendingValue,
        metadata: { inputKey, description, source: "user_input" },
      });
      results.set("paused", { portId: "paused", type: DataType.BOOLEAN, value: false });
      return results;
    }

    if (autoApprove) {
      // 自动通过：不暂停工作流，返回默认批准值
      const results = new Map<string, NodeResult>();
      results.set("output", {
        portId: "output",
        type: DataType.RESULT,
        value: "auto-approved",
        metadata: { inputKey, description, source: "auto_approve", autoApproved: true },
      });
      results.set("paused", { portId: "paused", type: DataType.BOOLEAN, value: false });
      return results;
    }

    const pauseInfo = { nodeId: this.instanceId, inputKey, description, timeoutMs, timestamp: Date.now() };
    const error = new Error(HumanInputNode.WORKFLOW_PAUSED) as Error & { pauseInfo: typeof pauseInfo };
    error.pauseInfo = pauseInfo;
    throw error;
  }

  static resolvePause(context: WorkflowContext, inputKey: string, value: unknown): void {
    context.pendingInputs.set(inputKey, value);
  }
}
