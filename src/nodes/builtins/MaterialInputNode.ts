import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import type { MaterialEntry } from '../../types/workflow-context.ts';

/**
 * MaterialInputNode — 素材输入节点
 * 
 * 接收用户上传的素材（图片/视频），存储到 WorkflowContext
 * 
 * 参数（节点自带）:
 *   - materialUrl: 素材 URL（dataUrl 或 http 链接，来自前端上传/粘贴）
 *   - materialName: 素材名称
 *   - materialType: image | video
 * 
 * 端口:
 *   输入: url (TEXT, optional) — 上游提供素材 URL 时覆盖 params.materialUrl
 *   输出: material (RESULT) — 素材条目
 *         url (TEXT) — 素材 URL
 *         params (PARAMS) — 透传 { url }，供视频/图像生成节点的参考图端口使用
 */
export class MaterialInputNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: "material_input",
    label: "素材输入",
    category: "Input",
    inputs: [
      { id: "url", name: "素材URL", type: DataType.TEXT, optional: true, description: "上游提供的素材URL，优先于节点参数" },
    ],
    outputs: [
      { id: "material", name: "素材数据", type: DataType.RESULT },
      { id: "params", name: "参考图", type: DataType.PARAMS },
    ],
    params: [
      { key: "materialUrl", label: "素材URL", type: "string", default: "", description: "图片/视频文件地址（前端上传后自动填充）" },
      { key: "materialName", label: "素材名称", type: "string", default: "" },
      { key: "materialType", label: "素材类型", type: "select", default: "image", options: [
        { label: "图片", value: "image" },
        { label: "视频", value: "video" },
      ]},
    ],
    icon: "",
    description: "接收素材输入，存储到工作流上下文，输出可连接生成节点的参考图端口",
    version: 2,
    minVersion: 1,
    metadata: { category: "input" },
  };

  constructor(instanceId: string) {
    super(instanceId, "material_input", MaterialInputNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // URL 优先级：连线输入 > 节点参数（前端上传的 dataUrl）
    const inputUrl = ctx.inputs.get("url");
    const paramUrl = String(this.params.materialUrl ?? "");
    let url = inputUrl ? String(inputUrl.value ?? "") : paramUrl;
    if (!url) throw new Error("MaterialInputNode: 缺少素材 URL（请上传图片或通过连线传入）");

    // bug1 修复：asset 上传返回的是相对 URL（/api/assets/:id/file），
    // 但下游 AgnesProvider._toImageRefAsync 只认 http(s):// 开头的远程 URL 才走 fetch，
    // 相对路径会走本地文件分支（existsSync 失败）→ 原样透传 → Agnes 拿相对路径当 base64 → 400。
    // 这里把 asset 相对 URL 补成绝对 URL（本地默认 127.0.0.1:4000，可用 API_BASE 覆盖）。
    if (url.startsWith("/api/assets/") && !url.startsWith("http")) {
      const base = process.env.API_BASE || "http://127.0.0.1:4000";
      url = base + url;
      // 同步回 params，避免下游节点读到旧的相对 URL
      this.params.materialUrl = url;
    }

    const name = (String(this.params.materialName ?? "") || url.split("/").pop()) ?? "素材";
    const materialType = String(this.params.materialType ?? "image");

    // 存储到 WorkflowContext
    const entry = ctx.context.addMaterial({
      type: materialType === "video" ? DataType.VIDEO : DataType.IMAGE,
      name,
      url,
      metadata: { nodeType: this.nodeType },
    });

    const results = new Map<string, NodeResult>();
    results.set("material", {
      portId: "material",
      type: DataType.RESULT,
      value: entry,
      metadata: { materialId: entry.id },
    });
    // 输出 params 端口：{ url, image: url, materialType } 可连接到生成节点的参考图/params 输入
    results.set("params", {
      portId: "params",
      type: DataType.PARAMS,
      value: { url, image: url, materialType },
      metadata: { materialId: entry.id },
    });
    return results;
  }
}
