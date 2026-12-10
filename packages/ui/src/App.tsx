import React, { useState, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  applyNodeChanges,
  applyEdgeChanges,
  type OnConnect,
  type OnNodesChange,
  type OnEdgesChange,
  type Node,
  type Edge,
  BackgroundVariant,
  ReactFlowProvider,
} from "reactflow";

import { WorkflowPanel } from "./panel/WorkflowPanel";
import { NodeSidebar } from "./panel/NodeSidebar";
import { CanvasTools } from "./components/CanvasTools";
import { ShortcutHint } from "./components/ShortcutHint";
import { OnboardingGuide } from "./components/OnboardingGuide";
import { ThemeStore } from "./components/ThemeStore";
import { MobileNavigation } from "./components/MobileNavigation";
import { BottomPanel } from "./components/BottomPanel";
import { SidePanel } from "./components/SidePanel";
import { ToastContainer, useToast, toast } from "./components/ToastContainer";
import dagre from "dagre";
import { SettingsPanel, loadEngineSettings } from "./components/SettingsPanel";
import { TaskCenterPanel } from "./components/TaskCenterPanel";
import { FloatingActionFAB } from "./components/FloatingActionFAB";
import { ContextMenu } from "./components/ContextMenu";
import { WorkflowManager } from "./components/WorkflowManager";
import { ShortcutsPanel } from "./components/ShortcutsPanel";
import { MiniMapEnhanced } from "./components/MiniMapEnhanced";
import { VersionHistoryPanel } from "./components/VersionHistoryPanel";
import { CollaborationBadge } from "./components/CollaborationBadge";
import { ExportPanel } from "./components/ExportPanel";
import type { WorkflowVersion, Collaborator } from "./components/VersionHistoryPanel";
import type { ExportOptions } from "./components/ExportPanel";
import { SmoothEdge } from "./edges/SmoothEdge.tsx";
import { ColoredSmoothEdge } from "./edges/ColoredSmoothEdge.tsx";
import { FullscreenButton } from "./components/FullscreenButton.tsx";
import { useTheme } from "./hooks/useTheme";
import { useCurrentUser } from "./hooks/useCurrentUser";
import { useMobileDetect } from "./hooks/useMobile";
import { useHistory } from "./hooks/useHistory";
import { useMultiSelect } from "./hooks/useMultiSelect";
import { useBoxSelect } from "./hooks/useBoxSelect";
import { useGroups } from "./hooks/useGroups";
import { useExecution } from "./hooks/useExecution";
import type { NodeGroup } from "./hooks/useGroups";
import { NodeUpdateContext } from "./context/NodeUpdateContext";
import { clearNodeCredentials } from "./context/NodeCredentials";
import { ProviderKeyManagerProvider } from "./context/ProviderKeyContext";
import type { NodeStatus } from "./hooks/useExecution";
import type { ExecutionState } from "./nodes/NodeBase";
import { CANONICAL_PORTS_BY_TYPE, ConnectDoubleClickContext } from "./nodes/NodeBase";
import { THEME } from "./theme/index.ts";
import { apiOrigin } from "./utils/api.ts";
import AppView from "./app/AppView.tsx";
import { useRunWorkflow } from "./hooks/useRunWorkflow.ts";
import { useShareRun } from "./hooks/useShareRun.ts";
import { useCanvasConnect } from "./hooks/useCanvasConnect.ts";
import { useEdgesChange } from "./hooks/useEdgesChange.ts";
import { useContextMenu } from "./hooks/useContextMenu.ts";
import { useNodeParamSync } from "./hooks/useNodeParamSync.ts";
import { useNodeActions } from "./hooks/useNodeActions.ts";
import { useWorkflowLibrary } from "./hooks/useWorkflowLibrary.ts";
import type { NodeDefinition } from "pinxiang-core";
import {
  StartNode,
  MaterialInputNode,
  PromptNode,
  ImageModelNode,
  VideoModelNode,
  OutputNode,
  HumanInputNode,
  GenericNode,
  ImageBgRemoveNode,
  BatchImageNode,
  ImageBatchGenNode,
  ResultWallNode,
  SellPointTierNode,
  PromptAllocNode,
  PromptReceiverNode,
  PromptReceiverGroup,
  PromptExpandNode,
  ProductIdentityNode,
  SkuCrawlerNode,
} from "./nodes";

// 导入模型定义用于注册
import {
  AGNES_IMAGE_MODEL,
  AGNES_VIDEO_MODEL,
  AGNES_MODELS,
  QWEN_IMAGE_MODELS,
  VIDU_MODELS,
  HAILUO_MODELS,
  SEEDANCE_MODELS,
  FLUX_MODELS,
  WAN_MODELS,
  GPT_IMAGE_MODELS,
  LUMA_MODELS,
  RUNWAY_MODELS,
} from "pinxiang-core";
import { ModelRegistry } from "pinxiang-core";
import {
  nodeTypes,
  edgeTypes,
  nodeDefinitions,
  edgeOptions,
  createNode,
  NODE_LABELS,
  stripPortId,
  generateNodeId,
} from "./app/nodeRegistry.tsx";

