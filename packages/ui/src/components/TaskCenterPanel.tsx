import React, { useEffect, useState } from "react";
import { THEME } from "../theme/index.ts";

interface TaskItem {
  id: string;
  title: string;
  status: "pending" | "running" | "completed" | "failed";
  createdAt: number;
  updatedAt: number;
  progress?: number;
}

interface Props {
  onClose: () => void;
}

export function TaskCenterPanel({ onClose }: Props) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadTasks() {
    try {
      const res = await fetch("/api/executions/history?limit=30");
      if (!res.ok) { setTasks([]); return; }
      const json = await res.json();
      const items: any[] = Array.isArray(json) ? json : (json.data ?? []);
      const now = Date.now();
      const mapped: TaskItem[] = items
        .filter((it) => it && it.executionId)
        .slice(0, 20)
        .map((it) => {
          const startedAt = Number(it.startedAt ?? 0);
          const completed = it.status === "success" || it.status === "error";
          const status: TaskItem["status"] =
            it.status === "success" ? "completed" : it.status === "error" ? "failed" : "running";
          return {
            id: String(it.executionId),
            title: (it.workflowId ? it.workflowId.slice(0, 8) : "exec") + " 工作流",
            status,
            createdAt: startedAt,
            updatedAt: completed ? Number(it.completedAt ?? startedAt) : now,
            progress: it.status === "success" ? 100 : it.status === "error" ? undefined : Number(it.progress ?? 0),
          };
        });
      setTasks(mapped);
    } catch {
      setTasks([]);
    }
  }

  useEffect(() => {
    (async () => {
      await loadTasks();
      setLoading(false);
    })();
  }, []);

  /** 删除单条执行记录（后端真删） */
  async function handleDeleteOne(execId: string) {
    try {
      await fetch(`/api/executions/${execId}`, { method: "DELETE" });
      setTasks(prev => prev.filter(t => t.id !== execId));
      // 通知右侧统计面板重新拉数据（否则它还显示着刚删掉的那条）
      window.dispatchEvent(new Event("pinxiang:history-changed"));
    } catch { /* ignore */ }
  }

  /** 清空全部执行记录（后端真删，带确认） */
  async function handleClearAll() {
    if (!confirm(`确定清空全部 ${tasks.length} 条执行记录？此操作不可恢复。`)) return;
    try {
      await fetch("/api/executions/clear", { method: "POST" });
      setTasks([]);
      window.dispatchEvent(new Event("pinxiang:history-changed"));
    } catch { /* ignore */ }
  }

  const statusConfig = {
    pending: { color: "#f59e0b", label: "待执行" },
    running: { color: "#3b82f6", label: "执行中" },
    completed: { color: "#10b981", label: "已完成" },
    failed: { color: "#ef4444", label: "失败" },
  };

  const formatTime = (ts: number) => {
    const diff = Date.now() - ts;
    if (diff < 60000) return "刚刚";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
    return `${Math.floor(diff / 3600000)}小时前`;
  };

  return (
    <div style={{
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      width: 360,
      background: THEME.bg.card,
      borderLeft: `1px solid ${THEME.border.default}`,
      zIndex: 50,
      display: "flex",
      flexDirection: "column" as const,
    }}>
      {/* Header */}
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "12px 16px",
        borderBottom: `1px solid ${THEME.border.default}`,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 16 }}>📋</span>
          <span style={{ fontSize: 14, fontWeight: 600, color: THEME.text.primary }}>任务中心</span>
          <span style={{ fontSize: 11, color: THEME.text.muted, background: THEME.bg.secondary, padding: "2px 8px", borderRadius: 10 }}>
            {tasks.length}
          </span>
        </div>
        <button onClick={onClose} style={{
          background: "transparent",
          border: "none",
          color: THEME.text.muted,
          fontSize: 20,
          cursor: "pointer",
          padding: "0 4px",
        }}>×</button>
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: "auto" as const, padding: 12 }}>
        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: 24 }}>
            <div style={{ fontSize: 12, color: THEME.text.muted }}>加载中...</div>
          </div>
        ) : tasks.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column" as const, alignItems: "center", justifyContent: "center", padding: 40, gap: 12 }}>
            <div style={{ fontSize: 48, opacity: 0.3 }}>📭</div>
            <div style={{ fontSize: 13, color: THEME.text.muted, textAlign: "center" }}>暂无任务</div>
            <div style={{ fontSize: 11, color: THEME.text.muted }}>创建一个工作流并运行以生成任务</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column" as const, gap: 8 }}>
            {tasks.map(task => {
              const config = statusConfig[task.status];
              return (
                <div key={task.id} style={{
                  padding: 12,
                  background: THEME.bg.secondary,
                  border: `1px solid ${THEME.border.subtle}`,
                  borderRadius: THEME.radius.md,
                  transition: "all 0.15s",
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLDivElement).style.borderColor = THEME.color.accent;
                  (e.currentTarget as HTMLDivElement).style.background = THEME.bg.elevated;
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLDivElement).style.borderColor = THEME.border.subtle;
                  (e.currentTarget as HTMLDivElement).style.background = THEME.bg.secondary;
                }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: THEME.text.primary, marginBottom: 2 }}>
                        {task.title}
                      </div>
                      <div style={{ fontSize: 11, color: THEME.text.muted }}>
                        {formatTime(task.createdAt)}
                      </div>
                    </div>
                    <span style={{
                      fontSize: 10,
                      padding: "2px 8px",
                      borderRadius: 10,
                      background: config.color + "22",
                      color: config.color,
                      fontWeight: 600,
                      whiteSpace: "nowrap" as const,
                    }}>
                      {config.label}
                    </span>
                    <button
                      title="删除此记录"
                      onClick={(e) => { e.stopPropagation(); handleDeleteOne(task.id); }}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: THEME.text.muted,
                        fontSize: 14,
                        cursor: "pointer",
                        padding: "2px 4px",
                        lineHeight: 1,
                        marginLeft: 4,
                      }}
                      onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = "#ef4444"; }}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = THEME.text.muted; }}
                    >🗑</button>
                  </div>
                  
                  {/* Progress bar */}
                  {task.status === "running" && task.progress != null && (
                    <div style={{ marginBottom: 8 }}>
                      <div style={{
                        height: 4,
                        background: THEME.bg.elevated,
                        borderRadius: 2,
                        overflow: "hidden",
                      }}>
                        <div style={{
                          height: "100%",
                          width: `${task.progress}%`,
                          background: config.color,
                          borderRadius: 2,
                          transition: "width 0.3s ease",
                        }} />
                      </div>
                      <div style={{ fontSize: 10, color: THEME.text.muted, marginTop: 4 }}>
                        {task.progress}% 完成
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div style={{
        padding: "12px 16px",
        borderTop: `1px solid ${THEME.border.default}`,
        display: "flex",
        gap: 8,
      }}>
        <button style={{
          flex: 1,
          padding: "8px",
          borderRadius: THEME.radius.md,
          border: `1px solid ${THEME.border.default}`,
          background: THEME.bg.secondary,
          color: THEME.text.secondary,
          fontSize: 12,
          cursor: "pointer",
          transition: "all 0.15s",
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.borderColor = THEME.color.accent;
          (e.currentTarget as HTMLButtonElement).style.color = THEME.color.accent;
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.borderColor = THEME.border.default;
          (e.currentTarget as HTMLButtonElement).style.color = THEME.text.secondary;
        }}
        >
          📊 历史记录
        </button>
        <button
          onClick={handleClearAll}
          disabled={tasks.length === 0}
          style={{
            flex: 1,
            padding: "8px",
            borderRadius: THEME.radius.md,
            border: `1px solid ${THEME.border.default}`,
            background: THEME.bg.secondary,
            color: tasks.length === 0 ? THEME.text.muted : "#ef4444",
            fontSize: 12,
            cursor: tasks.length === 0 ? "not-allowed" : "pointer",
            transition: "all 0.15s",
            opacity: tasks.length === 0 ? 0.5 : 1,
          }}
          onMouseEnter={(e) => {
            if (tasks.length > 0) {
              (e.currentTarget as HTMLButtonElement).style.borderColor = "#ef4444";
              (e.currentTarget as HTMLButtonElement).style.background = "#ef444411";
            }
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.borderColor = THEME.border.default;
            (e.currentTarget as HTMLButtonElement).style.background = THEME.bg.secondary;
          }}
        >
          🗑 清空
        </button>
        <button style={{
          flex: 1,
          padding: "8px",
          borderRadius: THEME.radius.md,
          border: "none",
          background: THEME.color.accent,
          color: "#fff",
          fontSize: 12,
          fontWeight: 600,
          cursor: "pointer",
          transition: "all 0.15s",
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.opacity = "0.9";
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.opacity = "1";
        }}
        >
          ➕ 新建任务
        </button>
      </div>
    </div>
  );
}
