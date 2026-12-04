import { BaseNode } from "../BaseNode.ts";
import { DataType } from "../../types/data-types.ts";
import type { NodeResult } from "../../types/execution-types.ts";
import type { NodeDefinition } from "../../types/workflow-types.ts";
import type { NodeExecutionContext } from "../BaseNode.ts";

/**
 * ParamsNode — 生成参数透传节点
 * 
 * 接收前端配置的参数（尺寸/质量/Seed等），透传到下游模型节点
 */
export class ParamsNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "params",
    label: "生成参数",
    category: "Input",
    inputs: [
      { id: "params", name: "参数", type: DataType.PARAMS, optional: true },
    ],
    outputs: [
      { id: "params", name: "参数", type: DataType.PARAMS },
      { id: "merged_params", name: "合并参数", type: DataType.PARAMS, optional: true },
      { id: "model_config", name: "模型配置", type: DataType.MODEL_CONFIG, optional: true },
    ],
    params: [
      { key: "width", label: "宽度", type: "number", default: 1024 },
      { key: "height", label: "高度", type: "number", default: 1024 },
      { key: "aspectRatio", label: "比例", type: "select", default: "1:1", options: [
        { label: "1:1", value: "1:1" }, { label: "16:9", value: "16:9" },
        { label: "9:16", value: "9:16" }, { label: "4:3", value: "4:3" },
        { label: "3:4", value: "3:4" }, { label: "21:9", value: "21:9" },
      ]},
      { key: "quality", label: "质量", type: "select", default: "1K", options: [
        { label: "1K", value: "1K" }, { label: "2K", value: "2K" },
        { label: "4K", value: "4K" },
      ]},
      { key: "seed", label: "随机种子", type: "number", default: -1 },
      { key: "steps", label: "步数", type: "number", default: 30 },
    ],
    icon: "",
    description: "设置图片/视频的生成参数，透传到模型节点",
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, "params", ParamsNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const incomingParams = ctx.inputs.get("params");
    const nodeParams = ctx.params as Record<string, unknown>;

    const merged: Record<string, unknown> = {
      ...(incomingParams ? (typeof incomingParams.value === "object" ? incomingParams.value : {}) : {}),
      ...nodeParams,
    };

    const results = new Map<string, NodeResult>();
    results.set("params", { portId: "params", type: DataType.PARAMS, value: merged, metadata: {} });
    results.set("merged_params", { portId: "merged_params", type: DataType.PARAMS, value: merged, metadata: {} });
    results.set("model_config", { portId: "model_config", type: DataType.MODEL_CONFIG, value: merged, metadata: {} });

    return results;
  }
}