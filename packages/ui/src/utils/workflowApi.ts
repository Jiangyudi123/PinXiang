/**
 * 工作流 服务端 ↔ 画布 数据转换 + 拉取
 * ------------------------------------------------------------------
 * 背景（1.6.0 缺陷）：界面只在启动时抓一次 GET /api/workflows 的列表快照，
 * 「加载工作流」直接用快照里的 data → 服务端改过参数（如 platform: 亚马逊）后，
 * 画布仍按旧快照渲染「美客多」；同理接口新建的工作流要重启才出现。
 * 现在统一走这里的映射 + 按 id 重新拉取，加载/刷新都拿最新值。
 */
import { nodeDefinitions, NODE_LABELS } from "../app/nodeRegistry.tsx";
import { CANONICAL_PORTS_BY_TYPE } from "../nodes/NodeBase";

export interface UiWorkflowNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: any;
}

export interface UiWorkflow {
  id: string;
  name: string;
  version?: any;
  updatedAt: string;
  nodeCount: number;
  data: { nodes: UiWorkflowNode[]; edges: any[] };
}

/** updatedAt 服务端存的是毫秒时间戳，列表要展示可读时间 */
function formatUpdatedAt(v: unknown): string {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) {
    return new Date(v).toLocaleString("zh-CN");
  }
  if (typeof v === "string" && v.trim()) return v;
  return "刚刚";
}

/** 服务端单条工作流（GET /api/workflows/:id）→ 画布可用的 { id,name,data:{nodes,edges} } */
export function mapServerWorkflow(wf: any): UiWorkflow {
  const rawNodes: any[] = Array.isArray(wf?.nodes) ? wf.nodes : [];
  const nodes: UiWorkflowNode[] = rawNodes.map((n: any) => {
    const type = String(n?.nodeType ?? n?.type ?? "start");
    const def: any = (nodeDefinitions as any)[type] || { inputs: [], outputs: [], params: {} };
    const label = (NODE_LABELS as any)[type] || type;
    return {
      id: String(n?.nodeId ?? n?.id ?? ""),
      type,
      position: { x: Number(n?.x ?? 0) || 0, y: Number(n?.y ?? 0) || 0 },
      data: {
        label,
        nodeType: type, // NodeBase 兜底端口用（渲染层再注入真实 id 前缀）
        // 按 nodeType 回填端口定义，保证加载后节点仍可连线
        inputs: def.inputs,
        outputs: def.outputs,
        params: { ...(def.params || {}), ...(n?.params || {}) },
      },
    };
  });

  const nodeIds = new Set(nodes.map((n) => n.id));
  const rawConns: any[] = Array.isArray(wf?.connections) ? wf.connections : (Array.isArray(wf?.edges) ? wf.edges : []);
  const edges = rawConns
    .filter((c: any) => {
      const srcOk = !c.fromNodeId || nodeIds.has(String(c.fromNodeId));
      const tgtOk = !c.toNodeId || nodeIds.has(String(c.toNodeId));
      if (!srcOk || !tgtOk) {
        console.warn(`[loadWorkflow] 跳过断连: ${c.id} ${c.fromNodeId}.${c.fromPortId}->${c.toNodeId}.${c.toPortId}（节点不存在）`);
        return false;
      }
      // 端口存在性（按各节点类型的标准端口表校验，避免 ReactFlow 找不到 handle）
      const srcType = rawNodes.find((n: any) => (n?.nodeId ?? n?.id) === c.fromNodeId)?.nodeType;
      const tgtType = rawNodes.find((n: any) => (n?.nodeId ?? n?.id) === c.toNodeId)?.nodeType;
      const srcOut = (CANONICAL_PORTS_BY_TYPE as any)[srcType]?.outputs;
      const tgtIn = (CANONICAL_PORTS_BY_TYPE as any)[tgtType]?.inputs;
      if (c.fromPortId && srcType && srcOut && !srcOut.some((pt: any) => pt.name === c.fromPortId)) {
        console.warn(`[loadWorkflow] 跳过断连: ${c.id} 源 ${c.fromNodeId}(${srcType}) 无输出端口 ${c.fromPortId}`);
        return false;
      }
      if (c.toPortId && tgtType && tgtIn && !tgtIn.some((pt: any) => pt.name === c.toPortId)) {
        console.warn(`[loadWorkflow] 跳过断连: ${c.id} 目标 ${c.toNodeId}(${tgtType}) 无输入端口 ${c.toPortId}`);
        return false;
      }
      return true;
    })
    .map((c: any) => ({
      id: c.id || `conn-${c.fromNodeId}-${c.fromPortId}-${c.toNodeId}-${c.toPortId}`,
      source: c.fromNodeId,
      target: c.toNodeId,
      // ReactFlow edge.handle 引用节点上的 Handle id（完整 id：nodeId-dir-port），
      // 纯端口名无法定位到具体节点上的端口，必须带完整 handle id。
      sourceHandle: c.fromPortId ? `${c.fromNodeId}-out-${c.fromPortId}` : undefined,
      targetHandle: c.toPortId ? `${c.toNodeId}-in-${c.toPortId}` : undefined,
      type: "smoothbezier",
      style: { stroke: "#58a6ff", strokeWidth: 2 },
      markerEnd: { type: "arrowclosed" as any, color: "#58a6ff" },
    }));

  return {
    id: String(wf?.id ?? ""),
    name: wf?.name || "未命名工作流",
    version: wf?.version,
    updatedAt: formatUpdatedAt(wf?.updatedAt),
    nodeCount: nodes.length,
    data: { nodes, edges },
  };
}

/** 拉取工作流列表（每次都打服务端，不复用启动时的内存快照） */
export async function fetchWorkflowList(): Promise<UiWorkflow[]> {
  const res = await fetch("/api/workflows");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list)) return [];
  return list.map(mapServerWorkflow);
}

/** 按 id 拉取单条最新工作流；失败返回 null（调用方自行回退缓存） */
export async function fetchWorkflowById(id: string): Promise<UiWorkflow | null> {
  const res = await fetch(`/api/workflows/${encodeURIComponent(id)}`);
  if (!res.ok) return null;
  const wf = await res.json();
  if (!wf || typeof wf !== "object") return null;
  return mapServerWorkflow(wf);
}
