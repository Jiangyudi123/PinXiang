import React from "react";
import { THEME } from "../theme/index.ts";

interface Props {
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ message, onRetry }: Props) {
  return (
    <div style={styles.container}>
      <div style={styles.icon}>⚠️</div>
      <div style={styles.title}>错误</div>
      <div style={{ fontSize: 12, color: THEME.color.error, marginBottom: 12 }}>{message}</div>
      {onRetry && (
        <button
          onClick={onRetry}
          style={{
            padding: "4px 12px",
            borderRadius: THEME.radius.md,
            border: `1px solid ${THEME.border.default}`,
            background: THEME.bg.secondary,
            color: THEME.color.error,
            fontSize: THEME.fontSize.xs,
            cursor: "pointer",
          }}
        >
          重试
        </button>
      )}
    </div>
  );
}

const styles = {
  container: {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    padding: "24px 16px",
    gap: 8,
  } as React.CSSProperties,
  icon: { fontSize: 32 },
  title: {
    fontSize: THEME.fontSize.lg,
    fontWeight: 600,
    color: THEME.text.primary,
  } as React.CSSProperties,
};
