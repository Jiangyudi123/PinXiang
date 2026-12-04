import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * Prompt 合成节点
 * 将多个输入拼接成一个完整的 Prompt
 */
export class PromptNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "prompt",
    label: "Prompt合成",
    category: "Processing",
    inputs: [
      { id: "subject", name: "主体", type: DataType.TEXT, optional: true },
      { id: "style", name: "风格", type: DataType.TEXT, optional: true },
      { id: "environment", name: "环境", type: DataType.TEXT, optional: true },
      { id: "extra", name: "补充", type: DataType.TEXT, optional: true },
    ],
    outputs: [
      { id: "prompt", name: "Prompt", type: DataType.PROMPT },
      { id: "prompt_text", name: "Prompt文本", type: DataType.TEXT },
    ],
    params: [
      { key: "text", label: "提示词文本", type: "textarea", default: "", description: "直接输入提示词文本，优先于模板模式" },
      {
        key: "separator",
        label: "分隔符",
        type: "string",
        default: ", ",
        description: "各部分的连接符",
      },
      {
        key: "template",
        label: "模板模式",
        type: "select",
        default: "comma",
        options: [
          { label: "逗号分隔", value: "comma" },
          { label: "换行分隔", value: "newline" },
          { label: "自定义模板", value: "template" },
        ],
      },
      {
        key: "customTemplate",
        label: "自定义模板",
        type: "textarea",
        default: "{subject}，{style}，{environment}",
        required: false,
        description: "使用 {key} 占位符引用输入端口",
      },
    ],
    icon: "",
    description: "将多个输入文本合成为一个完整 Prompt",
  };

  constructor(instanceId: string) {
    super(instanceId, "prompt", PromptNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const templateMode = String(
      this.definition.params.find((p) => p.key === "template")?.default ?? "comma",
    );
    const customTemplate = String(
      this.definition.params.find((p) => p.key === "customTemplate")?.default ?? "",
    );
    const separator = String(
      this.definition.params.find((p) => p.key === "separator")?.default ?? ", ",
    );

    const parts: Record<string, string> = {};
    for (const [key] of this.inputs) {
      const result = ctx.inputs.get(key);
      parts[key] = result ? String(result.value ?? "") : "";
    }

    const nodeParams = ctx.params as Record<string, unknown>;
    const directText = String((nodeParams as any).text ?? "");
    let result: string;
    if (directText) {
      result = directText;
    } else if (templateMode === "template" && customTemplate) {
      result = customTemplate.replace(/\{(\w+)\}/g, (_, key: string) => parts[key] ?? "");
    } else if (templateMode === "newline") {
      result = Object.values(parts).filter(Boolean).join("\n");
    } else {
      result = Object.values(parts).filter(Boolean).join(separator);
    }

    const results = new Map<string, NodeResult>();
    results.set("prompt", {
      portId: "prompt",
      type: DataType.PROMPT,
      value: result,
      metadata: { parts, templateMode },
    });
    results.set("prompt_text", {
      portId: "prompt_text",
      type: DataType.TEXT,
      value: result,
    });
    return results;
  }
}
