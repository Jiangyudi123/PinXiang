import React from "react";
import {
  EdgeLabelRenderer,
  EdgeProps,
  Position,
} from "reactflow";
import { getDataTypeColor } from "../utils/datatype-colors";

// handle id 完整格式：`${nodeId}-in-${portId}` / `${nodeId}-out-${portId}`
// 节点 data.inputs/outputs 端口定义：{ name, dataType }
// 通过 edge data（或 handle id 末段）反查端口 dataType 决定连线颜色/粗细
const PORTS: Record<string, Record<string, string>> = {
  start: { task_id: "TASK_ID" },
  material_input: { material: "RESULT", url: "TEXT", params: "PARAMS" },
  prompt: { prompt: "PROMPT", prompt_text: "TEXT" },
  image_model: {
    model_config: "MODEL_CONFIG",
    prompt: "PROMPT",
    image: "IMAGE",
    params: "PARAMS",
    result: "RESULT",
    status: "TEXT",
    task_id: "TASK_ID",
  },
  video_model: {
    model_config: "MODEL_CONFIG",
    prompt: "PROMPT",
    image: "IMAGE",
    params: "PARAMS",
    result: "RESULT",
    status: "TEXT",
    task_id: "TASK_ID",
  },
  image_gen: { result: "IMAGE", status: "TEXT" },
  video_gen: { video: "VIDEO" },
  output: {},
};
const OUTPUT_TYPES = ["RESULT", "OUTPUT", "IMAGE", "VIDEO", "AUDIO"];

function portIdFromHandle(handle: unknown): string {
  if (!handle || typeof handle !== "string") return "";
  const m = handle.match(/-(?:in|out)-(.+)$/);
  return m ? m[1] : handle;
}

/** ComfyUI 风格的水平拉直控制距离：取水平跨度的 1/2 左右 */
function comfyControlDist(dx: number, dy: number): number {
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  const dist = Math.max(40, Math.max(absDx, absDy) * 0.6);
  return dist;
}

/** ComfyUI 风格连线：水平出/水平入，控制点距离与节点间距成比例 */
function comfyBezierPath(
  sourceX: number,
  sourceY: number,
  sourcePosition: Position,
  targetX: number,
  targetY: number,
  targetPosition: Position
): [string, number, number] {
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const dist = comfyControlDist(dx, dy);

  const sx = sourceX;
  const sy = sourceY;
  const tx = targetX;
  const ty = targetY;

  // 控制点沿水平方向拉出，模拟 ComfyUI 水平出线效果
  const c1x =
    sourcePosition === Position.Left ? sx - dist : sourcePosition === Position.Right ? sx + dist : sx + dist;
  const c1y = sy;
  const c2x =
    targetPosition === Position.Left ? tx + dist : targetPosition === Position.Right ? tx - dist : tx - dist;
  const c2y = ty;

  const edgePath = `M ${sx},${sy} C ${c1x},${c1y} ${c2x},${c2y} ${tx},${ty}`;
  const labelX = (sx + tx) / 2;
  const labelY = (sy + ty) / 2;
  return [edgePath, labelX, labelY];
}

/** 提升亮度/饱和度，暗色背景下更醒目 */
function brighten(hex: string, amount = 0.15): string {
  const h = hex.replace("#", "");
  if (h.length !== 6) return hex;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const bright = (v: number) => Math.min(255, Math.round(v + (255 - v) * amount));
  const toHex = (v: number) => bright(v).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** 转成 8 位 hex（带 alpha），保证与 #RRGGBB 拼接出合法颜色 */
function withAlpha(hex: string, alphaHex: string): string {
  const h = hex.replace("#", "");
  if (h.length === 6) return `#${h}${alphaHex}`;
  return hex;
}

/**
 * ComfyUI 风格连线组件
 * - 水平出/水平入的平滑贝塞尔曲线（控制点距离与节点间距成比例）
 * - 粗细 2.5px、圆头（linecap round）
 * - 按数据类型着色（沿用 getDataTypeColor，暗色下提亮）
 * - 两端小圆点锚点
 * - 悬停/选中加亮（drop-shadow）
 * - 执行中保留流光动画（flow-animation）
 * - 保留 label
 */
export function SmoothEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  selected,
  data,
  animated,
  source,
  target,
  sourceHandle,
  targetHandle,
}: any) {
  // 计算 ComfyUI 风格贝塞尔曲线路径
  const [edgePath, labelX, labelY] = comfyBezierPath(
    sourceX,
    sourceY,
    sourcePosition ?? Position.Right,
    targetX,
    targetY,
    targetPosition ?? Position.Left
  );

  // 解析源端口的数据类型：优先用 edge data 里的端口名，其次用 handle id 末段
  const srcNodeId = String(source || "");
  const srcPort =
    (data as any)?.sourcePortId ||
    portIdFromHandle((data as any)?.sourceHandle ?? sourceHandle);
  const dataType = PORTS[srcNodeId]?.[srcPort] || srcPort || "TEXT";
  const color = brighten(getDataTypeColor(dataType));
  const hoverColor = brighten(getDataTypeColor(dataType), 0.35);
  const width = OUTPUT_TYPES.includes(String(dataType).toUpperCase()) ? 3 : 2.5;

  // 执行中时显示流光效果
  const isAnimating = animated;

  // 端点圆点半径
  const dotR = selected ? 5 : 4;

  return (
    <>
      {/* 连线背景（更宽的点击区域） */}
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={16}
        style={{ cursor: "pointer", pointerEvents: "stroke" }}
      />

      {/* 源端点锚点 */}
      <circle
        cx={sourceX}
        cy={sourceY}
        r={dotR}
        fill={selected ? hoverColor : color}
        stroke="#0d1117"
        strokeWidth={1.5}
        style={{ pointerEvents: "none" }}
      />
      {/* 目标端点锚点 */}
      <circle
        cx={targetX}
        cy={targetY}
        r={dotR}
        fill={selected ? hoverColor : color}
        stroke="#0d1117"
        strokeWidth={1.5}
        style={{ pointerEvents: "none" }}
      />

      {/* 可见连线 */}
      <path
        id={`${id}-path`}
        d={edgePath}
        fill="none"
        stroke={selected ? hoverColor : color}
        strokeWidth={selected ? width + 0.5 : width}
        strokeLinecap="round"
        style={{
          ...style,
          filter: selected
            ? `drop-shadow(0 0 6px ${hoverColor})`
            : `drop-shadow(0 0 2px ${withAlpha(color, "55")})`,
          transition: "stroke 0.2s, stroke-width 0.2s, filter 0.2s",
          ...(isAnimating
            ? {
                strokeDasharray: "10,5",
                animation: "flow-animation 1s linear infinite",
              }
            : {}),
        }}
        className={`react-flow__edge-path ${selected ? "selected" : ""} ${isAnimating ? "edge-animated" : ""}`}
        markerEnd={markerEnd || undefined}
      />

      {/* 连线标签（如有） */}
      {data?.label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              background: "#161b22",
              border: `1px solid ${color}`,
              borderRadius: 4,
              padding: "2px 6px",
              fontSize: 10,
              color: "#e6edf3",
              fontFamily: "system-ui, -apple-system, sans-serif",
              fontWeight: 500,
              pointerEvents: "none",
              whiteSpace: "nowrap",
            }}
          >
            {String(data.label)}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export default SmoothEdge;
