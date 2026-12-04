import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * 开始节点
 * 无输入，输出工作流启动信号（task_id）
 */
export class StartNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "start",
    label: "开始",
    category: "Input",
    inputs: [],
    outputs: [
      { id: "task_id", name: "任务ID", type: DataType.TASK_ID, description: "本次工作流执行的唯一任务ID" },
    ],
    params: [],
    icon: "",
    description: "启动工作流，输出生成的任务 ID",
  };

  constructor(instanceId: string) {
    super(instanceId, "start", StartNode.DEFINITION);
  }

  override async execute(_ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const taskId = crypto.randomUUID();
    const results = new Map<string, NodeResult>();
    results.set("task_id", {
      portId: "task_id",
      type: DataType.TASK_ID,
      value: taskId,
      metadata: { generatedAt: Date.now() },
    });
    return results;
  }
}
