import React, { useState, useEffect } from "react";
import { ExecutionLogPanel } from "./ExecutionLogPanel.tsx";
import { STATUS_COLOR, STATUS_LABEL, THEME } from "../theme/index.ts";
import type { ExecutionResult } from "../types.ts";

interface Props {
  taskId: string;
  executionId?: string;
  onClose?: () => void;
}

export function TaskDetailPanel({ taskId, executionId, onClose }: Props) {
  const [task, setTask] = useState<any>(null);
  const [execResult, setExecResult] = useState<ExecutionResult | null>(null);

  useEffect(() => {
    const fetchTask = async () => {
      try {
        const res = await fetch(`/api/tasks/${taskId}`);
        const data = await res.json();
        setTask(data);
        if (data.executionId) {
          const execRes = await fetch(`/api/executions/${data.executionId}`);
          const execData = await execRes.json();
          setExecResult(execData);
        }
      } catch (e) {
        console.error("Failed to fetch task:", e);
      }
    };
    fetchTask();
    const interval = setInterval(fetchTask, 3000);
    return () => clearInterval(interval);
  }, [taskId]);

  if (!task) {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <span style={styles.title}>任务详情</span>
          {onClose && <button onClick={onClose} style={styles.closeBtn}>×</button>}
        </div>
        <div style={styles.loading}>加载中...</div>
      </div>
    );
  }

  const statusColor = STATUS_COLOR[task.status] || THEME.text.muted;
  const statusLabel = STATUS_LABEL[task.status] || task.status;

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <span style={styles.title}>任务详情</span>
          <span style={{ ...styles.statusBadge, background: `${statusColor}22`, color: statusColor }}>
            {statusLabel}
          </span>
        </div>
        {onClose && <button onClick={onClose} style={styles.closeBtn}>×</button>}
      </div>

      <div style={styles.content}>
        {/* Task Info */}
        <div style={styles.section}>
          <div style={styles.sectionTitle}>执行日志</div>
          <div style={styles.infoGrid}>
            <div style={styles.infoItem}>
              <span style={styles.infoLabel}>任务ID</span>
              <span style={styles.infoValue}>{task.taskId?.slice(0, 12)}...</span>
            </div>
            <div style={styles.infoItem}>
              <span style={styles.infoLabel}>工作流</span>
              <span style={styles.infoValue}>{task.workflowId?.slice(0, 12)}...</span>
            </div>
            <div style={styles.infoItem}>
              <span style={styles.infoLabel}>创建时间</span>
              <span style={styles.infoValue}>
                {task.startedAt ? new Date(task.startedAt).toLocaleString() : ""}
              </span>
            </div>
            <div style={styles.infoItem}>
              <span style={styles.infoLabel}>耗时</span>
              <span style={styles.infoValue}>
                {task.durationMs ? `${Math.round(task.durationMs / 1000)}s` : "-"}
              </span>
            </div>
          </div>
        </div>

        {/* Prompt */}
        {task.prompt && (
          <div style={styles.section}>
            <div style={styles.sectionTitle}>执行日志</div>
            <div style={styles.promptBox}>{task.prompt}</div>
          </div>
        )}

        {/* Errors */}
        {task.errors && task.errors.length > 0 && (
          <div style={styles.section}>
            <div style={styles.sectionTitle}>执行日志</div>
            <div style={styles.errorBox}>
              {task.errorMessage && (
                <div style={{ fontSize: THEME.fontSize.xs, color: THEME.color.error, marginBottom: 4 }}>
                  {task.errorMessage}
                </div>
              )}
              {task.errors.map((err: string, i: number) => (
                <div key={i} style={{ fontSize: THEME.fontSize.xs, color: THEME.color.error }}>
                  {err}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Logs */}
        {task.logs && task.logs.length > 0 && (
          <div style={styles.section}>
            <div style={styles.sectionTitle}>执行日志</div>
            <div style={styles.logBox}>
              {task.logs.slice(-20).map((log: any, i: number) => (
                <div key={i} style={styles.logItem}>
                  <span style={styles.logTime}>
                    {new Date(log.ts || log.timestamp || Date.now()).toLocaleTimeString()}
                  </span>
                  <span style={{
                    ...styles.logLevel,
                    color: log.level === "error" ? THEME.color.error : log.level === "warning" ? THEME.color.warning : THEME.text.secondary,
                  }}>
                    [{log.level?.toUpperCase()}]
                  </span>
                  <span style={{ color: THEME.text.secondary, flex: 1 }}>{log.message}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Results */}
        {execResult?.nodeResults && Object.keys(execResult.nodeResults).length > 0 && (
          <div style={styles.section}>
            <div style={styles.sectionTitle}>执行日志</div>
            <div style={styles.resultGrid}>
              {Object.entries(execResult.nodeResults).map(([nodeId, results]) => {
                const resultArr = Array.from((results as unknown as Map<string, any>).values());
                const imageResult = resultArr.find((r: any) => r.type === "image" || r.type === "IMAGE");
                const videoResult = resultArr.find((r: any) => r.type === "video" || r.type === "VIDEO");
                const textResult = resultArr.find((r: any) => r.type === "text" || r.type === "TEXT");
                
                return (
                  <div key={nodeId} style={styles.resultCard}>
                    <div style={styles.resultNodeId}>{nodeId}</div>
                    {imageResult?.value && (
                      <img src={imageResult.value} alt="" style={styles.resultImage} />
                    )}
                    {videoResult?.value && (
                      <video src={videoResult.value} controls style={styles.resultVideo} />
                    )}
                    {textResult?.value && (
                      <div style={styles.resultText}>{String(textResult.value).slice(0, 100)}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Execution Log Panel */}
      {execResult && (
        <ExecutionLogPanel execution={execResult} />
      )}
    </div>
  );
}

const styles = {
  container: {
    width: 400,
    background: THEME.bg.card,
    borderLeft: `1px solid ${THEME.border.default}`,
    display: "flex",
    flexDirection: "column" as const,
    height: "100%",
    position: "relative" as const,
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
  statusBadge: {
    fontSize: THEME.fontSize.xs,
    padding: "2px 8px",
    borderRadius: THEME.radius.xl,
    fontWeight: 600,
    marginLeft: 8,
  } as React.CSSProperties,
  closeBtn: {
    background: "transparent",
    border: "none",
    color: THEME.text.muted,
    fontSize: 20,
    cursor: "pointer",
    padding: "0 4px",
  } as React.CSSProperties,
  loading: {
    padding: 24,
    textAlign: "center" as const,
    color: THEME.text.muted,
    fontSize: THEME.fontSize.sm,
  } as React.CSSProperties,
  content: {
    flex: 1,
    overflowY: "auto" as const,
    padding: 16,
  } as React.CSSProperties,
  section: {
    marginBottom: 16,
  } as React.CSSProperties,
  sectionTitle: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.muted,
    fontWeight: 600,
    textTransform: "uppercase" as const,
    letterSpacing: 1,
    marginBottom: 8,
  } as React.CSSProperties,
  infoGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 8,
  } as React.CSSProperties,
  infoItem: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 2,
  } as React.CSSProperties,
  infoLabel: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.muted,
  } as React.CSSProperties,
  infoValue: {
    fontSize: THEME.fontSize.sm,
    color: THEME.text.primary,
    fontFamily: "monospace",
  } as React.CSSProperties,
  promptBox: {
    background: THEME.bg.secondary,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.md,
    padding: 10,
    fontSize: THEME.fontSize.sm,
    color: THEME.text.secondary,
    lineHeight: 1.6,
  } as React.CSSProperties,
  errorBox: {
    background: THEME.color.error + "11",
    border: `1px solid ${THEME.color.error}33`,
    borderRadius: THEME.radius.md,
    padding: 10,
    fontSize: THEME.fontSize.xs,
  } as React.CSSProperties,
  logBox: {
    background: THEME.bg.secondary,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.md,
    padding: 8,
    maxHeight: 200,
    overflowY: "auto" as const,
    fontSize: THEME.fontSize.xs,
    fontFamily: "monospace",
  } as React.CSSProperties,
  logItem: {
    display: "flex",
    gap: 8,
    padding: "2px 0",
    alignItems: "center",
  } as React.CSSProperties,
  logTime: {
    color: THEME.text.muted,
    minWidth: 60,
  } as React.CSSProperties,
  logLevel: {
    minWidth: 50,
    fontWeight: 600,
  } as React.CSSProperties,
  resultGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))",
    gap: 8,
  } as React.CSSProperties,
  resultCard: {
    background: THEME.bg.secondary,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.md,
    padding: 8,
    display: "flex",
    flexDirection: "column" as const,
    gap: 4,
  } as React.CSSProperties,
  resultNodeId: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.muted,
    fontFamily: "monospace",
  } as React.CSSProperties,
  resultImage: {
    width: "100%",
    height: 80,
    objectFit: "cover" as const,
    borderRadius: THEME.radius.sm,
  } as React.CSSProperties,
  resultVideo: {
    width: "100%",
    height: 80,
    borderRadius: THEME.radius.sm,
  } as React.CSSProperties,
  resultText: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.secondary,
    overflow: "hidden",
    textOverflow: "ellipsis",
    display: "-webkit-box",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical" as const,
  } as React.CSSProperties,
};
