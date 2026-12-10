/**
 * AppView —— App.tsx 里那一大段界面结构
 * ------------------------------------------------------------------
 * 从 App 拆出来的第二块：只负责"画"，不持有业务状态。
 * 所有数据与回调都从 props 传入，App 那边继续管状态。
 * 这样改界面结构不用在两千多行里滚动，改业务逻辑也不容易碰坏 JSX。
 * ------------------------------------------------------------------
 */
import React, { useCallback, useEffect, useState } from "react";
import { WelcomeScreen } from "../components/WelcomeScreen.tsx";
import { Icon } from "../components/Icon.tsx";
import { TitleBar } from "../components/TitleBar.tsx";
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
import { WorkflowPanel } from "../panel/WorkflowPanel";
import { NodeSidebar } from "../panel/NodeSidebar";
import { CanvasTools } from "../components/CanvasTools";
import { ShortcutHint } from "../components/ShortcutHint";
import { OnboardingGuide } from "../components/OnboardingGuide";
import { ThemeStore } from "../components/ThemeStore";
import { MobileNavigation } from "../components/MobileNavigation";
import { BottomPanel } from "../components/BottomPanel";
import { SidePanel } from "../components/SidePanel";
import { ToastContainer, useToast, toast } from "../components/ToastContainer";
import dagre from "dagre";
import { SettingsPanel, loadEngineSettings } from "../components/SettingsPanel";
import { TaskCenterPanel } from "../components/TaskCenterPanel";
import { FloatingActionFAB } from "../components/FloatingActionFAB";
import { ContextMenu } from "../components/ContextMenu";
import { WorkflowManager } from "../components/WorkflowManager";
import { ShortcutsPanel } from "../components/ShortcutsPanel";
import { MiniMapEnhanced } from "../components/MiniMapEnhanced";
import { VersionHistoryPanel } from "../components/VersionHistoryPanel";
import { CollaborationBadge } from "../components/CollaborationBadge";
import { ExportPanel } from "../components/ExportPanel";
import type { WorkflowVersion, Collaborator } from "../components/VersionHistoryPanel";
import type { ExportOptions } from "../components/ExportPanel";
import { SmoothEdge } from "../edges/SmoothEdge.tsx";
import { ColoredSmoothEdge } from "../edges/ColoredSmoothEdge.tsx";
import { FullscreenButton } from "../components/FullscreenButton.tsx";
import { useTheme } from "../hooks/useTheme";
import { useCurrentUser } from "../hooks/useCurrentUser";
import { useMobileDetect } from "../hooks/useMobile";
import { useHistory } from "../hooks/useHistory";
import { useMultiSelect } from "../hooks/useMultiSelect";
import { useBoxSelect } from "../hooks/useBoxSelect";
import { useGroups } from "../hooks/useGroups";
import { useExecution } from "../hooks/useExecution";
import type { NodeGroup } from "../hooks/useGroups";
import { NodeUpdateContext } from "../context/NodeUpdateContext";
import { clearNodeCredentials } from "../context/NodeCredentials";
import { ProviderKeyManagerProvider } from "../context/ProviderKeyContext";
import type { NodeStatus } from "../hooks/useExecution";
import type { ExecutionState } from "../nodes/NodeBase";
import { CANONICAL_PORTS_BY_TYPE, ConnectDoubleClickContext } from "../nodes/NodeBase";
import { THEME } from "../theme/index.ts";
import { apiOrigin } from "../utils/api.ts";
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
} from "../nodes";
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
} from "../app/nodeRegistry.tsx";

export interface AppViewProps {
  addNode: any;
  applyTheme: any;
  clearCacheBusy: any;
  clearCacheFlash: any;
  collaborators: any;
  contextMenu: any;
  currentVersionId: any;
  execution: any;
  executionResults: any;
  executionStates: any;
  handleClearSellPointCache: any;
  handleContextMenu: any;
  handleExportWorkflow: any;
  handleLoadExecution: any;
  handleLoadWorkflow: any;
  handleRegenerate: any;
  handleRunFromShare: any;
  handleRunWorkflow: any;
  isCanvasActive: any;
  isMobile: any;
  isRunning: any;
  keyHint: any;
  lastExecutionIdRef: any;
  onConnect: any;
  onDropNode: any;
  onEdgesChange: any;
  onHandleDoubleClick: any;
  onNodesChange: any;
  outputErrors: any;
  outputPending: any;
  outputPreviews: any;
  quotaWarning: any;
  reactFlowInstance: any;
  removeToast: any;
  selectedNode: any;
  setContextMenu: any;
  setKeyHint: any;
  setQuotaWarning: any;
  setReactFlowInstance: any;
  setSelectedNodeId: any;
  setSettingsTab: any;
  setShareInput: any;
  setShowExport: any;
  setShowSettings: any;
  setShowShortcuts: any;
  setShowTaskCenter: any;
  setShowThemeStore: any;
  setShowVersionHistory: any;
  setSidePanelCollapsed: any;
  setSidebarCollapsed: any;
  setVersions: any;
  setWorkflowName: any;
  settingsTab: any;
  shareBusy: any;
  shareInput: any;
  showExport: any;
  showSettings: any;
  showShortcuts: any;
  showTaskCenter: any;
  showThemeStore: any;
  showVersionHistory: any;
  sidePanelCollapsed: any;
  sidebarCollapsed: any;
  theme: any;
  toasts: any;
  triggerCanvasActivity: any;
  updateNodeParams: any;
  versions: any;
  workflowName: any;
  workflows: any;
  boxCurrent: any;
  boxSelectedNodeIds: any;
  boxStart: any;
  canRedo: any;
  canUndo: any;
  deleteGroup: any;
  edges: any;
  finishBoxSelect: any;
  groups: any;
  isBoxSelecting: any;
  nodes: any;
  redo: any;
  selectNode: any;
  selectedGroupId: any;
  selectedNodeIds: any;
  selectionBox: any;
  setEdgesWithHistory: any;
  setNodesWithHistory: any;
  startBoxSelect: any;
  toggleGroup: any;
  undo: any;
  updateBoxSelect: any;
}

