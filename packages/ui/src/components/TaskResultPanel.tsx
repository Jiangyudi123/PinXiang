import React from "react";
import { STATUS_COLOR, THEME } from "../theme/index.ts";
import type { ExecutionResult } from "../types.ts";

interface Props {
  execution: ExecutionResult;
  onHumanInputAction?: (inputKey: string, action: string, comment?: string) => void;
}

export function TaskResultPanel({ execution, onHumanInputAction }: Props) {
  if (!execution.paused || !execution.pauseInfo) return null;

  return (
    <div style={{
      ...styles.container,
      borderLeft: `3px solid ${THEME.color.warning}`,
    }}>
      <div style={styles.header}>
        <span style={{ fontSize: THEME.fontSize.sm, color: THEME.color.warning, fontWeight: 600 }}>
          需要人工输入        </span>
      </div>
      
      <div style={styles.inputArea}>
        <input
          type="text"
          placeholder="请输入审核结果..."
          style={styles.textInput}
        />
        <div style={styles.btnGroup}>
          <button
            onClick={() => onHumanInputAction?.(execution.pauseInfo!.inputKey, "approve")}
            style={{ ...styles.smallBtn, background: THEME.color.success }}
          >
            通过
          </button>
          <button
            onClick={() => onHumanInputAction?.(execution.pauseInfo!.inputKey, "reject")}
            style={{ ...styles.smallBtn, background: THEME.color.error }}
          >
            拒绝
          </button>
        </div>
      </div>
      
      {execution.pauseInfo.description && (
        <div style={styles.note}>
          <span style={{ fontSize: THEME.fontSize.xs, color: THEME.text.muted }}>
            备注: {execution.pauseInfo.description}
          </span>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    position: "absolute" as const,
    top: 60,
    right: 280,
    width: 320,
    background: THEME.bg.card,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.lg,
    padding: 12,
    zIndex: 200,
    boxShadow: THEME.shadow.lg,
  } as React.CSSProperties,
  header: {
    marginBottom: 10,
  } as React.CSSProperties,
  inputArea: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 8,
  } as React.CSSProperties,
  textInput: {
    background: THEME.bg.secondary,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.md,
    padding: "8px 10px",
    color: THEME.text.primary,
    fontSize: THEME.fontSize.sm,
    outline: "none",
    width: "100%",
  } as React.CSSProperties,
  btnGroup: {
    display: "flex",
    gap: 8,
  } as React.CSSProperties,
  smallBtn: {
    flex: 1,
    padding: "6px 12px",
    border: "none",
    borderRadius: THEME.radius.md,
    color: "#fff",
    fontSize: THEME.fontSize.xs,
    cursor: "pointer",
    fontWeight: 600,
  } as React.CSSProperties,
  note: {
    marginTop: 8,
    fontSize: THEME.fontSize.xs,
    color: THEME.text.muted,
  } as React.CSSProperties,
};
