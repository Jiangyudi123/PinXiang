import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * 条件分支节点
 * 根据布尔输入决定走哪个输出分支
 */
export class BranchNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "branch",
    label: "条件分支",
    category: "Processing",
    inputs: [
      { id: "condition", name: "条件", type: DataType.BOOLEAN },
      { id: "value", name: "值", type: DataType.RESULT, optional: true },
    ],
    outputs: [
      { id: "true_path", name: "True", type: DataType.RESULT },
      { id: "false_path", name: "False", type: DataType.RESULT },
    ],
    params: [],
    icon: "",
    description: "根据布尔条件路由到不同输出分支",
  };

  constructor(instanceId: string) {
    super(instanceId, "branch", BranchNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const conditionResult = ctx.inputs.get("condition");
    if (!conditionResult) {
      throw new Error(`BranchNode "${this.instanceId}": missing required input "condition"`);
    }

    const valueResult = ctx.inputs.get("value");
    const condition = Boolean(conditionResult.value);
    const results = new Map<string, NodeResult>();

    if (condition && valueResult) {
      results.set("true_path", valueResult);
    } else if (!condition && valueResult) {
      results.set("false_path", valueResult);
    }

    return results;
  }
}
