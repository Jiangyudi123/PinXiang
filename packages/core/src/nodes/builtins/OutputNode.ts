import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * 输出节点
 * 接收任意输入，作为工作流的最终输出端点
 */
export class OutputNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "output",
    label: "输出",
    category: "Output",
    inputs: [
      { id: "result", name: "结果", type: DataType.RESULT },
    ],
    outputs: [],
    params: [
      {
        key: "label",
        label: "标签",
        type: "string",
        default: "最终结果",
        description: "输出结果的显示名称",
      },
    ],
    icon: "",
    description: "工作流最终输出端点，标记结果收集位置",
  };

  constructor(instanceId: string) {
    super(instanceId, "output", OutputNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // OutputNode 不产生新输出，只消费输入并记录到历史
    const inputResult = ctx.inputs.get("result");
    if (inputResult) {
      ctx.context.history.push({
        nodeId: this.instanceId,
        timestamp: Date.now(),
        results: [inputResult],
      });
    }
    return new Map();
  }
}
