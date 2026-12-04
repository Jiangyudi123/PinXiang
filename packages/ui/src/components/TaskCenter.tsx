import React, { useState, useEffect } from "react";
import { STATUS_COLOR, STATUS_LABEL, THEME } from "../theme/index.ts";
import type { TaskItem } from "../types.ts";

interface Props {
  executions: TaskItem[];
  onRefresh: () => void;
  onCancel: (id: string) => void;
  onDelete: (id: string) => void;
  onViewTask: (id: string) => void;
  onRetry?: (executionId: string) => void;
}

export function TaskCenter({ executions, onRefresh, onCancel, onDelete, onViewTask, onRetry }: Props) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");

  const filtered = executions
    .filter(t => filter === "all" || t.status === filter)
    .filter(t => !search || t.prompt?.toLowerCase().includes(search.toLowerCase()) || t.taskId?.includes(search));

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span style={styles.title}>任务中心</span>
        <span style={styles.count}>{filtered.length} 个任务</span>
        <button style={styles.refreshBtn} onClick={onRefresh}>刷新</button>
      </div>

      {/* Filter & Search */}
      <div style={styles.filters}>
        {["all", "pending", "running", "success", "error"].map(f => (
          <button
            key={f}
            style={{ ...styles.filterBtn, ...(filter === f ? styles.filterBtnActive : {}) }}
            onClick={() => setFilter(f)}
          >
            {f === "all" ? "全部" : STATUS_LABEL[f] || f}
          </button>
        ))}
        <input
          type="text"
          placeholder="搜索任务..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={styles.searchInput}
        />
      </div>

      {/* List */}
      <div style={styles.list}>
        {filtered.length === 0 ? (
          <div style={styles.empty}>暂无任务</div>
        ) : (
          filtered.map(task => (
            <div key={task.executionId || task.taskId} style={styles.card}>
              <div style={styles.cardHeader}>
                <span style={styles.statusBadge(task.status)}>
                  {STATUS_LABEL[task.status] || task.status}
                </span>
                <span style={styles.time}>
                  {task.startedAt ? new Date(task.startedAt).toLocaleString() : ""}
                </span>
              </div>
              
              <div style={styles.cardBody}>
                {task.prompt && (
                  <div style={styles.prompt}>{task.prompt.slice(0, 60)}{task.prompt.length > 60 ? "..." : ""}</div>
                )}
                {task.errorMessage && (
                  <div style={styles.error}>{task.errorMessage}</div>
                )}
                {task.progress !== undefined && (
                  <div style={styles.progress}>
                    <div style={styles.progressbar(task.status)}>
                      <div style={styles.progressFill(task.status)} />
                      <span style={styles.progressText}>{Math.round(task.progress)}%</span>
                    </div>
                  </div>
                )}
              </div>

              <div style={styles.cardFooter}>
                <button style={styles.viewBtn} onClick={() => onViewTask(task.executionId || task.taskId || "")}>查看</button>
                {task.status === "running" && (
                  <button style={styles.cancelBtn} onClick={() => onCancel(task.executionId || task.taskId || "")}>取消</button>
                )}
                {task.status === "error" && onRetry && (
                  <button style={styles.retryBtn} onClick={() => onRetry(task.executionId || task.taskId || "")}>重试</button>
                )}
                <button style={styles.deleteBtn} onClick={() => onDelete(task.executionId || task.taskId || "")}>删除</button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    width: 360,
    background: THEME.bg.card,
    borderLeft: `1px solid ${THEME.border.default}`,
    display: "flex",
    flexDirection: "column" as const,
    height: "100%",
  } as React.CSSProperties,
  header: {
    padding: "12px 16px",
    borderBottom: `1px solid ${THEME.border.default}`,
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  } as React.CSSProperties,
  title: {
    fontSize: THEME.fontSize.lg,
    fontWeight: 700,
    color: THEME.text.primary,
  } as React.CSSProperties,
  count: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.muted,
    background: THEME.bg.elevated,
    padding: "2px 8px",
    borderRadius: THEME.radius.xl,
  } as React.CSSProperties,
  refreshBtn: {
    padding: "4px 10px",
    borderRadius: THEME.radius.md,
    border: `1px solid ${THEME.border.default}`,
    background: THEME.bg.secondary,
    color: THEME.text.secondary,
    fontSize: THEME.fontSize.xs,
    cursor: "pointer",
  } as React.CSSProperties,
  filters: {
    display: "flex",
    gap: 6,
    padding: "10px 16px",
    borderBottom: `1px solid ${THEME.border.default}`,
    flexWrap: "wrap" as const,
  } as React.CSSProperties,
  filterBtn: {
    padding: "3px 10px",
    borderRadius: THEME.radius.xl,
    border: "none",
    background: THEME.bg.secondary,
    color: THEME.text.secondary,
    fontSize: THEME.fontSize.xs,
    cursor: "pointer",
  } as React.CSSProperties,
  filterBtnActive: {
    background: THEME.color.accent + "33",
    color: THEME.color.accent,
  } as React.CSSProperties,
  searchInput: {
    marginLeft: "auto",
    padding: "4px 10px",
    borderRadius: THEME.radius.md,
    border: `1px solid ${THEME.border.default}`,
    background: THEME.bg.secondary,
    color: THEME.text.primary,
    fontSize: THEME.fontSize.xs,
    outline: "none",
  } as React.CSSProperties,
  list: {
    flex: 1,
    overflowY: "auto" as const,
    padding: 8,
  } as React.CSSProperties,
  empty: {
    padding: 24,
    textAlign: "center" as const,
    color: THEME.text.muted,
    fontSize: THEME.fontSize.sm,
  } as React.CSSProperties,
  card: {
    background: THEME.bg.secondary,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.lg,
    padding: 12,
    marginBottom: 8,
    transition: "border-color 0.15s",
  } as React.CSSProperties,
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  } as React.CSSProperties,
  statusBadge: (status: string) => ({
    fontSize: THEME.fontSize.xs,
    padding: "2px 8px",
    borderRadius: THEME.radius.xl,
    background: `${STATUS_COLOR[status] || THEME.text.muted}22`,
    color: STATUS_COLOR[status] || THEME.text.muted,
    fontWeight: 600,
  }) as React.CSSProperties,
  time: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.muted,
  } as React.CSSProperties,
  cardBody: {
    marginBottom: 8,
  } as React.CSSProperties,
  prompt: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.secondary,
    marginBottom: 4,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  } as React.CSSProperties,
  error: {
    fontSize: THEME.fontSize.xs,
    color: THEME.color.error,
    marginBottom: 4,
  } as React.CSSProperties,
  progress: {
    marginTop: 6,
  } as React.CSSProperties,
  progressbar: (status: string) => ({
    height: 4,
    borderRadius: THEME.radius.xl,
    background: THEME.bg.elevated,
    overflow: "hidden",
    position: "relative" as const,
  }) as React.CSSProperties,
  progressFill: (status: string) => ({
    height: "100%",
    borderRadius: THEME.radius.xl,
    background: status === "error" ? THEME.color.error : status === "success" ? THEME.color.success : THEME.color.info,
    transition: "width 0.3s",
  }) as React.CSSProperties,
  progressText: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.muted,
    float: "right" as const,
    marginTop: 2,
  } as React.CSSProperties,
  cardFooter: {
    display: "flex",
    gap: 6,
    borderTop: `1px solid ${THEME.border.subtle}`,
    paddingTop: 8,
  } as React.CSSProperties,
  viewBtn: {
    flex: 1,
    padding: "4px 0",
    borderRadius: THEME.radius.md,
    border: `1px solid ${THEME.border.default}`,
    background: THEME.bg.card,
    color: THEME.text.secondary,
    fontSize: THEME.fontSize.xs,
    cursor: "pointer",
  } as React.CSSProperties,
  cancelBtn: {
    padding: "4px 8px",
    borderRadius: THEME.radius.md,
    border: "none",
    background: THEME.color.error + "22",
    color: THEME.color.error,
    fontSize: THEME.fontSize.xs,
    cursor: "pointer",
  } as React.CSSProperties,
  retryBtn: {
    padding: "4px 8px",
    borderRadius: THEME.radius.md,
    border: "none",
    background: THEME.color.info + "22",
    color: THEME.color.info,
    fontSize: THEME.fontSize.xs,
    cursor: "pointer",
  } as React.CSSProperties,
  deleteBtn: {
    padding: "4px 8px",
    borderRadius: THEME.radius.md,
    border: "none",
    background: "transparent",
    color: THEME.text.muted,
    fontSize: THEME.fontSize.xs,
    cursor: "pointer",
  } as React.CSSProperties,
};