export default function AppView(props: AppViewProps) {
  const { addNode, applyTheme, clearCacheBusy, clearCacheFlash, collaborators, contextMenu, currentVersionId, execution, executionResults, executionStates, handleClearSellPointCache, handleContextMenu, handleExportWorkflow, handleLoadExecution, handleLoadWorkflow, handleRegenerate, handleRunFromShare, handleRunWorkflow, isCanvasActive, isMobile, isRunning, keyHint, lastExecutionIdRef, onConnect, onDropNode, onEdgesChange, onHandleDoubleClick, onNodesChange, outputErrors, outputPending, outputPreviews, quotaWarning, reactFlowInstance, refreshWorkflows, removeToast, selectedNode, setContextMenu, setKeyHint, setQuotaWarning, setReactFlowInstance, setSelectedNodeId, setSettingsTab, setShareInput, setShowExport, setShowSettings, setShowShortcuts, setShowTaskCenter, setShowThemeStore, setShowVersionHistory, setSidePanelCollapsed, setSidebarCollapsed, setVersions, setWorkflowName, settingsTab, shareBusy, shareInput, showExport, showSettings, showShortcuts, showTaskCenter, showThemeStore, showVersionHistory, sidePanelCollapsed, sidebarCollapsed, theme, toasts, triggerCanvasActivity, updateNodeParams, versions, workflowName, workflows, boxCurrent, boxSelectedNodeIds, boxStart, canRedo, canUndo, deleteGroup, edges, finishBoxSelect, groups, isBoxSelecting, nodes, redo, selectNode, selectedGroupId, selectedNodeIds, selectionBox, setEdgesWithHistory, setNodesWithHistory, startBoxSelect, toggleGroup, undo, updateBoxSelect } = props as any;

  // 导入工作流：桌面版走系统"打开文件"，浏览器走文件选择框
  const importWorkflowFromFile = useCallback(async () => {
    const api = (window as any)?.electronAPI;
    const applyImported = (text: string) => {
      try {
        const data = JSON.parse(text);
        if (data.nodes && data.edges) {
          setNodesWithHistory(data.nodes);
          setEdgesWithHistory(data.edges);
          setWorkflowName(data.name || "导入的工作流");
          toast.success("工作流已导入");
        } else {
          toast.error("无效的工作流文件格式");
        }
      } catch {
        toast.error("JSON解析失败");
      }
    };

    if (api?.openTextFile) {
      const result = await api.openTextFile({
        title: "导入工作流",
        filters: [{ name: "工作流文件", extensions: ["json"] }],
      });
      if (result?.ok && typeof result.content === "string") applyImported(result.content);
      else if (result && !result.canceled && result.error) toast.error("读取失败：" + result.error);
      return;
    }

    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => applyImported(String(event.target?.result || ""));
      reader.readAsText(file);
    };
    input.click();
  }, [setNodesWithHistory, setEdgesWithHistory, setWorkflowName, toast]);

  // ---- 首页（欢迎页）----
  const [showWelcome, setShowWelcome] = useState(false);
  const HOME_SEEN_KEY = "pinxiang:homeSeen";
  const LAST_WF_KEY = "pinxiang:lastWorkflow";

  useEffect(() => {
    try {
      const seen = localStorage.getItem(HOME_SEEN_KEY) === "1";
      if (!seen || (workflows || []).length === 0) setShowWelcome(true);
    } catch { /* 隐私模式忽略 */ }
  }, [workflows]);

  const openWorkflowFromHome = useCallback((id: string) => {
    try { localStorage.setItem(LAST_WF_KEY, id); localStorage.setItem(HOME_SEEN_KEY, "1"); } catch {}
    setShowWelcome(false);
    handleLoadWorkflow(id);
  }, [handleLoadWorkflow]);

  const startBlankWorkflow = useCallback(() => {
    try { localStorage.setItem(HOME_SEEN_KEY, "1"); } catch {}
    setShowWelcome(false);
    setNodesWithHistory([]);
    setEdgesWithHistory([]);
    setWorkflowName("未命名工作流");
    toast.success("已新建空白工作流");
  }, [setNodesWithHistory, setEdgesWithHistory, setWorkflowName, toast]);

  const openFromHome = useCallback(() => {
    setShowWelcome(false);
    importWorkflowFromFile();
  }, [importWorkflowFromFile]);

  return (
    <ProviderKeyManagerProvider>
    <NodeUpdateContext.Provider value={{ updateNodeParams }}>
    <ConnectDoubleClickContext.Provider value={onHandleDoubleClick}>
    <div style={{ display: "flex", flexDirection: "column", width: "100vw", height: "100vh", background: "#0d1117" }} onContextMenu={handleContextMenu}>
      <TitleBar workflowName={workflowName} onRename={setWorkflowName} onHome={() => setShowWelcome(true)} />
      {/* Toolbar - ComfyUI 风格顶部栏 */}
      <div style={{
        height: 40,
        background: "#161b22",
        borderBottom: "1px solid #30363d",
        display: "flex",
        alignItems: "center",
        padding: "0 12px",
        gap: 12,
        zIndex: 100,
      }}>
        {/* 工作流名称已移到标题栏，避免两处重复 */}
        
        {/* 中间：运行按钮 + 粘链接运行入口 */}
        <div style={{ flex: 1, display: "flex", justifyContent: "center", gap: 8, alignItems: "center" }}>
          <input
            value={shareInput}
            onChange={(e) => setShareInput(e.target.value)}
            onKeyDown={(e) => {
              // Ctrl+V 粘贴：不 preventDefault（让浏览器原生粘贴走 input 的 onChange），
              // 额外用 clipboard API 兜底读剪贴板写进 state（原生粘贴失败时也能进）
              if (e.key === "v" && (e.ctrlKey || e.metaKey)) {
                navigator.clipboard.readText().then((t) => {
                  if (t) setShareInput(t.trim());
                }).catch(() => { /* 浏览器拒绝时依赖原生粘贴 */ });
                // 不 preventDefault → 原生 paste 事件照常触发 → onPaste 也会写
                return;
              }
              if (e.key === "Enter") handleRunFromShare();
            }}
            onContextMenu={(e) => {
              // 阻止画布右键菜单抢占喂料框（右键走浏览器原生粘贴/复制）
              e.stopPropagation();
            }}
            onPaste={(e) => {
              // 显式读 paste 事件里浏览器切好的 clipboardData（同步、一定有焦点、最可靠），
              // 绕开被 react-flow 画布层吞掉的粘贴；不 preventDefault，让原生粘贴也生效
              const text = e.clipboardData?.getData('text/plain');
              if (text) setShareInput(text.trim());
            }}
            onDrop={(e) => {
              // 拖拽文本进喂料框（兜底通路）
              e.preventDefault();
              const text = e.dataTransfer?.getData('text/plain');
              if (text) setShareInput(text.trim());
            }}
            onDragOver={(e) => { e.preventDefault(); }}
            placeholder="粘贴商品链接或分享码…（Ctrl+V、拖入、手动输入都行）"
            style={{
              background: "#0d1117",
              border: "1px solid #30363d",
              borderRadius: 6,
              padding: "6px 10px",
              color: "#e6edf3",
              fontSize: 12,
              width: 230,
              outline: "none",
            }}
            title="粘贴商品链接或分享码，自动取图并开始生成"
          />
          <button
            onClick={() => handleRunFromShare()}
            disabled={shareBusy || !shareInput.trim()}
            style={{
              background: shareInput.trim() ? "#1f6feb" : "#21262d",
              border: "none",
              borderRadius: 6,
              padding: "6px 14px",
              color: shareInput.trim() ? "#fff" : "#6e7681",
              fontSize: 13,
              fontWeight: 600,
              cursor: shareInput.trim() ? "pointer" : "not-allowed",
              whiteSpace: "nowrap",
            }}
            title="用粘贴的链接直接开跑"
          >
            {shareBusy ? "跑着呢…" : <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Icon name="send" />粘链接运行</span>}
          </button>
          <button
            onClick={handleClearSellPointCache}
            disabled={clearCacheBusy}
            style={{
              background: clearCacheFlash === "ok" ? "#238636" : clearCacheFlash === "err" ? "#da3633" : "#21262d",
              border: "1px solid #30363d",
              borderRadius: 6,
              padding: "6px 10px",
              color: "#e6edf3",
              cursor: clearCacheBusy ? "not-allowed" : "pointer",
              fontSize: 12,
              whiteSpace: "nowrap",
            }}
            title="清空卖点识别缓存（下次会重新识别，会慢一点）"
          >
            {clearCacheFlash === "ok" ? "已清空" : clearCacheFlash === "err" ? "失败" : clearCacheBusy ? "清缓存中…" : <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Icon name="trash" />清缓存</span>}
          </button>
          <button
            onClick={handleRunWorkflow}
            disabled={isRunning || nodes.length === 0}
            style={{
              background: isRunning ? "#238636" : "#238636",
              border: "none",
              borderRadius: 6,
              padding: "6px 24px",
              color: "#fff",
              fontSize: 13,
              fontWeight: 600,
              cursor: isRunning || nodes.length === 0 ? "not-allowed" : "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
              boxShadow: "0 2px 8px rgba(35, 134, 54, 0.4)",
              transition: "all 0.15s",
            }}
            onMouseEnter={(e) => {
              if (!isRunning && nodes.length > 0) {
                (e.currentTarget as HTMLButtonElement).style.background = "#2ea043";
                (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-1px)";
              }
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLButtonElement).style.background = "#238636";
              (e.currentTarget as HTMLButtonElement).style.transform = "translateY(0)";
            }}
          >
            {isRunning ? (
              <>
                <span style={{ display: "inline-flex", animation: "spin 1s linear infinite" }}><Icon name="refresh" /></span>
                执行中...
              </>
            ) : (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Icon name="play" />运行</span>
            )}
          </button>
        </div>
        
        {/* 右侧：工具按钮 */}
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button
            onClick={undo}
            disabled={!canUndo}
            style={{
              background: canUndo ? "#21262d" : "#161b22",
              border: "1px solid #30363d",
              borderRadius: 4,
              padding: "4px 8px",
              color: canUndo ? "#e6edf3" : "#6e7681",
              cursor: canUndo ? "pointer" : "not-allowed",
              fontSize: 12,
            }}
            title="撤销 (Ctrl+Z)"
          >
            <Icon name="undo" size={16} />
          </button>
          <button
            onClick={redo}
            disabled={!canRedo}
            style={{
              background: canRedo ? "#21262d" : "#161b22",
              border: "1px solid #30363d",
              borderRadius: 4,
              padding: "4px 8px",
              color: canRedo ? "#e6edf3" : "#6e7681",
              cursor: canRedo ? "pointer" : "not-allowed",
              fontSize: 12,
            }}
            title="重做 (Ctrl+Y)"
          >
            <Icon name="redo" size={16} />
          </button>
          <div style={{ width: 1, height: 20, background: "#30363d", margin: "0 4px" }} />
          <button
            onClick={handleExportWorkflow}
            style={{
              background: "#21262d",
              border: "1px solid #30363d",
              borderRadius: 4,
              padding: "4px 8px",
              color: "#e6edf3",
              cursor: "pointer",
              fontSize: 12,
            }}
            title="导出工作流"
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Icon name="download" />导出</span>
          </button>
          <button
            onClick={importWorkflowFromFile}
            style={{
              background: "#21262d",
              border: "1px solid #30363d",
              borderRadius: 4,
              padding: "4px 8px",
              color: "#e6edf3",
              cursor: "pointer",
              fontSize: 12,
            }}
            title="导入工作流"
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Icon name="upload" />导入</span>
          </button>
          <div style={{ width: 1, height: 20, background: "#30363d", margin: "0 4px" }} />
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <FullscreenButton />
            <button
              onClick={() => setShowThemeStore(true)}
              style={{
                background: "#21262d",
                border: "1px solid #30363d",
                borderRadius: 6,
                padding: "6px 12px",
                color: "#e6edf3",
                cursor: "pointer",
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
              title="主题商店 (Ctrl+M)"
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Icon name="palette" />主题</span>
            </button>
            <button
              onClick={() => { setSettingsTab("general"); setShowSettings(true); }}
              style={{
                background: "#21262d",
                border: "1px solid #30363d",
                borderRadius: 6,
                padding: "6px 12px",
                color: "#e6edf3",
                cursor: "pointer",
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
              title="设置"
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Icon name="settings" />设置</span>
            </button>
            <button
              onClick={() => { setSettingsTab("errors"); setShowSettings(true); }}
              style={{
                background: "#21262d",
                border: "1px solid #30363d",
                borderRadius: 6,
                padding: "6px 12px",
                color: "#e6edf3",
                cursor: "pointer",
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
              title="报错参考（遇到 4xx/5xx 报错时查这里）"
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Icon name="help" />报错参考</span>
            </button>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", flex: 1, overflow: "hidden", position: "relative" }}>
        {/* Sidebar - 移动端隐藏 */}
        {!isMobile && (
          <WorkflowPanel
            onAddNode={addNode}
            workflows={workflows}
            onLoad={handleLoadWorkflow}
            onShowWorkflows={refreshWorkflows}
            onToggleTaskCenter={() => setShowTaskCenter(!showTaskCenter)}
            showTaskCenter={showTaskCenter}
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
          />
        )}

        {/* Canvas */}
        <div style={{
          flex: 1,
          position: "relative",
          overflow: "hidden",
          marginRight: sidePanelCollapsed ? 40 : 320,
        }}>
          <CanvasTools 
            reactFlowInstance={reactFlowInstance}
          />
          
          <ReactFlow
            nodes={nodes.map(node => ({
              ...node,
              data: {
                ...node.data,
                // 节点组件把 props.data 当作 BaseWorkflowNode 传给 NodeBase，
                // 而 NodeBase 用 node.id 生成 Handle id（`${node.id}-in/out-...`）。
                // 不注入真实 id 会导致 handle data-id="undefined-..." 进而
                // edge.sourceHandle/targetHandle 与 handle id 不匹配、连线丢失。
                id: node.id,
                // 注入真实 nodeType，NodeBase 用它从 CANONICAL_PORTS_BY_TYPE
                // 兜底补全 inputs/outputs，保证每种节点始终渲染连接断点
                nodeType: node.type,
                execution: executionStates[node.id],
                // 生成节点（image_model / video_model / image_batch_gen / batch_image / result_wall）自身结果预览 + 模型回显
                ...(node.type === 'image_model' || node.type === 'video_model' || node.type === 'image_batch_gen' || node.type === 'batch_image' || node.type === 'result_wall' ? {
                  // 结果墙读的是上游 batch_image/image_batch_gen 的 result（通过 edges 找上游），不是自己（result_wall 无输出）
                  ...(node.type === 'result_wall' ? {
                    selfResult: (() => {
                      // 找上游 batch_image / image_batch_gen 的 result 注入给结果墙
                      const upEdge = edges.find((e) => e.target === node.id && /result|prompts|image/.test(e.targetHandle || ''));
                      if (!upEdge) return executionResults[node.id]?.result ?? null;
                      const upNode = (nodes as any[]).find((nn) => nn.id === upEdge.source);
                      const upType = upNode?.type;
                      if (upType === 'batch_image' || upType === 'image_batch_gen') {
                        return executionResults[upEdge.source]?.result ?? null;
                      }
                      return executionResults[node.id]?.result ?? null;
                    })(),
                  } : {
                    selfResult: executionResults[node.id]?.result ?? null,
                  }),
                  // P3.1 打包下载：把最近一次执行 ID 传给 result_wall 节点
                  ...(node.type === 'result_wall' ? {
                    lastExecutionId: lastExecutionIdRef.current ?? undefined,
                    // P3.2 单张重试：找连到本结果墙的上游 batch_image 节点 id（重试要回到该节点出图）
                    batchNodeId: (() => {
                      const upEdge = edges.find((e) => e.target === node.id && /result|prompts|image/.test(e.targetHandle || ''));
                      if (!upEdge) return undefined;
                      const upType = (nodes as any[]).find((nn) => nn.id === upEdge.source)?.type;
                      return upType === 'batch_image' || upType === 'image_batch_gen' ? upEdge.source : undefined;
                    })(),
                    // 结果墙显示上游 batch_image 的实时进度（出图中 5/5 冒出）+ 执行完后新图；不再残留上一轮 state
                    // （修：selfResult 原来取 result_wall 自己的 id 下 executionResults——result_wall 节点自身
                    //  的 port 结果里没有 images 字段，永远空 → 显示旧包图；现在改成直接取上游 batch_image 的 result）
                    selfResult: (() => {
                      const upEdge = edges.find((e) => e.target === node.id && /result|prompts|image/.test(e.targetHandle || ''));
                      if (!upEdge) return executionResults[node.id]?.result ?? null;
                      const upType = (nodes as any[]).find((nn) => nn.id === upEdge.source)?.type;
                      if (upType === 'batch_image' || upType === 'image_batch_gen') {
                        return executionResults[upEdge.source]?.result ?? null;
                      }
                      return executionResults[node.id]?.result ?? null;
                    })(),
                  } : {}),
                } : {}),
                // 图像批量生成 + 提示词承接 + 结果墙：注入上游平台 / N。
                // 修复（复测 2.1/2.2/4.3）：原来只沿"直接上游"取 platform，
                // 但画布实际拓扑是 n3(sellpoint_tier) → n4/n5 → n6(承接) / n7(批量出图) → n8(结果墙)，
                // 直接上游（n4/n5）没有 platform 参数，导致切平台后下游全不跟。
                // 现在：先沿入边向上回溯，找最近的带 platform 参数的节点（sellpoint_tier），
                // 再取上游执行结果里的 tiered N。
                ...(node.type === 'image_batch_gen' || node.type === 'batch_image' || node.type === 'prompt_receiver' || node.type === 'prompt_alloc' || node.type === 'result_wall' ? {
                  upPlatform: (() => {
                    // 修复③b（实测 4000 确认）：出图目标平台只认 sellpoint_tier（卖点分层）的 platform。
                    // 旧逻辑"n7 所有上游里第一个带 platform 的人"会把 sku_crawler 的选品源平台（如 1688）
                    // 误当成出图目标平台显示（sku1→n7.image 这条边 + sku1.platform=1688 残留旧值）。
                    // 出图规格跟"卖点分层选的目标平台"走，不跟"选品爬虫选的来源平台"走。
                    const inbound = edges.filter((e) => e.target === node.id);
                    // 1) 直接上游：只认 sellpoint_tier 的 platform（sku_crawler 的 platform 是选品源，跳过）
                    for (const upEdge of inbound) {
                      const upNode = (nodes as any[]).find((nn) => nn.id === upEdge.source);
                      if (!upNode) continue;
                      if (upNode.type === 'sku_crawler') continue; // 选品爬虫，不是出图目标
                      const p = upNode.data?.params?.platform;
                      if (p && String(p)) return String(p);
                    }
                    // 2) 回溯上游（最多 3 跳）：只认 sellpoint_tier / batch_image 的 platform 参数，跳过 sku_crawler
                    const visited = new Set<string>([node.id]);
                    let frontier = inbound.map((e) => e.source);
                    for (let hop = 0; hop < 3 && frontier.length > 0; hop++) {
                      const next: string[] = [];
                      for (const srcId of frontier) {
                        if (visited.has(srcId)) continue;
                        visited.add(srcId);
                        const upNode = (nodes as any[]).find((nn) => nn.id === srcId);
                        if (!upNode) continue;
                        if (upNode.type === 'sku_crawler') continue; // 选品爬虫，不是出图目标
                        const p = upNode.data?.params?.platform;
                        if (p && String(p)) return String(p);
                        edges.filter((e) => e.target === srcId).forEach((e) => next.push(e.source));
                      }
                      frontier = next;
                    }
                    // 3) 兜底：任一上游执行结果里的 platformKey（跳过 sku_crawler 的 result；已删国内平台值不再采纳）
                    const REMOVED_PK = ['淘宝', '天猫', '京东', '拼多多', '抖音小店', '快手小店', '1688', '苏宁易购', '小红书'];
                    for (const upEdge of inbound) {
                      const upNode = (nodes as any[]).find((nn) => nn.id === upEdge.source);
                      if (upNode?.type === 'sku_crawler') continue; // 选品爬虫，跳过
                      const upRes: any = executionResults[upEdge.source]?.result?.value ?? executionResults[upEdge.source]?.tiered?.value ?? {};
                      const pk = upRes.platformKey ?? upRes.platform;
                      if (pk && String(pk) && !REMOVED_PK.includes(String(pk))) return String(pk);
                    }
                    return String((node.data as any)?.upPlatform ?? '');
                  })(),
                  upTieredN: (() => {
                    // 1) 上游执行结果里的 tiered N（sellpoint_tier 的 tiered.value.N）
                    const inbound = edges.filter((e) => e.target === node.id);
                    for (const upEdge of inbound) {
                      const upRes: any = executionResults[upEdge.source]?.tiered?.value ?? executionResults[upEdge.source]?.result?.value ?? {};
                      const n1 = Number(upRes.N ?? upRes.nMax ?? 0);
                      if (n1 > 0) return n1;
                    }
                    // 2) 回溯找 sellpoint_tier 节点（带 platform 参数）
                    const visited = new Set<string>([node.id]);
                    let frontier = inbound.map((e) => e.source);
                    for (let hop = 0; hop < 3 && frontier.length > 0; hop++) {
                      const next: string[] = [];
                      for (const srcId of frontier) {
                        if (visited.has(srcId)) continue;
                        visited.add(srcId);
                        const upNode = (nodes as any[]).find((nn) => nn.id === srcId);
                        if (!upNode) continue;
                        // 该节点就是 sellpoint_tier（带 platform 参数 + tiered 执行结果）
                        const pKey = String(upNode.data?.params?.platform ?? '');
                        const tieredVal: any = executionResults[srcId]?.tiered?.value;
                        if (tieredVal && Number(tieredVal.N ?? 0) > 0) return Number(tieredVal.N);
                        if (pKey) {
                          const spec = { 亚马逊: 9, 速卖通: 6, Shopee: 9, Temu: 10, Lazada: 8, 'TikTok Shop': 9, eBay: 24, Ozon: 15, 美客多: 10, Daraz: 8 } as Record<string, number>;
                          const n2 = spec[pKey];
                          if (n2) return n2;
                        }
                        edges.filter((e) => e.target === srcId).forEach((e) => next.push(e.source));
                      }
                      frontier = next;
                    }
                    // 3) 结果墙：上游 batch_image 的 result.total
                    for (const upEdge of inbound) {
                      const upRes: any = executionResults[upEdge.source]?.result?.value ?? {};
                      const n3 = Number(upRes.total ?? 0);
                      if (n3 > 0) return n3;
                    }
                    return 0;
                  })(),
                } : {}),
                ...(node.type === 'output' ? {
                  preview: outputPreviews[node.id] ?? [],
                  pending: outputPending[node.id] ?? false,
                  error: outputErrors[node.id] ?? null,
                } : {}),
              },
            }))}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            onNodeClick={(event, node) => {
              if (event.shiftKey) {
                selectNode(node.id, true);
                setSelectedNodeId(null);
              } else {
                setSelectedNodeId(node.id);
                selectNode(node.id, false);
              }
            }}
            onNodeDoubleClick={(event, node) => {
              // 双击编辑节点标签（Electron 不支持 window.prompt，改用自定义弹层）
              const currentLabel = node.data?.label || node.type;
              const newLabel = typeof prompt === 'function' ? prompt("编辑节点名称:", currentLabel) : null;
              if (newLabel !== null && newLabel.trim()) {
                setNodesWithHistory((nds) =>
                  nds.map((n) =>
                    n.id === node.id
                      ? {
                          ...n,
                          data: {
                            ...n.data,
                            label: newLabel.trim(),
                          },
                        }
                      : n
                  )
                );
                toast.success("节点名称已更新");
              }
            }}
            onMouseDown={(event) => {
              // 在空白处开始框选
              if (!(event.target as HTMLElement).closest('.react-flow__node')) {
                const reactFlowBounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
                startBoxSelect(event.clientX - reactFlowBounds.left, event.clientY - reactFlowBounds.top);
              }
            }}
            onMouseMove={(event) => {
              if (isBoxSelecting) {
                const reactFlowBounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
                updateBoxSelect(event.clientX - reactFlowBounds.left, event.clientY - reactFlowBounds.top);
              }
            }}
            onMouseUp={(event) => {
              if (isBoxSelecting) {
                const result = finishBoxSelect();
                if (result) {
                  // 将框选选中的节点加入选中状态
                  boxSelectedNodeIds.forEach(id => selectNode(id, true));
                }
              }
              triggerCanvasActivity();
            }}
            onEdgeClick={(event, edge) => {
              setSelectedNodeId(null);
              const items = [
                { id: "delete_edge", label: "删除连线", icon: "🗑", action: () => setEdgesWithHistory(eds => eds.filter(e => e.id !== edge.id)) },
                { id: "separator1", separator: true },
                { id: "edit_edge", label: "编辑连线", icon: "✏️", action: () => toast.info("编辑连线功能开发中") },
              ];
              setContextMenu({ x: event.clientX, y: event.clientY, items });
            }}
            onPaneClick={(event) => {
              // 只在点击空白处时取消选择
              if (!(event.target as HTMLElement).closest('.react-flow__node')) {
                setSelectedNodeId(null);
              }
            }}
            onDrop={onDropNode}
            onDragOver={(e) => e.preventDefault()}
            onInit={(instance) => setReactFlowInstance(instance)}
            fitView
            minZoom={0.1}
            maxZoom={5}
            defaultEdgeOptions={{
              type: 'smoothbezier',
              animated: false,
              style: { stroke: "#58a6ff", strokeWidth: 2 },
              markerEnd: { type: "arrowclosed" as any, color: "#58a6ff" },
            }}
            edgeTypes={edgeTypes}
            connectionRadius={20}
            isValidConnection={(connection) => {
              // 允许所有类型的连接
              return true;
            }}
            fitViewOptions={{ padding: 0.2 }}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#30363d" />
            <Controls 
              showZoom={true}
              showFitView={true}
              position="bottom-left"
            />
            <MiniMapEnhanced
              nodes={nodes}
              edges={edges}
              show={isCanvasActive}
              nodeColors={{
                start: "#10b981",
                material_input: "#3b82f6",
                prompt: "#8b5cf6",
                params: "#f59e0b",
                model: "#8b5cf6",
                output: "#10b981",
                llm: "#8b5cf6",
                planner: "#e91e63",
                image_gen: "#f43f5e",
                image_params: "#f43f5e",
                video_gen: "#f43f5e",
                video_params: "#f43f5e",
                human_input: "#f59e0b",
                constant: "#f59e0b",
              }}
            />
          </ReactFlow>

          {/* 选中框 */}
          {isBoxSelecting && selectionBox && (
            <div
              style={{
                position: "absolute",
                left: Math.min(selectionBox.start.x, selectionBox.end.x),
                top: Math.min(selectionBox.start.y, selectionBox.end.y),
                width: Math.abs(selectionBox.end.x - selectionBox.start.x),
                height: Math.abs(selectionBox.end.y - selectionBox.start.y),
                border: "1px dashed rgba(187, 134, 252, 0.7)",
                background: "rgba(187, 134, 252, 0.1)",
                pointerEvents: "none",
                zIndex: 100,
              }}
            />
          )}
          
          {/* 框选矩形 */}
          {isBoxSelecting && boxStart && boxCurrent && (
            <div
              style={{
                position: "absolute",
                left: Math.min(boxStart.x, boxCurrent.x),
                top: Math.min(boxStart.y, boxCurrent.y),
                width: Math.abs(boxCurrent.x - boxStart.x),
                height: Math.abs(boxCurrent.y - boxStart.y),
                border: "2px dashed rgba(187, 134, 252, 0.9)",
                background: "rgba(187, 134, 252, 0.15)",
                pointerEvents: "none",
                zIndex: 100,
              }}
            >
              {/* 显示选框尺寸 */}
              <div style={{
                position: "absolute",
                bottom: -18,
                right: 0,
                background: "rgba(0,0,0,0.7)",
                color: "#DDD",
                fontSize: 10,
                padding: "1px 4px",
                borderRadius: 2,
                whiteSpace: "nowrap",
              }}>
                {Math.round(Math.abs(boxCurrent.x - boxStart.x))} × {Math.round(Math.abs(boxCurrent.y - boxStart.y))}
              </div>
            </div>
          )}
          
          {/* 分组边框 */}
          {groups.map(group => (
            <div
              key={group.id}
              style={{
                position: "absolute",
                left: group.position.x,
                top: group.position.y,
                width: group.size.width,
                height: group.collapsed ? 30 : group.size.height,
                border: `2px solid ${group.color}`,
                borderRadius: 8,
                background: `${group.color}15`,
                pointerEvents: "none",
                zIndex: 50,
                transition: "all 0.2s ease",
              }}
            >
              {/* 分组标题栏 */}
              <div
                style={{
                  position: "absolute",
                  top: -12,
                  left: 10,
                  background: group.color,
                  color: "#202020",
                  fontSize: 10,
                  fontWeight: 600,
                  padding: "1px 8px",
                  borderRadius: 10,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleGroup(group.id);
                }}
                title="双击折叠/展开"
              >
                {group.label} ({group.nodeIds.length})
              </div>
              
              {/* 分组操作提示 */}
              {!group.collapsed && selectedGroupId === group.id && (
                <div style={{
                  position: "absolute",
                  top: 4,
                  right: 8,
                  display: "flex",
                  gap: 4,
                }}>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteGroup(group.id);
                    }}
                    style={{
                      background: "rgba(0,0,0,0.5)",
                      border: "none",
                      color: "#fff",
                      fontSize: 9,
                      padding: "1px 4px",
                      borderRadius: 3,
                      cursor: "pointer",
                    }}
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          ))}
          
          {/* 选中节点高亮提示 */}
          {selectedNodeIds.size > 0 && (
            <div style={{
              position: "absolute",
              bottom: 60,
              left: "50%",
              transform: "translateX(-50%)",
              background: "rgba(187, 134, 252, 0.9)",
              color: "#fff",
              padding: "4px 12px",
              borderRadius: 12,
              fontSize: 11,
              fontWeight: 500,
              zIndex: 100,
              boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
              pointerEvents: "none",
            }}>
              已选中 {selectedNodeIds.size} 个节点 · Delete 删除 · Ctrl+C 复制 · Ctrl+V 粘贴
            </div>
          )}

          {!sidebarCollapsed && selectedNode && (
            <NodeSidebar
              node={selectedNode}
              onChange={(updated) => setNodesWithHistory((nds) => nds.map((n) => n.id === updated.id ? updated : n))}
              onDisconnect={() => setSelectedNodeId(null)}
            />
          )}

          {showTaskCenter && (
            <TaskCenterPanel onClose={() => setShowTaskCenter(false)} />
          )}

          {/* Side Panel - 右侧可折叠面板 */}
          <SidePanel
            execution={execution}
            nodeResults={executionResults}
            nodeIdStates={execution?.nodeIdStates || executionStates || {}}
            collapsed={sidePanelCollapsed}
            onToggle={setSidePanelCollapsed}
            onRegenerate={handleRegenerate}
            onLoadExecution={handleLoadExecution}
            executionId={lastExecutionIdRef.current ?? undefined}
          />
        </div>
      </div>

      {/* Floating UI */}
      <ShortcutHint />
      {!showWelcome && <OnboardingGuide />}
      <CollaborationBadge collaborators={collaborators as any} />
      
      {/* FAB */}
      <FloatingActionFAB
        onRunWorkflow={handleRunWorkflow}
        onCreateTask={() => setShowTaskCenter(true)}
        onAddNode={addNode}
        isRunning={isRunning}
        onShowVersionHistory={() => setShowVersionHistory(true)}
        onExport={() => setShowExport(true)}
      />

      {/* Mobile Navigation */}
      {isMobile && (
        <MobileNavigation
          onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
          onToggleTaskCenter={() => setShowTaskCenter(!showTaskCenter)}
          onToggleSettings={() => setShowSettings(!showSettings)}
          onToggleVersionHistory={() => setShowVersionHistory(!showVersionHistory)}
          onToggleExport={() => setShowExport(!showExport)}
        />
      )}

      {/* Modals */}
      {showShortcuts && (
        <ShortcutsPanel onClose={() => setShowShortcuts(false)} />
      )}
      {showVersionHistory && (
        <VersionHistoryPanel
          versions={versions}
          currentVersionId={currentVersionId}
          onRestore={(version) => {
            setNodesWithHistory(version.nodes);
            setEdgesWithHistory(version.edges);
            toast.info(`已恢复到版本: ${version.name}`);
            setShowVersionHistory(false);
          }}
          onDelete={(id) => {
            setVersions(vs => vs.filter(v => v.id !== id));
          }}
          onClose={() => setShowVersionHistory(false)}
        />
      )}
      {showExport && (
        <ExportPanel
          nodes={nodes}
          edges={edges}
          workflowName={workflowName}
          onClose={() => setShowExport(false)}
          onExport={(options) => console.log('Exported with options:', options)}
        />
      )}
      {showThemeStore && (
        <ThemeStore
          onClose={() => setShowThemeStore(false)}
          currentTheme={theme}
          onApplyTheme={(t) => {
            applyTheme(t);
            setShowThemeStore(false);
          }}
        />
      )}
      
      {/* 没配置 Key 时的显眼提示：直接通往设置面板 */}
      {keyHint.needSetup && !keyHint.dismissed && !showSettings && (
        <div style={{
          position: 'fixed', top: 88, left: '50%', transform: 'translateX(-50%)',
          zIndex: 9997, display: 'flex', alignItems: 'center', gap: 12,
          background: '#1b2138', border: '1px solid #4f7cff66', borderRadius: 10,
          padding: '10px 14px', boxShadow: '0 8px 28px rgba(0,0,0,0.45)',
          color: '#e6edf3', fontSize: 13,
        }}>
          <span style={{ display: "inline-flex", color: "#d29922" }}><Icon name="key" size={18} /></span>
          <span>还没配置 API Key，出图会失败。</span>
          <button
            onClick={() => { setSettingsTab('general'); setShowSettings(true); }}
            style={{ background: '#4f7cff', color: '#fff', border: 'none', borderRadius: 6,
                     padding: '6px 12px', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}
          >
            去填 Key
          </button>
          <button
            onClick={() => {
              try { localStorage.setItem("pinxiang-keyhint-dismissed", "1"); } catch {}
              setKeyHint((s) => ({ ...s, dismissed: true }));
            }}
            style={{ background: 'none', border: 'none', color: '#8b949e', cursor: 'pointer', fontSize: 16 }}
            title="稍后再说"
          >
            ✕
          </button>
        </div>
      )}

      {showSettings && (
        <SettingsPanel
          activeTab={settingsTab}
          onClose={() => { setShowSettings(false); setSettingsTab("general"); }}
        />
      )}

      {/* P2: 额度预警弹窗 */}
      {quotaWarning && !quotaWarning.dismissed && (
        <div style={{
          position: 'fixed', top: 20, right: 20, zIndex: 9999,
          background: '#1c1c1e', border: '1px solid #f97316', borderRadius: 12,
          padding: '14px 18px', maxWidth: 380, boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          color: '#e6edf3', fontSize: 13,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <span style={{ fontSize: 18 }}>⚠️</span>
            <strong style={{ color: '#f97316' }}>API Key 未配置预警</strong>
            <button onClick={() => setQuotaWarning(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#8b949e', cursor: 'pointer', fontSize: 16 }}>✕</button>
          </div>
          <div style={{ marginBottom: 10, color: '#8b949e', fontSize: 12 }}>
            以下 Provider 未配置 API Key，出图/抠图将失败：
          </div>
          <div style={{ maxHeight: 200, overflowY: 'auto' }}>
            {quotaWarning.providers.map((p: any, i: number) => (
              <div key={i} style={{ padding: '6px 8px', background: 'rgba(249,115,22,0.1)', borderRadius: 6, marginBottom: 4, fontSize: 12 }}>
                <span style={{ color: '#f97316' }}>●</span> {p.name} <span style={{ color: '#8b949e' }}>({p.providerId})</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 10, fontSize: 11, color: '#8b949e' }}>
            提示：在「全局 API 配置」中填写对应 Key 即可解决
          </div>
        </div>
      )}
      {/* Toasts */}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
      
      {/* Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}

      {showWelcome && (
        <WelcomeScreen
          workflows={workflows || []}
          lastId={(() => { try { return localStorage.getItem("pinxiang:lastWorkflow"); } catch { return null; } })()}
          version={(window as any)?.appVersion}
          onOpen={openWorkflowFromHome}
          onNew={startBlankWorkflow}
          onImport={openFromHome}
          onClose={() => { try { localStorage.setItem("pinxiang:homeSeen", "1"); } catch {} setShowWelcome(false); }}
        />
      )}
    </div>
    </ConnectDoubleClickContext.Provider>
    </NodeUpdateContext.Provider>
    </ProviderKeyManagerProvider>
  );
}
