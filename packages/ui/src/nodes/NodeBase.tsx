import React, { useState, useRef, useEffect, createContext, useContext } from 'react';
import { NodeProps, Handle, Position } from 'reactflow';
// 这里只当类型占位用，真实结构由节点自己的 data 决定
type BaseWorkflowNode = any;
import styles from './NodeBase.module.css';

// 双击断点连线：App.tsx 创建 ConnectDoubleClickContext，NodeBase 消费
export const ConnectDoubleClickContext = createContext<
  ((node: any, handleId: string, side: 'source' | 'target') => void) | null
>(null);
export const useConnectDoubleClick = () => useContext(ConnectDoubleClickContext);

// 各节点组件把 props.data 传给 NodeBase，真实节点 id 由 App.tsx 注入到 data.id
export const nodeStyles = {
  outputNode: styles.outputNode,
  imageModelNode: styles.imageModelNode,
  videoModelNode: styles.videoModelNode,
  node: styles.node,
  nodeSelected: styles.nodeSelected,
};

export interface NodeBaseProps {
  node: BaseWorkflowNode;
  isSelect?: boolean;
  className?: string;
  modelLabel?: string;
  excludeParams?: string[];
  children?: React.ReactNode;
  /** 双击断点连线回调（由 App.tsx 注入）：node, handleId, side */
  onHandleDoubleClick?: (node: any, handleId: string, side: 'source' | 'target') => void;
}

interface PortDef {
  /** 唯一的 handle ID（带节点实例前缀，保证画布上所有节点句柄 ID 互不冲突） */
  id: string;
  /** 真正的端口 ID（与后端节点 DEFINITION 的端口 id 一致） */
  portId?: string;
  type: string;
  label: string;
  position: 'left' | 'right';
}

/** 内置规范端口表（与 App.tsx nodeDefinitions / 后端 DEFINITION 对齐）。
 *  节点 data.inputs / data.outputs 缺失时的兜底来源，
 *  保证每种节点类型在画布上始终渲染连接断点（即使 data 被旧工作流或迁移逻辑清空）。
 *  dataType 用于 Handle 颜色；端口名必须与 /api/nodes 的 DEFINITION id 精确一致。 */
