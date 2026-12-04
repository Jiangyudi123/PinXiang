import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * 常量节点
 * 用于在测试和调试中提供固定输出值
 */
export class ConstantNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "constant",
    label: "常量",
    category: "Input",
    inputs: [],
    outputs: [
      { id: "value", name: "输出", type: DataType.TEXT, description: "常量值" },
    ],
    params: [
      {
        key: "text",
        label: "文本值",
        type: "textarea",
        default: "",
        required: true,
        description: "此节点输出的固定文本内容",
      },
      {
        key: "dataType",
        label: "数据类型",
        type: "select",
        default: "text",
        options: [
          { label: "文本", value: "text" },
          { label: "数字", value: "number" },
          { label: "JSON", value: "json" },
        ],
        description: "输出的数据类型",
      },
    ],
    icon: "",
    description: "输出固定值，用于测试或作为常量来源",
  };

  constructor(instanceId: string) {
    super(instanceId, "constant", ConstantNode.DEFINITION);
  }

  override async execute(_ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // 优先使用运行时参数，回退到定义默认值
    const textParam = this.params.text ?? this.definition.params.find((p) => p.key === "text")?.default;
    const text = String(textParam ?? "");
    const dataTypeParam = this.params.dataType ?? this.definition.params.find((p) => p.key === "dataType")?.default;

    let value: unknown = text;
    let type = DataType.TEXT;

    if (dataTypeParam === "number") {
      type = DataType.NUMBER;
      value = Number(text) || 0;
    } else if (dataTypeParam === "json") {
      type = DataType.JSON;
      try {
        value = JSON.parse(text);
      } catch {
        value = { raw: text };
      }
    }

    const results = new Map<string, NodeResult>();
    results.set("value", {
      portId: "value",
      type,
      value,
    });
    return results;
  }
}
