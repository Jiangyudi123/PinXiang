import React, { useEffect, useRef, useState } from "react";
import { STATUS_COLOR, STATUS_LABEL, THEME } from "../theme/index.ts";
import type { ExecutionResult } from "../types.ts";
import { getLogLevelIcon, formatLogTime } from "../hooks/useWebSocket.ts";

interface Props {
  execution: ExecutionResult | null;
  onHumanInputAction?: (inputKey: string, action: string, comment?: string) => void;
  onAutoScroll?: (enabled: boolean) => void;
}

export function ExecutionLogPanel({ execution, onHumanInputAction, onAutoScroll }: Props) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [filter, setFilter] = React.useState<"all" | "info" | "warning" | "error">("all");
  const [search, setSearch] = React.useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!collapsed && execution?.logs && autoScroll) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [execution?.logs, collapsed, autoScroll]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    // 如果用户手动滚动，禁用自动滚动
    const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
    if (!isAtBottom && autoScroll) {
      setAutoScroll(false);
      onAutoScroll?.(false);
    }
  };

  const toggleAutoScroll = () => {
    setAutoScroll(!autoScroll);
    onAutoScroll?.(!autoScroll);
    if (!autoScroll && containerRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  };

  if (!execution || !execution.logs || execution.logs.length === 0) {
    return collapsed ? null : (
      <div style={styles.container}>
        <div style={styles.header}>
          <span style={styles.title}>执行日志</span>
          <span style={styles.empty}>暂无日志</span>
        </div>
      </div>
    );
  }

  const completedNodes = execution.nodeIdStates
    ? Object.values(execution.nodeIdStates).filter(s => s.status === "success").length
    : 0;
  const totalNodes = execution.nodeIdStates ? Object.keys(execution.nodeIdStates).length : 0;
  const runningNodes = execution.nodeIdStates
    ? Object.values(execution.nodeIdStates).filter(s => s.status === "running").length
    : 0;

  const filteredLogs = execution.logs
    .filter(log => filter === "all" || log.level === filter)
    .filter(log => !search || log.message?.toLowerCase().includes(search.toLowerCase()));

  return (
    <div style={{ ...styles.container, maxHeight: collapsed ? 48 : 320 }} ref={containerRef}>
      {/* Header */}
      <div style={styles.header} onClick={() => setCollapsed(!collapsed)}>
        <div style={styles.headerLeft}>
          <span style={styles.title}>执行日志</span>
          <span style={styles.badge(execution.status, THEME)}>
            {STATUS_LABEL[execution.status] || execution.status}
          </span>
          {totalNodes > 0 && (
            <span style={{ fontSize: THEME.fontSize.xs, color: THEME.color.info }}>
              {completedNodes}/{totalNodes} 节点完成 {runningNodes > 0 && `(${runningNodes} 运行中)`}
            </span>
          )}
        </div>
        <button style={styles.collapseBtn} onClick={(e) => { e.stopPropagation(); setCollapsed(!collapsed); }}>
          {collapsed ? "▲" : "▼"}
        </button>
      </div>

      {!collapsed && (
        <>
          {/* Pause Info */}
          {execution.paused && execution.pauseInfo && (
            <div style={styles.pauseBox}>
              <span style={{ fontSize: THEME.fontSize.sm, color: THEME.color.warning, fontWeight: 500 }}>
                ⏸ 等待人工审核
              </span>
              <span style={{ fontSize: THEME.fontSize.xs, color: THEME.color.warning }}>
                {execution.pauseInfo.description}
              </span>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button 
                  style={{ ...styles.actionBtn, background: THEME.color.success }}
                  onClick={() => onHumanInputAction?.(execution.pauseInfo!.inputKey, "approve")}
                >
                  ✓ 通过
                </button>
                <button 
                  style={{ ...styles.actionBtn, background: THEME.color.error }}
                  onClick={() => onHumanInputAction?.(execution.pauseInfo!.inputKey, "reject")}
                >
                  ✕ 拒绝
                </button>
              </div>
            </div>
          )}

          {/* Filter & Search */}
          <div style={styles.filterBar}>
            <div style={styles.filter}>
              {(["all", "info", "warning", "error"] as const).map((f) => (
                <button
                  key={f}
                  style={{ ...styles.filterBtn, ...(filter === f ? styles.filterBtnActive : {}) }}
                  onClick={() => setFilter(f)}
                >
                  {f === "all" ? "全部" : f === "info" ? "信息" : f === "warning" ? "警告" : "错误"}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="text"
                placeholder="搜索日志..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={styles.searchInput}
                onClick={(e) => e.stopPropagation()}
              />
              <button
                style={{
                  ...styles.autoScrollBtn,
                  background: autoScroll ? THEME.color.primary : "transparent",
                  color: autoScroll ? "#fff" : THEME.color.textSecondary,
                }}
                onClick={(e) => { e.stopPropagation(); toggleAutoScroll(); }}
                title={autoScroll ? "自动滚动已开启" : "自动滚动已暂停"}
              >
                {autoScroll ? "⬇" : "⬆"}
              </button>
            </div>
          </div>

          {/* Logs */}
          <div style={styles.logList}>
            {filteredLogs.length === 0 ? (
              <div style={styles.noResults}>未找到匹配的日志</div>
            ) : (
              filteredLogs.map((log, idx) => (
                <div
                  key={idx}
                  style={{
                    ...styles.logEntry,
                    borderLeft: `3px solid ${log.level === "error" ? THEME.color.error : log.level === "warning" ? THEME.color.warning : THEME.color.info}`,
                  }}
                >
                  <span style={styles.timestamp}>{formatLogTime(log.timestamp)}</span>
                  <span style={styles.logIcon}>{getLogLevelIcon(log.level)}</span>
                  <span style={styles.logMessage}>{log.message}</span>
                  {log.nodeId && (
                    <span style={styles.nodeTag}>{log.nodeId}</span>
                  )}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>
        </>
      )}
    </div>
  );
}

const styles = {
  container: {
    width: "100%",
    height: "100%",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column" as const,
    background: THEME.bg.primary,
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "6px 10px",
    borderBottom: `1px solid ${THEME.border.default}`,
    cursor: "pointer",
    userSelect: "none" as const,
    background: THEME.bg.secondary,
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  title: {
    fontSize: THEME.fontSize.sm,
    fontWeight: 600 as const,
    color: THEME.text.primary,
  },
  badge: (status: string, theme: any) => ({
    fontSize: THEME.fontSize.xs,
    padding: "1px 6px",
    borderRadius: 4,
    background: status === "success" ? theme.color.success + "20" : status === "error" ? theme.color.error + "20" : theme.color.warning + "20",
    color: status === "success" ? theme.color.success : status === "error" ? theme.color.error : theme.color.warning,
  }),
  empty: {
    fontSize: THEME.fontSize.sm,
    color: THEME.text.secondary,
  },
  collapseBtn: {
    background: "none",
    border: "none",
    color: THEME.text.secondary,
    cursor: "pointer",
    fontSize: THEME.fontSize.sm,
    padding: "2px 4px",
  },
  pauseBox: {
    margin: 8,
    padding: 8,
    background: `${THEME.color.warning}22`,
    border: `1px solid ${THEME.color.warning}`,
    borderRadius: THEME.radius.md,
  },
  filterBar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "4px 8px",
    borderBottom: `1px solid ${THEME.border.subtle}`,
    gap: 8,
  },
  filter: {
    display: "flex",
    gap: 4,
  },
  filterBtn: {
    fontSize: THEME.fontSize.xs,
    padding: "2px 8px",
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.xl,
    background: "transparent",
    color: THEME.text.secondary,
    cursor: "pointer",
  },
  filterBtnActive: {
    background: `${THEME.color.success}33`,
    borderColor: THEME.color.success,
    color: THEME.color.success,
  },
  searchInput: {
    fontSize: THEME.fontSize.xs,
    padding: "2px 8px",
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.sm,
    background: THEME.bg.secondary,
    color: THEME.text.primary,
    width: 120,
    outline: "none",
  },
  autoScrollBtn: {
    fontSize: THEME.fontSize.sm,
    padding: "2px 6px",
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.sm,
    cursor: "pointer",
    minWidth: 24,
  },
  logList: {
    flex: 1,
    overflow: "auto",
    padding: "4px 0",
  },
  logEntry: {
    display: "flex",
    alignItems: "flex-start",
    gap: 6,
    padding: "4px 10px",
    fontSize: THEME.fontSize.xs,
    borderBottom: `1px solid ${THEME.border.subtle}`,
  },
  timestamp: {
    fontFamily: "monospace",
    color: THEME.text.secondary,
    minWidth: 70,
  },
  logIcon: {
    minWidth: 16,
  },
  logMessage: {
    flex: 1,
    color: THEME.text.primary,
    wordBreak: "break-all" as const,
  },
  nodeTag: {
    fontSize: THEME.fontSize.xs,
    padding: "1px 4px",
    background: THEME.bg.elevated,
    borderRadius: THEME.radius.sm,
    color: THEME.text.secondary,
    marginLeft: 4,
  },
  noResults: {
    padding: 16,
    textAlign: "center" as const,
    color: THEME.text.secondary,
    fontSize: THEME.fontSize.sm,
  },
  actionBtn: {
    fontSize: THEME.fontSize.xs,
    padding: "4px 12px",
    border: "none",
    borderRadius: THEME.radius.md,
    color: "#fff",
    cursor: "pointer",
  },
};