type CanonicalPort = { name: string; dataType: string };
export const CANONICAL_PORTS_BY_TYPE: Record<string, { inputs: CanonicalPort[]; outputs: CanonicalPort[] }> = {
  start: { inputs: [], outputs: [{ name: 'task_id', dataType: 'TASK_ID' }] },
  material_input: {
    inputs: [
      { name: 'url', dataType: 'TEXT' },
    ],
    outputs: [
      { name: 'material', dataType: 'RESULT' },
      { name: 'params', dataType: 'PARAMS' },
    ],
  },
  prompt: {
    inputs: [
      { name: 'subject', dataType: 'TEXT' },
      { name: 'style', dataType: 'TEXT' },
      { name: 'environment', dataType: 'TEXT' },
      { name: 'extra', dataType: 'TEXT' },
    ],
    outputs: [
      { name: 'prompt', dataType: 'PROMPT' },
      { name: 'prompt_text', dataType: 'TEXT' },
    ],
  },
  image_model: {
    inputs: [
      { name: 'model_config', dataType: 'MODEL_CONFIG' },
      { name: 'prompt', dataType: 'PROMPT' },
      { name: 'image', dataType: 'IMAGE' },
      { name: 'params', dataType: 'PARAMS' },
    ],
    outputs: [
      { name: 'model_config', dataType: 'MODEL_CONFIG' },
      { name: 'provider', dataType: 'TEXT' },
      { name: 'model_id', dataType: 'TEXT' },
      { name: 'result', dataType: 'RESULT' },
      { name: 'status', dataType: 'TEXT' },
      { name: 'task_id', dataType: 'TASK_ID' },
    ],
  },
  video_model: {
    inputs: [
      { name: 'model_config', dataType: 'MODEL_CONFIG' },
      { name: 'prompt', dataType: 'PROMPT' },
      { name: 'image', dataType: 'IMAGE' },
      { name: 'params', dataType: 'PARAMS' },
    ],
    outputs: [
      { name: 'model_config', dataType: 'MODEL_CONFIG' },
      { name: 'provider', dataType: 'TEXT' },
      { name: 'model_id', dataType: 'TEXT' },
      { name: 'result', dataType: 'RESULT' },
      { name: 'status', dataType: 'TEXT' },
      { name: 'task_id', dataType: 'TASK_ID' },
    ],
  },
  output: {
    inputs: [{ name: 'result', dataType: 'RESULT' }],
    outputs: [],
  },
  human_input: {
    inputs: [{ name: 'context', dataType: 'TEXT' }],
    outputs: [
      { name: 'output', dataType: 'TEXT' },
      { name: 'paused', dataType: 'TEXT' },
    ],
  },
  image_bg_remove: {
    inputs: [
      { name: 'image', dataType: 'IMAGE' },
      { name: 'prompt', dataType: 'PROMPT' },
      { name: 'params', dataType: 'PARAMS' },
    ],
    outputs: [
      { name: 'result', dataType: 'RESULT' },
      { name: 'status', dataType: 'TEXT' },
    ],
  },
  sellpoint_tier: {
    inputs: [
      { name: 'platform', dataType: 'TEXT' },
      { name: 'sellpoints_raw', dataType: 'TEXT' },
      { name: 'image', dataType: 'IMAGE' },
      { name: 'params', dataType: 'PARAMS' },
      { name: 'title', dataType: 'TEXT' },
    ],
    outputs: [
      { name: 'tiered', dataType: 'RESULT' },
      { name: 'status', dataType: 'TEXT' },
    ],
  },
  prompt_alloc: {
    inputs: [
      { name: 'tiered', dataType: 'RESULT' },
      { name: 'prompts', dataType: 'PROMPT' },
      { name: 'platform', dataType: 'TEXT' },
      { name: 'title', dataType: 'TEXT' },
      { name: 'sku_list', dataType: 'RESULT' },
    ],
    outputs: [
      { name: 'slots', dataType: 'RESULT' },
      { name: 'prompts', dataType: 'PROMPT' },
      { name: 'sku_alloc', dataType: 'RESULT' },
      { name: 'sku_prompts', dataType: 'TEXT' },
      { name: 'status', dataType: 'TEXT' },
    ],
  },
  sku_crawler: {
    inputs: [
      { name: 'url', dataType: 'TEXT' },
      { name: 'platform', dataType: 'TEXT' },
      { name: 'title', dataType: 'TEXT' },
    ],
    outputs: [
      { name: 'sku_list', dataType: 'RESULT' },
      { name: 'skus_json', dataType: 'TEXT' },
      { name: 'main_sku_image', dataType: 'TEXT' },
      { name: 'main_images', dataType: 'RESULT' },
      { name: 'title', dataType: 'TEXT' },
      { name: 'status', dataType: 'TEXT' },
    ],
  },
  prompt_receiver: {
    inputs: [
      { name: 'prompt_input', dataType: 'PROMPT' },
      { name: 'text_input', dataType: 'TEXT' },
    ],
    outputs: [
      { name: 'prompt', dataType: 'PROMPT' },
      { name: 'prompt_text', dataType: 'TEXT' },
      { name: 'status', dataType: 'TEXT' },
    ],
  },
  prompt_expand: {
    inputs: [
      { name: 'tiered', dataType: 'RESULT' },
      { name: 'image', dataType: 'IMAGE' },
      { name: 'identity', dataType: 'RESULT' },
      { name: 'title', dataType: 'TEXT' },
    ],
    outputs: [
      { name: 'prompts', dataType: 'PROMPT' },
      { name: 'product_identity', dataType: 'TEXT' },
      { name: 'status', dataType: 'TEXT' },
    ],
  },
  product_identity: {
    inputs: [
      { name: 'image', dataType: 'IMAGE' },
      { name: 'fallback_anchor', dataType: 'TEXT' },
    ],
    outputs: [
      { name: 'identity', dataType: 'RESULT' },
      { name: 'anchor_text', dataType: 'TEXT' },
      { name: 'status', dataType: 'TEXT' },
    ],
  },
  batch_image: {
    inputs: [
      { name: 'prompts', dataType: 'PROMPT' },
      { name: 'image', dataType: 'IMAGE' },
      { name: 'sku_list', dataType: 'RESULT' },
      { name: 'previous_result', dataType: 'RESULT' },
      { name: 'params', dataType: 'PARAMS' },
    ],
    outputs: [
      { name: 'result', dataType: 'RESULT' },
      { name: 'status', dataType: 'TEXT' },
      { name: 'error_code', dataType: 'TEXT' },
    ],
  },
  image_batch_gen: {
    inputs: [
      { name: 'prompts', dataType: 'PROMPT' },
      { name: 'image', dataType: 'IMAGE' },
      { name: 'platform', dataType: 'TEXT' },
      { name: 'params', dataType: 'PARAMS' },
    ],
    outputs: [
      { name: 'result', dataType: 'RESULT' },
      { name: 'status', dataType: 'TEXT' },
      { name: 'error_code', dataType: 'TEXT' },
    ],
  },
  result_wall: {
    inputs: [
      { name: 'result', dataType: 'RESULT' },
      { name: 'image', dataType: 'IMAGE' },
    ],
    outputs: [],
  },
  video_gen: {
    inputs: [
      { name: 'prompt', dataType: 'PROMPT' },
      { name: 'image', dataType: 'IMAGE' },
      { name: 'params', dataType: 'PARAMS' },
    ],
    outputs: [
      { name: 'result', dataType: 'RESULT' },
      { name: 'status', dataType: 'TEXT' },
      { name: 'task_id', dataType: 'TASK_ID' },
    ],
  },
};