export default function App() {
  // 使用历史栈管理节点和连线
  const {
    nodes, setNodesWithHistory,
    edges, setEdgesWithHistory,
    canUndo, canRedo, undo, redo, clearHistory
  } = useHistory([], []);

  // 向后兼容：将旧的 model 节点迁移为 image_model
  const migrateNodes = useCallback((nds: Node[]): Node[] => {
    return nds.map(n => {
      if (n.type === 'model') {
        return {
          ...n,
          type: 'image_model',
          data: {
            ...n.data,
            label: '图像模型',
            params: {
              ...n.data?.params,
              // 兼容旧版 provider 字段，统一使用 providerId
              providerId: n.data?.params?.providerId || n.data?.params?.provider || 'agnes',
              modelId: n.data?.params?.modelId || 'agnes-image-2.0-flash',
            },
          },
        };
      }
      // 旧 image_gen / video_gen 节点迁移到 image_model / video_model
      if (n.type === 'image_gen') {
        return {
          ...n,
          type: 'image_model',
          data: {
            ...n.data,
            label: '图像模型',
            params: {
              ...n.data?.params,
              providerId: n.data?.params?.providerId || n.data?.executedProviderId || n.data?.params?.provider || 'agnes',
              modelId: n.data?.params?.modelId || n.data?.executedModelId || 'agnes-image-2.1-flash',
            },
          },
        };
      }
      if (n.type === 'video_gen') {
        return {
          ...n,
          type: 'video_model',
          data: {
            ...n.data,
            label: '视频模型',
            params: {
              ...n.data?.params,
              providerId: n.data?.params?.providerId || n.data?.executedProviderId || n.data?.params?.provider || 'agnes',
              modelId: n.data?.params?.modelId || n.data?.executedModelId || 'agnes-video-2.5-flash',
            },
          },
        };
      }
      // 旧 image_params / video_params 独立参数节点 → 迁移为对应模型节点（参数已合并）
      if (n.type === 'image_params') {
        return {
          ...n,
          type: 'image_model',
          data: {
            ...n.data,
            label: '图像模型',
            params: {
              ...n.data?.params,
              providerId: n.data?.params?.providerId || 'agnes',
              modelId: n.data?.params?.modelId || 'agnes-image-2.1-flash',
            },
          },
        };
      }
      if (n.type === 'video_params') {
        return {
          ...n,
          type: 'video_model',
          data: {
            ...n.data,
            label: '视频模型',
            params: {
              ...n.data?.params,
              providerId: n.data?.params?.providerId || 'agnes',
              modelId: n.data?.params?.modelId || 'agnes-video-2.5-flash',
            },
          },
        };
      }
      // 重置已知类型的端口定义，避免旧工作流里保存的过时端口（如 output 曾有 image/video/text 三个输入）导致连线校验失败
      const canonical = nodeDefinitions[n.type];
      if (canonical && n.data) {
        return {
          ...n,
          data: {
            ...n.data,
            label: n.data.label || NODE_LABELS[n.type] || n.type,
            nodeType: n.type, // NodeBase 兜底端口用
            inputs: canonical.inputs,
            outputs: canonical.outputs,
          },
        };
      }
      // 未知类型也注入 nodeType，让 NodeBase 有兜底机会
      if (n.data) {
        return { ...n, data: { ...n.data, nodeType: n.type } };
      }
      return n;
    });
  }, []);
  
  // 批量选择和分组
  const {
    selectedNodeIds,
    selectedNodes,
    isSelecting,
    selectionBox,
    setSelectionBox,
    selectNode,
    clearSelection,
    getSelectedBounds,
  } = useMultiSelect(nodes);
  
  // 框选功能
  const {
    isBoxSelecting,
    boxStart,
    boxCurrent,
    boxSelectedNodeIds,
    startBoxSelect,
    updateBoxSelect,
    finishBoxSelect,
    cancelBoxSelect,
  } = useBoxSelect(nodes);
  
  // 分组管理
  const {
    groups,
    selectedGroupId,
    createGroup,
    deleteGroup,
    updateGroup,
    toggleGroup,
    selectGroup,
  } = useGroups();
  
  // 执行状态管理
  const {
    executions,
    getExecution,
    startExecution,
    updateProgress,
    completeExecution,
    resetAll: resetExecutions,
    resetNode,
    totalDuration,
  } = useExecution();
  
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [workflowName, setWorkflowName] = useState("未命名工作流");
  const [showTaskCenter, setShowTaskCenter] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [reactFlowInstance, setReactFlowInstance] = useState<any>(null);
  const [zoomPercent, setZoomPercent] = useState(100);
  const { theme, toggleTheme, applyTheme } = useTheme();
  const [showThemeStore, setShowThemeStore] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"general" | "about" | "errors">("general");
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [execution, setExecution] = useState<any>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [versions, setVersions] = useState<WorkflowVersion[]>([]);
  const [currentVersionId, setCurrentVersionId] = useState<string | undefined>();
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [showExport, setShowExport] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: any[] } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sidePanelCollapsed, setSidePanelCollapsed] = useState(false);
  const [isCanvasActive, setIsCanvasActive] = useState(false);
  const canvasActivityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [workflows, setWorkflows] = useState<Array<{ id: string; name: string; updatedAt: string; nodeCount: number; data?: any }>>([]);
  // 启动时自动载入目标工作流 id（fetch 后写入 ref；实际载入 effect 放在 handleLoadWorkflow 声明之后）
  const autoLoadIdRef = React.useRef<string | null>(null);
  const [autoLoadedOnce, setAutoLoadedOnce] = React.useState(false);

  // 启动时从后端 SQLite 加载已保存的工作流
  useEffect(() => {
    fetch("/api/workflows")
      .then((r) => (r.ok ? r.json() : []))
      .then((list: any[]) => {
        if (!Array.isArray(list) || list.length === 0) return;
        const mapped = list.map((wf) => ({
          id: wf.id,
          name: wf.name || "未命名工作流",
          version: wf.version,
          updatedAt: wf.updatedAt,
          nodeCount: (wf.nodes || []).length,
          data: {
            nodes: (wf.nodes || []).map((n: any) => {
              const type = n.nodeType;
              const def = nodeDefinitions[type] || { inputs: [], outputs: [], params: {} };
              const label = NODE_LABELS[type] || type;
              return {
                id: n.nodeId,
                type,
                position: { x: n.x ?? 0, y: n.y ?? 0 },
                data: {
                  label,
                  nodeType: type, // NodeBase 兜底端口用（渲染层再注入真实 id 前缀）
                  // 按 nodeType 回填端口定义，保证加载后节点仍可连线
                  inputs: def.inputs,
                  outputs: def.outputs,
                  params: { ...def.params, ...(n.params || {}) },
                },
              };
            }),
            // 先建节点 ID 集合，再过滤掉 source/target 不存在的边，避免 ReactFlow 报 handle 找不到警告
            _nodeIds: new Set((wf.nodes || []).map((n: any) => n.nodeId)),
            edges: ((wf.connections || []) as any[])
              .filter((c: any) => {
                const nodeIds = new Set((wf.nodes || []).map((n: any) => n.nodeId));
                // 1) 节点存在性
                const srcOk = !c.fromNodeId || nodeIds.has(c.fromNodeId);
                const tgtOk = !c.toNodeId || nodeIds.has(c.toNodeId);
                if (!srcOk || !tgtOk) {
                  console.warn(`[loadWorkflow] 跳过断连: ${c.id} ${c.fromNodeId}.${c.fromPortId}->${c.toNodeId}.${c.toPortId}（节点不存在）`);
                  return false;
                }
                // 2) 端口存在性（按各节点类型的标准端口表校验，避免 ReactFlow 找不到 handle）
                const srcType = (wf.nodes || []).find((n: any) => n.nodeId === c.fromNodeId)?.nodeType;
                const tgtType = (wf.nodes || []).find((n: any) => n.nodeId === c.toNodeId)?.nodeType;
                const srcOut = CANONICAL_PORTS_BY_TYPE[srcType]?.outputs;
                const tgtIn = CANONICAL_PORTS_BY_TYPE[tgtType]?.inputs;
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
                // ReactFlow edge.handle 引用节点上的 Handle id（完整 id：nodeId-portId，
                // 与节点渲染的 ${node.id}-${dir}-${port} 一致）；纯端口名（c.fromPortId）
                // 无法定位到具体节点上的端口，必须带完整 handle id。
                sourceHandle: c.fromPortId ? `${c.fromNodeId}-out-${c.fromPortId}` : undefined,
                targetHandle: c.toPortId ? `${c.toNodeId}-in-${c.toPortId}` : undefined,
                type: "smoothbezier",
                style: { stroke: "#58a6ff", strokeWidth: 2 },
                markerEnd: { type: "arrowclosed" as any as any, color: "#58a6ff" },
              })),
          },
        }));
        setWorkflows(mapped);
        // 启动时自动载入：先存 id 到 ref，下面单独的 useEffect 消费（避免自定义事件时序竞态）
        autoLoadIdRef.current = (mapped.find(w => w.name === '电商一体化') || mapped[0])?.id ?? null;
      })
      .catch(() => { /* 后端不可用时保持空列表 */ });
  }, []);

  // 自动载入已保存工作流到画布（避免"打开就是空白未命名"）
  // 注意：此 effect 必须放在 handleLoadWorkflow 声明之后（见文件后段），
  // 否则会因渲染期访问尚未初始化的 handleLoadWorkflow 触发 TDZ ReferenceError。

  const [showWorkflowManager, setShowWorkflowManager] = useState(false);
  const [executionStates, setExecutionStates] = useState<Record<string, { status: 'idle' | 'running' | 'success' | 'error', progress: number, duration?: number }>>({});
  // 最近一次执行各节点端口结果：nodeId → { portId → { value, ... } }
  const [executionResults, setExecutionResults] = useState<Record<string, Record<string, any>>>({});
  const lastExecutionIdRef = useRef<string | null>(null);
  const [currentWorkflowId, setCurrentWorkflowId] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  // 输出节点结果预览：根据最近一次执行的 nodeResults 与画布连线，
  // 为每个 output 节点收集其上游所有生成节点的 image/video 结果
  type PreviewItem = { kind: 'image' | 'video'; url: string; meta?: any; echo?: { modelId: string; modelEchoed?: string; echoSource?: string; mock?: boolean } | null };
  const outputPreviews = React.useMemo(() => {
    const previews: Record<string, PreviewItem[]> = {};
    const outputNodes = nodes.filter(n => n.type === 'output');
    if (outputNodes.length === 0) return previews;
    for (const out of outputNodes) {
      const items: PreviewItem[] = [];
      for (const e of edges.filter(ed => ed.target === out.id)) {
        const port = executionResults[e.source]?.result;
        if (port?.value?.url) {
          const res = port.value;
          const srcNode = nodes.find(n => n.id === e.source);
          const modelId = String(srcNode?.data?.params?.modelId || '');
          const meta = port.metadata || {};
          const kind: 'image' | 'video' = (modelId.includes('video') || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(res.url)) ? 'video' : 'image';
          items.push({
            url: res.url,
            kind,
            meta: res,
            echo: meta.modelEchoed
              ? { modelId: String(meta.modelId || modelId), modelEchoed: String(meta.modelEchoed), echoSource: String(meta.echoSource || ''), mock: Boolean(meta.mock) }
              : null,
          });
        }
      }
      previews[out.id] = items;
    }
    return previews;
  }, [nodes, edges, executionResults]);

  // 上游生成中状态（视频轮询期间显示"等待中"）
  const outputPending = React.useMemo(() => {
    const pending: Record<string, boolean> = {};
    for (const out of nodes.filter(n => n.type === 'output')) {
      let isPending = false;
      for (const e of edges.filter(ed => ed.target === out.id)) {
        const st = executionStates[e.source];
        if (st?.status === 'running') { isPending = true; break; }
      }
      pending[out.id] = isPending;
    }
    return pending;
  }, [nodes, edges, executionStates]);

  // 上游出错信息（用于输出节点错误提示）
  const outputErrors = React.useMemo(() => {
    const errors: Record<string, string | null> = {};
    for (const out of nodes.filter(n => n.type === 'output')) {
      errors[out.id] = null;
      for (const e of edges.filter(ed => ed.target === out.id)) {
        const st = executionStates[e.source];
        if (st?.status === 'error') { errors[out.id] = `${e.source} 节点执行失败`; break; }
      }
    }
    return errors;
  }, [nodes, edges, executionStates]);

  const { toasts, removeToast } = useToast();
  const { username } = useCurrentUser();
  const { isMobile, isTablet } = useMobileDetect();
  
  // P2: 额度预警弹窗
  const [quotaWarning, setQuotaWarning] = useState<{ providers: any[], dismissed: boolean } | null>(null);
  // 启动时检查有没有配置过任何 API Key；一个都没有就提示去填（客户第一次打开最常见的就是这个）
  // 顶部"没配 Key"提示：用户点过"稍后再说"就记住，别每次开软件都弹
  const KEY_HINT_DISMISSED_KEY = "pinxiang-keyhint-dismissed";
  const readKeyHintDismissed = () => {
    try { return localStorage.getItem(KEY_HINT_DISMISSED_KEY) === "1"; } catch { return false; }
  };
  const [keyHint, setKeyHint] = useState<{ needSetup: boolean; dismissed: boolean }>(() => ({ needSetup: false, dismissed: readKeyHintDismissed() }));
  // 剪贴板用于复制粘贴
  const clipboardNodes = useRef<Node[]>([]);
  const clipboardEdges = useRef<Edge[]>([]);

  // 跟踪负责传递模型信息的边（image_model→image_gen / video_model→video_gen）
  const modelEdgeIdsRef = useRef(new Set<string>());

  // P2: 执行完成后检查额度预警（只在 provider_quota 结果有变化时触发一次）
  const quotaCheckedRef = useRef<string>('');
  React.useEffect(() => {
    try {
      const keys = Object.keys(executionResults || {});
      const qKey = keys.join(',');
      if (qKey === quotaCheckedRef.current) return;
      quotaCheckedRef.current = qKey;
      const qNode = executionResults?.['provider_quota'] || executionResults?.[keys.find(k => k.includes('quota'))];
      const qData = qNode?.result?.value;
      const providers = qData?.providers || [];
      const missing = providers.filter((p: any) => p.warning);
      if (missing.length > 0) {
        setQuotaWarning({ providers: missing, dismissed: false });
        const names = missing.map((p: any) => `${p.name}（${p.providerId}）`).join('、');
        toast.warning(`额度/Key 预警：以下 Provider 未配置 API Key —— ${names}，出图将失败`);
      } else if (qData && providers.length > 0) {
        // 全部配置 OK，隐藏弹窗
        if (quotaWarning && !quotaWarning.dismissed) {
          setQuotaWarning(null);
        }
      }
    } catch {}
  }, [executionResults]);

  // 开机检查 API Key 是否已配置（没有就顶部提示）
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/provider-configs");
        if (!res.ok) return;
        const data = await res.json();
        const list: any[] = data?.configs || [];
        const anyKey = list.some((c) => c.hasKey);
        if (!alive) return;
        if (anyKey) {
          // 配好了 Key 就清掉"已忽略"，下次真缺 Key 时还能提醒
          try { localStorage.removeItem(KEY_HINT_DISMISSED_KEY); } catch {}
          setKeyHint({ needSetup: false, dismissed: false });
        } else {
          setKeyHint({ needSetup: true, dismissed: readKeyHintDismissed() });
        }
      } catch { /* 后端没起来就不提示 */ }
    })();
    return () => { alive = false; };
  }, []);

  // 快捷键
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // 焦点在文本输入控件（设置面板 API Key / 工作流名等）时，
      // 放行所有原生编辑操作（复制/粘贴/撤销/删除等），交给浏览器，
      // 否则下面画布节点快捷键会 preventDefault 拦掉输入框粘贴。
      const t = e.target as HTMLElement;
      const inTextInput =
        t && (
          t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.isContentEditable
        );
      if (inTextInput && (e.ctrlKey || e.metaKey)) {
        // Ctrl/⌘ 组合键一律放行（复制/粘贴/撤销/重做/保存交给原生，Ctrl+S 仍在下方单独处理前先放行更稳妥——
        // 实际上 Ctrl+S 在输入框里无意义，直接 return）
        return;
      }
      // 保存
      if (e.ctrlKey && e.key === "s") {
        e.preventDefault();
        handleSaveWorkflow();
      }
      // 撤销
      if (e.ctrlKey && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
        toast.info("撤销");
      }
      // 重做
      if (e.ctrlKey && (e.key === "y" || (e.key === "z" && e.shiftKey))) {
        e.preventDefault();
        redo();
        toast.info("重做");
      }
      // 运行
      if (e.ctrlKey && e.key === "Enter") {
        e.preventDefault();
        handleRunWorkflow();
      }
      // 删除选中节点
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedNodeIds.size > 0) {
          e.preventDefault();
          deleteSelectedNodes();
        } else if (selectedNodeId) {
          e.preventDefault();
          deleteSelectedNode();
        }
      }
      // 复制
      if (e.ctrlKey && e.key === "c" && selectedNodeIds.size > 0) {
        e.preventDefault();
        clipboardNodes.current = nodes.filter(n => selectedNodeIds.has(n.id));
        clipboardEdges.current = edges.filter(e => 
          selectedNodeIds.has(e.source) || selectedNodeIds.has(e.target)
        );
        toast.info(`已复制 ${selectedNodeIds.size} 个节点`);
      }
      // 粘贴
      if (e.ctrlKey && e.key === "v") {
        e.preventDefault();
        if (clipboardNodes.current.length > 0) {
          const offset = 30;
          const bounds = getSelectedBounds() || { x: 0, y: 0 };
          const newNodes = clipboardNodes.current.map((n, i) => ({
            ...n,
            id: generateNodeId(n.type!),
            position: { x: n.position.x + offset, y: n.position.y + offset },
          }));
          setNodesWithHistory(nds => [...nds, ...newNodes]);
          setEdgesWithHistory(eds => [...eds, ...clipboardEdges.current]);
          toast.info(`已粘贴 ${newNodes.length} 个节点`);
        }
      }
      // 快捷键面板
      if (e.key === "/") {
        e.preventDefault();
        setShowShortcuts(v => !v);
      }
      // 创建分组
      if (e.ctrlKey && e.key === "g" && !e.shiftKey) {
        e.preventDefault();
        if (selectedNodeIds.size > 1) {
          const newGroup = createGroup(Array.from(selectedNodeIds), nodes);
          if (newGroup) {
            toast.success(`已创建分组: ${newGroup.label}`);
          }
        }
      }
      // 取消分组
      if (e.ctrlKey && e.key === "g" && e.shiftKey) {
        e.preventDefault();
        if (selectedGroupId) {
          deleteGroup(selectedGroupId);
          toast.info("已取消分组");
        }
      }
      // 框选模式（按住空格）
      if (e.key === " ") {
        e.preventDefault();
      }
      // 主题
      if (e.key === "m" && e.ctrlKey) {
        e.preventDefault();
        setShowThemeStore(v => !v);
      }
      // 取消选择
      if (e.key === "Escape") {
        setContextMenu(null);
        setShowThemeStore(false);
        setShowSettings(false);
        clearSelection();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [selectedNodeId, selectedNodeIds, workflowName, undo, redo, nodes, edges, clearSelection, getSelectedBounds]);

  // 导入工作流事件监听
  useEffect(() => {
    const handleImport = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail.nodes && detail.edges) {
        setNodesWithHistory(migrateNodes(detail.nodes));
        setEdgesWithHistory(detail.edges);
        setWorkflowName(detail.name || "导入的工作流");
        toast.success("工作流已导入");
      }
    };
    window.addEventListener('workflow-import', handleImport as any);
    return () => window.removeEventListener('workflow-import', handleImport as any);
  }, [migrateNodes]);

  // 启动时迁移已有的旧 model 节点（同步运行，在首次渲染前）
  useLayoutEffect(() => {
    const hasModelNodes = nodes.some((n: any) => n.type === 'model');
    if (hasModelNodes) {
      setNodesWithHistory(migrateNodes(nodes as any));
    }
  }, []); // 只在启动时运行一次

  // WebSocket 清理：组件卸载时关闭连接
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  const { handleRunWorkflow } = useRunWorkflow({ wsRef, workflowName, stripPortId, setIsRunning, setExecutionStates, setExecutionResults, setCurrentWorkflowId, resetExecutions, nodes, nodeDefinitions, loadEngineSettings, lastExecutionIdRef, edges, currentWorkflowId });
  const [shareInput, setShareInput] = useState("");
  const [shareBusy, setShareBusy] = useState(false);

  // ── 清卖点缓存（顶栏「🗑 清缓存」按钮）──────────────────────────
  const [clearCacheBusy, setClearCacheBusy] = useState(false);
  const [clearCacheFlash, setClearCacheFlash] = useState<null | "ok" | "err">(null);
  const { sharePollRef, shareAutoRunRef, handleRunFromShare, handleClearSellPointCache } = useShareRun({ wsRef, shareInput, setShareInput, setShareBusy, setIsRunning, setExecutionStates, setExecutionResults, setCurrentWorkflowId, setClearCacheFlash, setClearCacheBusy, resetExecutions, nodes, lastExecutionIdRef, isRunning, currentWorkflowId, clearCacheBusy });
  useEffect(() => {
    const onResultsRefresh = (e: Event) => {
      const detail = (e as CustomEvent).detail as { executionId?: string } | undefined;
      const eid = detail?.executionId || lastExecutionIdRef.current;
      if (!eid) return;
      fetch(`/api/executions/${eid}`)
        .then(r => (r.ok ? r.json() : null))
        .then(rec => {
          if (rec?.nodeResults && typeof rec.nodeResults === 'object') {
            setExecutionResults(rec.nodeResults);
            // P5：结果面板按 nodeIdStates[nodeId].status === 'success' 渲染，只回填结果会导致面板空白
            if (rec?.nodeIdStates && typeof rec.nodeIdStates === 'object') setExecutionStates(rec.nodeIdStates);
            toast.success(`执行 ${eid.slice(0, 8)}… 结果已刷新`);
          }
        })
        .catch(() => { /* 刷新失败不影响主流程 */ });
    };
    window.addEventListener('execution-results-refresh', onResultsRefresh);
    return () => window.removeEventListener('execution-results-refresh', onResultsRefresh);
  }, []);

  // ===== 单节点重新生成（调后端 /api/executions/:id/regenerate）=====
  const handleLoadExecution = useCallback(async (executionId: string) => {
    try {
      const resp = await fetch(`/api/executions/${executionId}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const rec = await resp.json();
      // 回填 execution（用于日志 tab）
      setExecution(rec);
      // 回填 nodeResults（用于结果 tab + 结果墙画布）
      if (rec?.nodeResults && typeof rec.nodeResults === 'object') {
        setExecutionResults(rec.nodeResults);
      }
      // P5：同时回填节点状态，否则结果面板（按 status === 'success' 过滤）一片空白
      if (rec?.nodeIdStates && typeof rec.nodeIdStates === 'object') {
        setExecutionStates(rec.nodeIdStates);
      }
      lastExecutionIdRef.current = executionId;
      toast.info(`已加载执行 ${executionId.slice(0,8)}…`);
    } catch (e: any) {
      toast.error(`加载执行记录失败: ${e.message}`);
    }
  }, [toast]);

  const handleRegenerate = useCallback(async (nodeId: string) => {
    const eid = lastExecutionIdRef.current;
    if (!eid) {
      toast.warning('请先运行一次工作流，再使用"重新生成"');
      return;
    }
    try {
      toast.info(`正在从节点 ${nodeId} 重新生成…`);
      const resp = await fetch(`/api/executions/${eid}/regenerate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startNodeId: nodeId }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${resp.status}`);
      }
      const rec = await resp.json();
      // 重新生成完成后立即刷新结果
      if (rec?.nodeResults && typeof rec.nodeResults === 'object') {
        setExecutionResults(rec.nodeResults);
        toast.success(`节点 ${nodeId} 重新生成完成`);
      } else {
        toast.success('重新生成已提交，结果即将刷新');
      }
    } catch (e: any) {
      toast.error(`重新生成失败: ${e.message}`);
    }
  }, [toast]);

  // 双击连线模式：点一个断点（拾取），再点另一个断点（落点）即成边。
  // ReactFlow 原生只支持拖拽连线；点选模式对自动化测试和小断点更友好。
  const [connectSource, setConnectSource] = useState<{ nodeId: string; handleId: string; side: 'source' | 'target' } | null>(null);

  const { finishClickConnect } = useCanvasConnect({ stripPortId, setEdgesWithHistory, setConnectSource });

  const onHandleDoubleClick = useCallback(
    (node: any, handleId: string, side: 'source' | 'target') => {
      if (!connectSource) {
        // 第一次点：拾取
        setConnectSource({ nodeId: node.id, handleId, side });
        toast.info(`已拾取 ${side === 'source' ? '输出' : '输入'}断点，再点另一个节点的断点完成连线`);
      } else {
        // 第二次点：落点
        if (connectSource.side === 'source') {
          finishClickConnect(connectSource.nodeId, connectSource.handleId, node.id, handleId);
        } else {
          finishClickConnect(node.id, handleId, connectSource.nodeId, connectSource.handleId);
        }
      }
    },
    [connectSource, finishClickConnect],
  );

  const onConnect: OnConnect = useCallback(
    (params) => {
      // 生成唯一的边 ID
      const edgeId = `edge-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

      // 保留完整 handle ID（`${nodeId}-in-${portId}` / `${nodeId}-out-${portId}`）：
      // ReactFlow 需要 sourceHandle/targetHandle 与 NodeBase 渲染的 Handle id 精确匹配
      // 才能把连线附着到端口上并渲染。序列化到后端时再剥离前缀（见 wfEdges）。
      const sourcePortId = stripPortId(params.sourceHandle);
      const targetPortId = stripPortId(params.targetHandle);

      // 同一节点自连接禁止
      if (params.source === params.target) {
        toast.warning("不能连接到自身");
        return;
      }

      const newEdge = {
        id: edgeId,
        source: params.source,
        target: params.target,
        sourceHandle: params.sourceHandle || undefined,
        targetHandle: params.targetHandle || undefined,
        type: 'smoothbezier',
        animated: false,
        style: { stroke: '#58a6ff', strokeWidth: 2 },
        markerEnd: { type: 'arrowclosed', color: '#58a6ff' },
        data: {
          sourcePortId,
          targetPortId,
          // 类型/标签用于 SmoothEdge 配色（与 handle id 分离，避免 ReactFlow handle 匹配问题）
        },
      };
      setEdgesWithHistory(((eds) => [...eds, newEdge]) as any);

      // 模型节点 → 生成节点：自动传播 providerId/modelId
      // ReactFlow v11 的 Connection 类型不含 sourceNode/targetNode，用 nodes state 查找
      const sourceNodeForType = nodes.find((n) => n.id === params.source);
      const targetNodeForType = nodes.find((n) => n.id === params.target);
      const isImageModelToGen = sourceNodeForType?.type === 'image_model' && targetNodeForType?.type === 'image_gen';
      const isVideoModelToGen = sourceNodeForType?.type === 'video_model' && targetNodeForType?.type === 'video_gen';

      if (isImageModelToGen || isVideoModelToGen) {
        modelEdgeIdsRef.current.add(edgeId);
        const modelType = isImageModelToGen ? 'image_model' : 'video_model';
        const genType = isImageModelToGen ? 'image_gen' : 'video_gen';

        setNodesWithHistory((nds) => {
          const sourceNode = nds.find((n) => n.id === params.source);
          const targetNode = nds.find((n) => n.id === params.target);
          if (!sourceNode || !targetNode) return nds;

          const srcData = sourceNode.data as any;
          const providerId = String(srcData.params?.providerId || srcData.executedProviderId || '');
          const modelId = String(srcData.params?.modelId || srcData.executedModelId || '');

          if (!providerId || !modelId) return nds;

          return nds.map((n) =>
            n.id === params.target
              ? {
                  ...n,
                  data: {
                    ...n.data,
                    executedProviderId: providerId,
                    executedModelId: modelId,
                    label: n.data?.label || genType === 'image_gen' ? '图像参数' : '视频参数',
                  },
                }
              : n,
          );
        });
      }
    },  [],
  );

  const onNodesChange: OnNodesChange = useCallback(
    (changes) => {
      // 节点删除时清理其 localStorage API Key，避免残留
      changes.forEach((change) => {
        if (change.type === "remove") {
          clearNodeCredentials(String(change.id));
        }
      });
      setNodesWithHistory((nds) => applyNodeChanges(changes, nds));
      triggerCanvasActivity();
    },
    [],
  );

  // B 修复（选完立即生效）：节点参数变更后 800ms 防抖，自动把该节点最新 params 增量 PUT 回 4000。
  // 关键：4000 PUT 端点会全量覆盖 nodes，所以先拉 4000 侧最新 JSON，只替换目标节点的 params，
  const triggerCanvasActivity = useCallback(() => {
    setIsCanvasActive(true);
    if (canvasActivityTimer.current) {
      clearTimeout(canvasActivityTimer.current);
    }
    canvasActivityTimer.current = setTimeout(() => {
      setIsCanvasActive(false);
    }, 3000);
  }, []);

  const { paramSyncTimerRef, pendingParamNodeRef, pendingParamValuesRef, persistNodeParamsToBackend, scheduleNodeParamsSync, updateNodeParams } = useNodeParamSync({ triggerCanvasActivity, setNodesWithHistory, currentWorkflowId });

  const { onEdgesChange } = useEdgesChange({ triggerCanvasActivity, setNodesWithHistory, setEdgesWithHistory, nodes, modelEdgeIdsRef, applyEdgeChanges });
  const { onDropNode, addNode, deleteSelectedNode, deleteSelectedNodes, duplicateSelectedNode } = useNodeActions({ setSelectedNodeId, setNodesWithHistory, setEdgesWithHistory, selectedNodeIds, selectedNodeId, nodes, createNode, clearSelection, clearNodeCredentials });
  // 导出工作流为JSON
  const handleExportWorkflow = useCallback(async () => {
    const workflowData = {
      name: workflowName,
      version: "1.0",
      createdAt: new Date().toISOString(),
      nodes: nodes.map(n => ({
        id: n.id,
        type: n.type,
        position: n.position,
        data: n.data,
      })),
      edges: edges.map(e => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: e.type,
        data: e.data,
      })),
    };

    const json = JSON.stringify(workflowData, null, 2);
    const fileName = `${(workflowName || "workflow").replace(/\s+/g, "-")}-${Date.now()}.json`;
    const api = (window as any)?.electronAPI;

    // 桌面版：弹系统"另存为"，由用户决定存哪
    if (api?.saveTextFile) {
      const result = await api.saveTextFile({
        title: "导出工作流",
        defaultName: fileName,
        content: json,
        filters: [{ name: "工作流文件", extensions: ["json"] }],
      });
      if (result?.ok) toast.success("已保存到 " + result.path);
      else if (!result?.canceled) toast.error("保存失败：" + (result?.error || "未知原因"));
      return;
    }

    // 浏览器兜底（开发预览用）
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("工作流已导出");
  }, [nodes, edges, workflowName]);

  // 画布活动检测 - 显示小地图 3 秒后自动隐藏

  // 保存当前工作流
  const { handleSaveWorkflow, handleLoadWorkflow, handleDeleteWorkflow } = useWorkflowLibrary({ workflows, workflowName, setWorkflows, setWorkflowName, setShowWorkflowManager, setNodesWithHistory, setExecutionStates, setExecutionResults, setEdgesWithHistory, setCurrentWorkflowId, nodes, migrateNodes, lastExecutionIdRef, edges, CANONICAL_PORTS_BY_TYPE });
  useEffect(() => {
    const id = autoLoadIdRef.current;
    if (!autoLoadedOnce && id && workflows.length > 0) {
      autoLoadIdRef.current = null;
      setAutoLoadedOnce(true);
      try { handleLoadWorkflow(id); console.log('[autoLoad] 已自动载入工作流'); }
      catch (e) { console.warn('[autoLoad] 自动载入失败:', e); }
    }
  }, [workflows, autoLoadedOnce, handleLoadWorkflow]);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);

  // 右键菜单处理
  const { handleContextMenu } = useContextMenu({ setSidebarCollapsed, setSelectedNodeId, setNodesWithHistory, setEdgesWithHistory, setContextMenu, selectedNodeIds, selectedNode, nodes, groups, edges, duplicateSelectedNode, deleteSelectedNode, createGroup, addNode });
  // 界面结构在 app/AppView.tsx 里，这里只把数据与回调传过去
  return (
    <AppView
      {...({
        addNode,
        applyTheme,
        clearCacheBusy,
        clearCacheFlash,
        collaborators,
        contextMenu,
        currentVersionId,
        execution,
        executionResults,
        executionStates,
        handleClearSellPointCache,
        handleContextMenu,
        handleExportWorkflow,
        handleLoadExecution,
        handleLoadWorkflow,
        handleRegenerate,
        handleRunFromShare,
        handleRunWorkflow,
        isCanvasActive,
        isMobile,
        isRunning,
        keyHint,
        lastExecutionIdRef,
        onConnect,
        onDropNode,
        onEdgesChange,
        onHandleDoubleClick,
        onNodesChange,
        outputErrors,
        outputPending,
        outputPreviews,
        quotaWarning,
        reactFlowInstance,
        removeToast,
        selectedNode,
        setContextMenu,
        setKeyHint,
        setQuotaWarning,
        setReactFlowInstance,
        setSelectedNodeId,
        setSettingsTab,
        setShareInput,
        setShowExport,
        setShowSettings,
        setShowShortcuts,
        setShowTaskCenter,
        setShowThemeStore,
        setShowVersionHistory,
        setSidePanelCollapsed,
        setSidebarCollapsed,
        setVersions,
        setWorkflowName,
        settingsTab,
        shareBusy,
        shareInput,
        showExport,
        showSettings,
        showShortcuts,
        showTaskCenter,
        showThemeStore,
        showVersionHistory,
        sidePanelCollapsed,
        sidebarCollapsed,
        theme,
        toasts,
        triggerCanvasActivity,
        updateNodeParams,
        versions,
        workflowName,
        workflows,
        boxCurrent,
        boxSelectedNodeIds,
        boxStart,
        canRedo,
        canUndo,
        deleteGroup,
        edges,
        finishBoxSelect,
        groups,
        isBoxSelecting,
        nodes,
        redo,
        selectNode,
        selectedGroupId,
        selectedNodeIds,
        selectionBox,
        setEdgesWithHistory,
        setNodesWithHistory,
        startBoxSelect,
        toggleGroup,
        undo,
        updateBoxSelect,
      } as any)}
    />
  );
}
