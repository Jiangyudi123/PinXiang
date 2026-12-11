import React, { useState } from "react";
import { Icon } from "./Icon.tsx";
import { ExecutionLogPanel } from "./ExecutionLogPanel.tsx";
import { ResultPreview } from "./ResultPreview.tsx";
import { StatsPanel } from "./StatsPanel.tsx";
import type { ExecutionResult } from "../types.ts";

interface SidePanelProps {
  execution: ExecutionResult | null;
  nodeResults: Record<string, Record<string, any>>;
  nodeIdStates: Record<string, any>;
  collapsed: boolean;
  onToggle: (collapsed: boolean) => void;
  onHumanInputAction?: (inputKey: string, action: string, comment?: string) => void;
  onRegenerate?: (nodeId: string) => void;
  onCancelExecution?: () => void;
  executionId?: string;
  onLoadExecution?: (executionId: string) => void;
}

type TabType = "stats" | "queue" | "history" | "results" | "logs";

export function SidePanel({
  execution,
  nodeResults,
  nodeIdStates,
  collapsed,
  onToggle,
  onHumanInputAction,
  onRegenerate,
  onCancelExecution,
  executionId,
  onLoadExecution,
}: SidePanelProps) {
  const [activeTab, setActiveTab] = useState<TabType>("stats");
  const [historySearch, setHistorySearch] = useState("");
  const [queueFilter, setQueueFilter] = useState<"all" | "pending" | "running">("all");
  const [autoScroll, setAutoScroll] = useState(true);
  // 真实执行历史（从 /api/executions/history 拉取，替代原写死空数组）
  const [historyItems, setHistoryItems] = useState<Array<{ id: string; status: "success" | "error" | "running"; nodes: number; time: string }>>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [refreshHistory, setRefreshHistory] = useState(0);

  // 切换到历史 tab 时拉取真实执行记录
  React.useEffect(() => {
    if (activeTab !== "history") return;
    let cancelled = false;
    setHistoryLoading(true);
    fetch("/api/executions/history?limit=30")
      .then(r => (r.ok ? r.json() : []))
      .then(data => {
        if (cancelled) return;
        const items = Array.isArray(data) ? data : (data.data ?? []);
        setHistoryItems(
          items.map((it: any) => ({
            id: String(it.executionId ?? it.id ?? ""),
            status: it.status === "success" ? "success" : it.status === "error" ? "error" : "running",
            nodes: Number(it.nodeCount ?? it.nodes ?? 0),
            time: new Date(it.startedAt ?? it.createdAt ?? Date.now()).toLocaleTimeString("zh-CN", { hour12: false }),
          })),
        );
        setHistoryLoading(false);
      })
      .catch(() => { if (!cancelled) setHistoryLoading(false); });
    return () => { cancelled = true; };
  }, [activeTab, refreshHistory]);

  const hasLogs = execution?.logs?.length > 0;
  const hasResults = Object.keys(nodeResults).length > 0;

  // 队列任务（按当前执行中节点状态推导；无真实队列后端时显示当前运行节点）
  const queueItems: Array<{ id: string; label: string; status: 'running' | 'pending' }> = React.useMemo(() => {
    const items: Array<{ id: string; label: string; status: 'running' | 'pending' }> = [];
    for (const [nodeId, st] of Object.entries(nodeIdStates ?? {})) {
      if (st?.status === 'running') {
        items.push({ id: nodeId, label: nodeId, status: 'running' });
      }
    }
    return items;
  }, [nodeIdStates]);

  // 统计面板用：从 /api/executions/history 拉最近 30 条，映射为 ExecutionResult[]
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
      } catch { /* 忽略 */ }
    })();
  }, [activeTab, refreshHistory]);

  // 任务中心删了记录 / 别处清了历史 -> 这里重新拉一次，避免统计面板显示已删除的记录
  React.useEffect(() => {
    const bump = () => setRefreshHistory((n) => n + 1);
    window.addEventListener("pinxiang:history-changed", bump);
    return () => window.removeEventListener("pinxiang:history-changed", bump);
  }, []);

  const executionHistory: ExecutionResult[] = statsExecutions;

  if (collapsed) {
    return (
      <div
        style={{
          position: "fixed",
          right: 0,
          top: 36, // 让开自绘标题栏
          bottom: 0,
          width: 48,
          background: "#161b22",
          borderLeft: "2px solid #30363d",
          display: "flex",
          flexDirection: "column" as const,
          alignItems: "center",
          justifyContent: "center",
          zIndex: 50,
          cursor: "pointer",
          gap: 8,
          boxShadow: "-2px 0 8px rgba(0,0,0,0.3)",
        }}
        onClick={() => onToggle(false)}
        title="点击展开面板"
      >
        {/* 展开按钮 - 更大更明显 */}
        <div style={{
          width: 40,
          height: 40,
          borderRadius: 8,
          border: "2px solid #30363d",
          background: "#21262d",
          color: "#58a6ff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 20,
          transition: "all 0.2s",
          boxShadow: "0 2px 8px rgba(0,0,0,0.4)",
        }}>
          ▶
        </div>
        <div style={{
          writingMode: "vertical-rl" as any,
          color: "#8b949e",
          fontSize: 11,
          letterSpacing: 1,
          fontWeight: 500,
        }}>
          面板
        </div>
      </div>
    );
  }

  return (
    <div style={{
      position: "fixed",
      right: 0,
      top: 36, // 让开自绘标题栏
      bottom: 0,
      width: 320,
      background: "#161b22",
      borderLeft: "1px solid #30363d",
      display: "flex",
      flexDirection: "column" as const,
      zIndex: 50,
      transition: "width 0.2s ease",
    }}>
      {/* 折叠按钮 - 放在左侧，避免和右上角设置按钮冲突 */}
      <button
        onClick={() => onToggle(true)}
        style={{
          position: "absolute",
          left: -20,
          top: "50%",
          transform: "translateY(-50%)",
          width: 24,
          height: 60,
          borderRadius: "8px 0 0 8px",
          border: "1px solid #30363d",
          borderBottom: "1px solid #30363d",
          background: "#21262d",
          color: "#58a6ff",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 12,
          transition: "all 0.2s",
          boxShadow: "-2px 0 8px rgba(0,0,0,0.3)",
          zIndex: 100,
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.background = "#30363d";
          (e.currentTarget as HTMLButtonElement).style.borderColor = "#58a6ff";
          (e.currentTarget as HTMLButtonElement).style.width = "28px";
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.background = "#21262d";
          (e.currentTarget as HTMLButtonElement).style.borderColor = "#30363d";
          (e.currentTarget as HTMLButtonElement).style.width = "24px";
        }}
        title="折叠面板 (点击收起)"
      >
        ◀
      </button>
      
      {/* 标题栏 */}
      <div style={{
        padding: "10px 12px",
        borderBottom: "1px solid #30363d",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        background: "#0d1117",
      }}>
        <span style={{ color: "#e6edf3", fontSize: 13, fontWeight: 500 }}>工作流面板</span>
      </div>

      {/* Tab 切换 */}
      <div style={{
        display: "flex",
        borderBottom: "1px solid #30363d",
        background: "#0d1117",
      }}>
        {[
          { id: "stats", label: "统计", icon: "chart" },
          { id: "results", label: "结果", icon: "image" },
          { id: "logs", label: "日志", icon: "fileText" },
          { id: "queue", label: "队列", icon: "clock" },
          { id: "history", label: "历史", icon: "calendar" },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as TabType)}
            style={{
              flex: 1,
              padding: "8px 4px",
              border: "none",
              borderBottom: activeTab === tab.id ? "2px solid #58a6ff" : "2px solid transparent",
              background: "transparent",
              color: activeTab === tab.id ? "#58a6ff" : "#8b949e",
              fontSize: 11,
              cursor: "pointer",
              display: "flex",
              flexDirection: "column" as const,
              alignItems: "center",
              gap: 2,
              transition: "all 0.15s",
            }}
          >
            <span><Icon name={tab.icon as any} size={14} /></span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab 内容 */}
      <div style={{ flex: 1, overflow: "hidden" }}>
        {/* 统计 Tab */}
        {activeTab === "stats" && (
          <div style={{ padding: 8, overflowY: "auto" as const, height: "100%" }}>
            <StatsPanel executions={executionHistory} />
            {executionHistory.length === 0 && (
              <div style={{
                textAlign: "center",
                color: "#6e7681",
                fontSize: 12,
                padding: "40px 16px",
              }}>
                暂无执行记录
              </div>
            )}
          </div>
        )}

        {/* 结果 Tab：打开时若还没有结果，但有上次执行 ID → 自动拉取，避免「跑完看不见」 */}
        {activeTab === "results" && Object.keys(nodeResults).length === 0 && executionId && onLoadExecution && (
          <AutoLoadExecution executionId={executionId} onLoad={onLoadExecution} />
        )}
        {/* 结果 Tab */}
        {activeTab === "results" && (
          <div style={{ height: "100%", overflow: "hidden" }}>
            <ResultPreview
              nodeResults={nodeResults}
              nodeIdStates={nodeIdStates}
              onRegenerate={onRegenerate}
              executionId={executionId}
            />
            {Object.keys(nodeResults).length === 0 && (
              <div style={{
                textAlign: "center",
                color: "#6e7681",
                fontSize: 12,
                padding: "40px 16px",
              }}>
                暂无结果
              </div>
            )}
          </div>
        )}

        {/* 日志 Tab */}
        {activeTab === "logs" && (
          <div style={{ height: "100%", overflow: "hidden" }}>
            <ExecutionLogPanel
              execution={execution}
              onHumanInputAction={onHumanInputAction}
              onAutoScroll={setAutoScroll}
            />
            {!hasLogs && (
              <div style={{
                textAlign: "center",
                color: "#6e7681",
                fontSize: 12,
                padding: "40px 16px",
              }}>
                暂无日志
              </div>
            )}
          </div>
        )}

        {/* 队列 Tab */}
        {activeTab === "queue" && (
          <div style={{ height: "100%", overflow: "hidden" }}>
            {queueItems.length > 0 ? (
              <>
                {queueItems.map(task => (
                  <div key={task.id} style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "8px",
                    borderBottom: "1px solid #21262d",
                  }}>
                    <span style={{
                      width: 10, height: 10, borderRadius: "50%",
                      background: task.status === "running" ? "#f1c40f" : task.status === "pending" ? "#8b949e" : "#3fb950",
                      animation: task.status === "running" ? "pulse 1.2s infinite" : undefined,
                      flexShrink: 0,
                    }} />
                    <span style={{ fontFamily: "monospace", fontSize: 10, color: "#8b949e", flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>
                      {task.label}
                    </span>
                    <span style={{ fontSize: 10, color: task.status === "running" ? "#f1c40f" : "#6e7681" }}>
                      {task.status === "running" ? "执行中" : task.status === "pending" ? "排队" : "完成"}
                    </span>
                  </div>
                ))}
                <style>{'@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}'}</style>
              </>
            ) : (
              <div style={{
                textAlign: "center",
                color: "#6e7681",
                fontSize: 12,
                padding: "40px 16px",
              }}>
                当前无排队任务
              </div>
            )}
          </div>
        )}

        {/* 历史 Tab */}
        {activeTab === "history" && (
          <div style={{ padding: 8, overflowY: "auto" as const, height: "100%" }}>
            <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
              <input
                type="text"
                placeholder="搜索执行 ID..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                style={{
                  flex: 1,
                  padding: "6px 10px",
                  border: "1px solid #30363d",
                  borderRadius: 4,
                  background: "#0d1117",
                  color: "#e6edf3",
                  fontSize: 11,
                  outline: "none",
                }}
              />
              <button
                onClick={() => setRefreshHistory(v => v + 1)}
                title="刷新"
                style={{
                  padding: "6px 10px",
                  border: "1px solid #30363d",
                  borderRadius: 4,
                  background: "#21262d",
                  color: "#8b949e",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                ⟳
              </button>
            </div>
            {historyLoading ? (
              <div style={{ textAlign: "center", color: "#6e7681", fontSize: 12, padding: "40px 16px" }}>
                加载中…
              </div>
            ) : historyItems.length === 0 ? (
              <div style={{ textAlign: "center", color: "#6e7681", fontSize: 12, padding: "40px 16px" }}>
                暂无执行历史
              </div>
            ) : (
              historyItems
                .filter(item => !historySearch || item.id.toLowerCase().includes(historySearch.toLowerCase()))
                .map(item => (
                  <div
                    key={item.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px",
                      borderBottom: "1px solid #21262d",
                      cursor: "pointer",
                      transition: "background 0.15s",
                    }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLDivElement).style.background = "#1f6feb22";
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLDivElement).style.background = "transparent";
                    }}
                    onClick={() => {
                      if (!onLoadExecution) return;
                      onLoadExecution(item.id);
                      setActiveTab("results");
                    }}
                    title="点击查看详情（需先选中工作流）"
                  >
                    <span style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: item.status === "success" ? "#10b981" : item.status === "error" ? "#ef4444" : "#f1c40f",
                      flexShrink: 0,
                    }} />
                    <span style={{ fontFamily: "monospace", fontSize: 10, color: "#8b949e", minWidth: 60, overflow: "hidden", textOverflow: "ellipsis" }}>
                      {item.id}
                    </span>
                    {item.nodes > 0 && (
                      <span style={{ fontSize: 10, color: "#8b949e" }}>{item.nodes} 节点</span>
                    )}
                    <span style={{ fontSize: 10, color: "#6e7681", marginLeft: "auto" }}>{item.time}</span>
                  </div>
                ))
            )}
          </div>
        )}
      </div>

      {/* 底部状态栏 */}
      <div style={{
        padding: "4px 8px",
        borderTop: "1px solid #30363d",
        background: "#0d1117",
        fontSize: 10,
        color: "#6e7681",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
      }}>
        {execution ? (
          <span>
            {Object.values(execution.nodeIdStates || {}).filter((s: any) => s.status === "success").length}/
            {Object.keys(execution.nodeIdStates || {}).length} 节点
          </span>
        ) : (
          <span>就绪</span>
        )}
        {onCancelExecution && (
          <button
            onClick={onCancelExecution}
            style={{
              fontSize: 10,
              padding: "2px 8px",
              border: "1px solid #ef4444",
              borderRadius: 4,
              background: "transparent",
              color: "#ef4444",
              cursor: "pointer",
            }}
          >
            ⏹ 取消
          </button>
        )}
      </div>
    </div>
  );
}
/** 结果标签自动补拉：只在「有执行 ID 但面板为空」时触发一次，避免死循环 */
function AutoLoadExecution({ executionId, onLoad }: { executionId: string; onLoad: (id: string) => void }) {
  const doneRef = React.useRef<string>("");
  React.useEffect(() => {
    if (doneRef.current === executionId) return;
    doneRef.current = executionId;
    onLoad(executionId);
  }, [executionId, onLoad]);
  return null;
}