const NodeBase: React.FC<NodeBaseProps> = ({ node, isSelect = false, className = '', modelLabel, excludeParams = [], children, onHandleDoubleClick: onHandleDoubleClickProp }) => {
  const ctxDoubleClick = useConnectDoubleClick();
  const onHandleDoubleClick = onHandleDoubleClickProp || ctxDoubleClick;
  const [isExpanded, setIsExpanded] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [dimensions, setDimensions] = useState({ width: 180, height: 70 });
  const nodeRef = useRef<HTMLDivElement>(null);

  // 从 data 中获取节点信息
  const nodeData = (node ?? {}) as any;
  const params = nodeData.params || {};
  // 过滤掉自定义组件管理的参数（避免 NodeBase 渲染冲突的输入框）
  // 同时过滤混入 params 的展示字段（如旧数据遗留的 label，节点标题由 node.label 渲染）
  const NON_PARAM_KEYS = new Set(['label', 'execution', 'preview', 'error']);
  const filteredParamKeys = Object.keys(params).filter(k => !excludeParams.includes(k) && !NON_PARAM_KEYS.has(k));
  const paramKeys = filteredParamKeys;

  // 端口定义
  // 注意：handle id 使用带节点实例前缀的唯一 ID（`${node.id}-in-${portId}` /
  // `${node.id}-out-${portId}`），通过 data-port-id 携带真正的端口 ID。
  // 连线时在 App.tsx 的 onConnect 中剥离前缀，确保后端的 fromPortId/toPortId
  // 与引擎端口定义一致。
// 各节点组件把 props.data 传给 NodeBase，真实节点 id 由 App.tsx 注入到 data.id
const nodeIdForHandle: string = String(node.id || nodeData.id || nodeData.nodeId || '');
  // 关键兜底：若 data.inputs/outputs 缺失或为空（旧工作流加载、迁移失败、
  // 新节点类型未回填端口定义等场景），按 nodeType 从 CANONICAL_PORTS_BY_TYPE
  // 补全端口，保证每种节点始终渲染连接断点。
  // 类型解析顺序：node.type（ReactFlow v11 把工作流的 type 挂在 node 上，
  // 不在 data 里）→ node.nodeType → data.nodeType（App.tsx 注入的兜底），
  // 最后才用 data.inputs 自带端口定义覆盖。
  const nodeTypeForPorts: string = String(node.type || node.nodeType || nodeData.nodeType || '');
  const canonicalDef = CANONICAL_PORTS_BY_TYPE[nodeTypeForPorts] || { inputs: [], outputs: [] };
  const canonicalInputs: Array<{ name: string; dataType?: string }> = canonicalDef.inputs;
  const canonicalOutputs: Array<{ name: string; dataType?: string }> = canonicalDef.outputs;
  const hasDataInputs = Array.isArray(nodeData.inputs) && nodeData.inputs.length > 0;
  const hasDataOutputs = Array.isArray(nodeData.outputs) && nodeData.outputs.length > 0;
  // 纯元数据端口：status / error_code 等只用于执行日志，不作为可连线的数据流，不渲染断点
  const METADATA_PORTS = new Set(['status', 'error_code']);
  const rawInputs: Array<{ name: string; dataType?: string }> = hasDataInputs ? nodeData.inputs : canonicalInputs;
  const rawOutputs: Array<{ name: string; dataType?: string }> = (hasDataOutputs ? nodeData.outputs : canonicalOutputs)
    .filter((o) => !METADATA_PORTS.has(o.name));
  const inputs: PortDef[] = rawInputs.map((inp) => ({
    id: `${nodeIdForHandle}-in-${inp.name}`,
    portId: inp.name,
    type: inp.dataType || 'TEXT',
    label: inp.name,
    position: 'left',
  }));
  const outputs: PortDef[] = rawOutputs.map((out) => ({
    id: `${nodeIdForHandle}-out-${out.name}`,
    portId: out.name,
    type: out.dataType || 'TEXT',
    label: out.name,
    position: 'right',
  }));

  // 关键参数
  const criticalParams = paramKeys.slice(0, 2);
  const advancedParams = paramKeys.slice(2);
  const hasAdvanced = advancedParams.length > 0;

  // 状态指示 — execution 优先（App.tsx 通过 nodeData.execution 传入）
  const status = (nodeData.execution?.status as string) || nodeData.status || 'idle';

  // 渲染参数控件（带 onChange）
  const renderParamInput = (key: string, value: any) => {
    const param = params[key];
    const options = param?.options;

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const newValue = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      // 这里需要通过某种方式更新节点数据
      // 暂时使用 console.log 避免循环依赖
      console.log(`[NodeBase] Parameter ${key} changed to`, newValue);
    };

    if (options && options.length > 0) {
      return (
        <select
          key={key}
          className={styles.paramSelect}
          value={value}
          onChange={handleChange}
        >
          {options.map((opt: string) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      );
    }

    if (typeof value === 'boolean') {
      return (
        <input
          key={key}
          type="checkbox"
          className={styles.paramCheckbox}
          checked={value}
          onChange={handleChange}
        />
      );
    }

    return (
      <input
        key={key}
        type="text"
        className={styles.paramInput}
        value={value === undefined || value === null ? '' : String(value)}
        placeholder={key}
        onChange={handleChange}
      />
    );
  };

  // 单进单出：每个节点只渲染 1 个输入断点 + 1 个输出断点。
  // 输入：优先用已连接的 in 端口（params.in / data.in），否则取首选输入；
  // 输出：优先用已连接的 out 端口（params.out / data.out），否则取首选输出。
  // 端口名标签直接显示在断点旁，不再画一堆彩色杂点。
  // 全端口渲染：每个方向渲染所有数据断点（连线引用第 2/3 个端口时也能接上）。
  // 例外：开始节点（start）只出（右侧断点），结果墙（result_wall）只进（左侧断点）。
  // 纯元数据端口（status/error_code 等）已从 outputs 过滤，不渲染。
  const isStartNode = nodeTypeForPorts === 'start';
  const isWallNode = nodeTypeForPorts === 'result_wall';
  // 全端口渲染：每个方向渲染所有数据断点（连线引用第 2/3 个端口时也能接上）。
  // 例外：开始节点（start）只出，结果墙（result_wall）只进。
  // 纯元数据端口（status/error_code）已在上方 filter 过滤，不渲染。
  // 节点高度随端口数自适应：每个断点占 20px 行距，保证凸出圆点不互相叠。
  const maxPorts = Math.max(inputs.length, outputs.length, 1);
  const adaptiveHeight = Math.max(70, 52 + maxPorts * 20);
  const portTotal = maxPorts;
  // 渲染单个断点 + 端口名标签
  const renderHandle = (port: PortDef, index: number) => {
    const typeColors: Record<string, string> = {
      TEXT: '#58a6ff',
      IMAGE: '#3fb950',
      VIDEO: '#f778ba',
      MODEL_CONFIG: '#bc8cff',
      PROMPT: '#d29922',
      PARAMS: '#8b949e',
      TASK_ID: '#f0883e',
      RESULT: '#e6edf3',
    };
    const color = typeColors[port.type] || '#8b949e';
    const isLeft = port.position === 'left';
    const handleId = port.id;
    const handleSide: 'source' | 'target' = isLeft ? 'target' : 'source';
    return (
      <React.Fragment key={port.id}>
        <Handle
          type={isLeft ? 'target' : 'source'}
          position={isLeft ? Position.Left : Position.Right}
          id={handleId}
          data-id={handleId}
          data-node-id={node.id}
          className={styles.portHandle}
          style={{
            top: `calc(50% + ${index - (portTotal - 1) / 2} * 20px - 8px)`,
            ...(isLeft ? { left: -16 } : { right: -16 }),
            ['--port-color' as any]: color,
          }}
          title={`双击连线：${port.label} (${port.type})`}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onHandleDoubleClick?.(node, handleId, handleSide);
          }}
        />
        {/* 端口名标签：多断点时标注每个圆点接的是什么 */}
        {port.label && (
          <span
            className={styles.portLabel}
            style={{
              top: `calc(50% + ${index - (portTotal - 1) / 2} * 20px - 5px)`,
              ...(isLeft
                ? { right: 'calc(100% + 22px)' }
                : { left: 'calc(100% + 22px)' }),
              color,
            }}
          >
            {port.label}
          </span>
        )}
      </React.Fragment>
    );
  };

  // 拖拽调整大小
  const handleResizeStart = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDragging(true);

    const startX = e.clientX;
    const startY = e.clientY;
    const startWidth = dimensions.width;
    const startHeight = dimensions.height;

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const newWidth = Math.max(140, Math.min(300, startWidth + e.clientX - startX));
      const newHeight = Math.max(adaptiveHeight, 50, Math.min(400, startHeight + e.clientY - startY));
      setDimensions({ width: newWidth, height: newHeight });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  return (
    <div
      ref={nodeRef}
      className={`${styles.node} ${isSelect ? styles.nodeSelected : ''} ${isDragging ? styles.nodeDragging : ''} ${className}`}
      style={{ width: dimensions.width, minWidth: dimensions.width, minHeight: adaptiveHeight }}
    >
      {/* 顶部栏 */}
      <div className={`${styles.nodeHeader} node-drag-area`}>
        <span className={styles.nodeTitle}>
          {node.label || node.type}
        </span>
        {modelLabel && (
          <span style={{
            fontSize: '9px',
            color: '#8b949e',
            background: 'rgba(13,17,23,0.8)',
            padding: '1px 6px',
            borderRadius: '3px',
            border: '1px solid #30363d',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: '120px',
          }}>
            {modelLabel}
          </span>
        )}
        <div className={styles.nodeActions}>
          {status === 'running' && (
            <span className={styles.statusDot} style={{ background: '#10b981' }} />
          )}
          {status === 'error' && (
            <span className={styles.statusDot} style={{ background: '#ef4444' }} />
          )}
        </div>
      </div>

      {/* 参数区域 */}
      <div className={styles.nodeContent}>
        {criticalParams.length === 0 && advancedParams.length === 0 && !children ? (
          <div style={{ fontSize: 10, color: '#484f58', fontStyle: 'italic', padding: '2px 0' }}>
            无参数
          </div>
        ) : null}

        {criticalParams.length > 0 && (
          criticalParams.map(key => (
            <div key={key} className={styles.paramRow}>
              <span className={styles.paramName}>{key}:</span>
              <div className={styles.paramValue}>
                {renderParamInput(key, params[key]?.value)}
              </div>
            </div>
          ))
        )}

        {/* 高级参数折叠 */}
        {hasAdvanced && (
          <div className={styles.advancedParams}>
            <button
              className={styles.collapseBtn}
              onClick={() => setIsExpanded(!isExpanded)}
            >
              {isExpanded ? '▲ 收起' : '▼ 展开'}
            </button>

            {isExpanded && advancedParams.map(key => (
              <div key={key} className={styles.paramRow}>
                <span className={styles.paramName}>{key}:</span>
                <div className={styles.paramValue}>
                  {renderParamInput(key, params[key]?.value)}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 节点内嵌自定义内容（如 Provider/Model 选择器），渲染在参数区域之后、仍在卡片内 */}
        {children}
      </div>

      {/* 左侧：所有输入断点（start 无输入端；result_wall 只有输入端） */}
      {(!isStartNode) && inputs.map((port, i) => renderHandle(port, i))}

      {/* 右侧：所有输出断点（result_wall 无输出端；start 只有输出端） */}
      {(!isWallNode) && outputs.map((port, i) => renderHandle(port, i))}

      {/* 拖拽手柄 */}
      <div
        className={styles.resizeHandle}
        onMouseDown={handleResizeStart}
      />
    </div>
  );
};

export default NodeBase;

// 节点执行状态（App 里按状态上色用）
export type ExecutionState =
  | "idle"
  | "pending"
  | "running"
  | "success"
  | "error"
  | "cancelled"
  | (string & {});
