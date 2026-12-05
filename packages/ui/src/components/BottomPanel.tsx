import React, { useState } from "react";
import { EmojiIcon } from "./Icon.tsx";
import { ExecutionLogPanel } from "./ExecutionLogPanel.tsx";
import { ResultPreview } from "./ResultPreview.tsx";
import { QueuePanel } from "./QueuePanel.tsx";
import { StatsPanel } from "./StatsPanel.tsx";
import type { ExecutionResult } from "../types.ts";
import type { QueueTask } from "./QueuePanel.tsx";

interface Props {
  execution: ExecutionResult | null;
  nodeResults: Record<string, Record<string, any>>;
  nodeIdStates: Record<string, any>;
  onHumanInputAction?: (inputKey: string, action: string, comment?: string) => void;
  onRegenerate?: (nodeId: string) => void;
  onCancelExecution?: () => void;
  style?: React.CSSProperties;
}

type TabType = "stats" | "queue" | "history" | "results" | "logs";

export function BottomPanel({ 
  execution, 
  nodeResults, 
  nodeIdStates,
  onHumanInputAction,
  onRegenerate,
  onCancelExecution,
  style
}: Props) {
  const [activeTab, setActiveTab] = useState<TabType>("stats");
  const [collapsed, setCollapsed] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [queueFilter, setQueueFilter] = useState<"all" | "pending" | "running">("all");
  const [autoScroll, setAutoScroll] = useState(true);

  const [refresh, setRefresh] = useState(0);

  const hasLogs = execution?.logs?.length > 0;
  const hasResults = Object.keys(nodeResults).length > 0;

  // 统计面板用：从 /api/executions/history 拉最近 30 条
  const [statsExecutions, setStatsExecutions] = useState<ExecutionResult[]>([]);
  React.useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/executions/history?limit=30");
        if (!res.ok) return;
        const json = await res.json();
        const items: any[] = Array.isArray(json) ? json : (json.data ?? []);
        setStatsExecutions(items.map((it) => ({
          id: String(it.executionId ?? it.id ?? ""),
          status: it.status,
          createdAt: Number(it.startedAt ?? Date.now()),
          completedAt: Number(it.completedAt ?? 0) || undefined,
          errorMessage: it.errorMessage,
          nodeIdStates: it.nodeIdStates || undefined,
        } as ExecutionResult)));
      } catch { /* ignore */ }
    })();
  }, [refresh]);

  // 真实历史记录（替代原写死 mock）
  const historyItems = statsExecutions.map((it) => ({
    id: it.id,
    status: it.status,
    nodes: it.nodeIdStates ? Object.keys(it.nodeIdStates).length : 0,
    time: new Date(it.createdAt || 0).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }),
  })).filter(item =>
    !historySearch ||
    item.id.toLowerCase().includes(historySearch.toLowerCase())
  );

  // 真实队列：无后端队列，显示当前正在运行的节点
  const queueItems: QueueTask[] = Object.entries(nodeIdStates ?? {}).filter(([, s]: any) => s?.status === "running").map(([nodeId]) => ({
    id: String(nodeId),
    workflowId: "",
    workflowName: String(nodeId),
    status: "running" as const,
    priority: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    progress: 0,
  }));

  // 统计面板喂真实数据
  const executionHistory: ExecutionResult[] = statsExecutions;

  return (
    <div style={{
      position: "fixed",
      bottom: collapsed ? 0 : 0,
      left: 0,
      right: 0,
      background: "#161b22",
      borderTop: "1px solid #30363d",
      zIndex: 50,
      transition: "height 0.2s ease",
      overflow: "hidden",
      height: collapsed ? 32 : 200,
      ...style,
    }}>
      {/* Tab Header */}
      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "4px 10px",
        borderBottom: "1px solid #30363d",
        height: 32,
        flexShrink: 0,
        background: "#0d1117",
      }}>
        <div style={{ display: "flex", gap: 2 }}>
          {[
            { id: "stats", label: "统计", icon: "📊", count: null },
            { id: "results", label: "结果", icon: "🖼", count: hasResults },
            { id: "logs", label: "日志", icon: "📝", count: hasLogs },
            { id: "queue", label: "队列", icon: "⏳", count: queueItems.length },
            { id: "history", label: "历史", icon: "📅", count: historyItems.length },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => { setActiveTab(tab.id as TabType); setCollapsed(false); }}
              style={{
                ...styles.tab,
                background: activeTab === tab.id ? "#238636" : "transparent",
                color: activeTab === tab.id ? "#fff" : "#8b949e",
              }}
            >
              <span><EmojiIcon name={tab.icon} size={13} /></span>
              <span>{tab.label}</span>
              {Number(tab.count) > 0 && (
                <span style={styles.badge}>{tab.count}</span>
              )}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {execution && (
            <span style={{ fontSize: 10, color: "#8b949e" }}>
              {Object.values(execution.nodeIdStates || {}).filter((s: any) => s.status === "success").length}/
              {Object.keys(execution.nodeIdStates || {}).length} 节点
            </span>
          )}
          {onCancelExecution && (
            <button 
              onClick={onCancelExecution}
              style={styles.cancelBtn}
            >
              ⏹ 取消
            </button>
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            style={styles.collapseBtn}
          >
            {collapsed ? "▲" : "▼"}
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {!collapsed && (
        <div style={{ height: "calc(100% - 32px)", overflow: "hidden" }}>
          {/* 统计 Tab */}
          {activeTab === "stats" && (
            <StatsPanel executions={executionHistory} />
          )}

          {/* 结果 Tab */}
          {activeTab === "results" && (
            <ResultPreview
              nodeResults={nodeResults}
              nodeIdStates={nodeIdStates}
              onRegenerate={onRegenerate}
            />
          )}

          {/* 日志 Tab */}
          {activeTab === "logs" && (
            <div style={{ height: "100%", overflow: "hidden" }}>
              <ExecutionLogPanel
                execution={execution}
                onHumanInputAction={onHumanInputAction}
                onAutoScroll={setAutoScroll}
              />
            </div>
          )}

          {/* 队列 Tab */}
          {activeTab === "queue" && (
            <QueuePanel
              tasks={queueItems}
              onCancel={(id) => console.log("Cancel task:", id)}
              onPause={(id) => console.log("Pause task:", id)}
              onResume={(id) => console.log("Resume task:", id)}
              onPriorityChange={(id, priority) => console.log("Priority change:", id, priority)}
            />
          )}

          {/* 历史 Tab */}
          {activeTab === "history" && (
            <div style={{ padding: 8 }}>
              <input
                type="text"
                placeholder="搜索历史记录..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                style={styles.searchInput}
              />
              <div style={{ marginTop: 8 }}>
                {historyItems.map(item => (
                  <div key={item.id} style={styles.historyItem}>
                    <span style={{
                      ...styles.statusDot,
                      background: item.status === "success" ? "#10b981" : "#ef4444",
                    }} />
                    <span style={styles.historyId}>{item.id}</span>
                    <span style={styles.historyNodes}>{item.nodes} 节点</span>
                    <span style={styles.historyTime}>{item.time}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const styles = {
  tab: {
    display: "flex",
    alignItems: "center",
    gap: 4,
    padding: "4px 10px",
    border: "none",
    borderRadius: 4,
    cursor: "pointer",
    fontSize: 12,
    transition: "all 0.2s",
  },
  badge: {
    fontSize: 10,
    padding: "1px 4px",
    borderRadius: 8,
    background: "rgba(255,255,255,0.2)",
  },
  cancelBtn: {
    fontSize: 11,
    padding: "2px 8px",
    border: "1px solid #ef4444",
    borderRadius: 4,
    background: "transparent",
    color: "#ef4444",
    cursor: "pointer",
  },
  collapseBtn: {
    background: "none",
    border: "none",
    color: "#8b949e",
    cursor: "pointer",
    fontSize: 10,
    padding: "2px 4px",
  },
  searchInput: {
    width: "100%",
    padding: "6px 10px",
    border: "1px solid #30363d",
    borderRadius: 4,
    background: "#0d1117",
    color: "#e6edf3",
    fontSize: 12,
    outline: "none",
  },
  historyItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "6px 8px",
    borderBottom: "1px solid #21262d",
    fontSize: 11,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: "50%",
  },
  historyId: {
    fontFamily: "monospace",
    color: "#8b949e",
    minWidth: 60,
  },
  historyNodes: {
    color: "#8b949e",
  },
  historyTime: {
    color: "#8b949e",
    marginLeft: "auto",
  },
};
