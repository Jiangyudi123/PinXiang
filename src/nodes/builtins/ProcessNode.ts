import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * 文本处理节点
 * 接收文本输入，执行字符串操作（拼接、大写、截取等）
 */
export class ProcessNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "process",
    label: "文本处理",
    category: "Processing",
    inputs: [
      { id: "input_text", name: "输入文本", type: DataType.TEXT },
      { id: "suffix", name: "后缀", type: DataType.TEXT, optional: true },
    ],
    outputs: [
      { id: "output_text", name: "输出文本", type: DataType.TEXT },
      { id: "output_prompt", name: "输出Prompt", type: DataType.PROMPT },
    ],
    params: [
      {
        key: "operation",
        label: "操作",
        type: "select",
        default: "uppercase",
        options: [
          { label: "转大写", value: "uppercase" },
          { label: "转小写", value: "lowercase" },
          { label: "拼接后缀", value: "append" },
          { label: "保持原样", value: "identity" },
        ],
      },
    ],
    icon: "",
    description: "对输入文本执行转换操作",
  };

  constructor(instanceId: string) {
    super(instanceId, "process", ProcessNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const inputResult = ctx.inputs.get("input_text");
    if (!inputResult) {
      throw new Error(`ProcessNode "${this.instanceId}": missing required input "input_text"`);
    }

    const text = String(inputResult.value ?? "");
    const suffixResult = ctx.inputs.get("suffix");
    const suffix = suffixResult ? String(suffixResult.value ?? "") : "";

    const operation = String(
      this.definition.params.find((p) => p.key === "operation")?.default ?? "identity",
    );

    let result: string;
    switch (operation) {
      case "uppercase":
        result = text.toUpperCase();
        break;
      case "lowercase":
        result = text.toLowerCase();
        break;
      case "append":
        result = suffix ? `${text}${suffix}` : text;
        break;
      default:
        result = text;
    }

    const results = new Map<string, NodeResult>();
    results.set("output_text", {
      portId: "output_text",
      type: DataType.TEXT,
      value: result,
    });
    results.set("output_prompt", {
      portId: "output_prompt",
      type: DataType.PROMPT,
      value: result,
      metadata: { operation, originalText: text },
    });
    return results;
  }
}
