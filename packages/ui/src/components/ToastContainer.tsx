import React, { useState, useEffect } from "react";
import { THEME } from "../theme/index.ts";

interface Toast {
  id: string;
  type: "success" | "error" | "info" | "warning";
  message: string;
  duration?: number;
}

interface Props {
  toasts: Toast[];
  onRemove: (id: string) => void;
}

export function ToastContainer({ toasts, onRemove }: Props) {
  return (
    <div style={styles.container}>
      {toasts.map(toast => (
        <ToastItem
          key={toast.id}
          toast={toast}
          onRemove={() => onRemove(toast.id)}
        />
      ))}
    </div>
  );
}

function ToastItem({ toast, onRemove }: { toast: Toast; onRemove: () => void }) {
  const [visible, setVisible] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    requestAnimationFrame(() => setVisible(true));
    
    const timer = setTimeout(() => {
      setRemoving(true);
      setTimeout(onRemove, 300);
    }, toast.duration || 3000);

    return () => clearTimeout(timer);
  }, [toast.duration, onRemove]);

  const iconMap = {
    success: "✓",
    error: "✕",
    info: "ℹ",
    warning: "⚠",
  };

  const colorMap = {
    success: THEME.color.success,
    error: THEME.color.error,
    info: THEME.color.info,
    warning: THEME.color.warning,
  };

  return (
    <div
      style={{
        ...styles.toast,
        background: THEME.bg.card,
        borderLeft: `3px solid ${colorMap[toast.type]}`,
        opacity: removing ? 0 : visible ? 1 : 0,
        transform: removing ? "translateX(100%)" : visible ? "translateX(0)" : "translateX(100%)",
      }}
    >
      <span style={{
        fontSize: 14,
        color: colorMap[toast.type],
        marginRight: 8,
      }}>
        {iconMap[toast.type]}
      </span>
      <span style={{ fontSize: 12, color: THEME.text.primary, flex: 1 }}>
        {toast.message}
      </span>
      <button
        onClick={onRemove}
        style={styles.closeBtn}
      >
        ×
      </button>
    </div>
  );
}

const styles = {
  container: {
    position: "fixed",
    top: 60,
    right: 24,
    zIndex: 2000,
    display: "flex",
    flexDirection: "column" as const,
    gap: 8,
    pointerEvents: "none",
  } as React.CSSProperties,
  toast: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "10px 12px",
    borderRadius: 8,
    boxShadow: THEME.shadow.lg,
    minWidth: 240,
    maxWidth: 400,
    pointerEvents: "auto" as const,
    transition: "all 0.3s ease",
  } as React.CSSProperties,
  closeBtn: {
    background: "transparent",
    border: "none",
    color: THEME.text.muted,
    cursor: "pointer",
    fontSize: 16,
    padding: "0 4px",
    lineHeight: 1,
  } as React.CSSProperties,
};

// 全局 Toast 管理
let toastId = 0;
const listeners = new Set<React.Dispatch<React.SetStateAction<Toast[]>>>();

export const toast = {
  success: (message: string, duration = 3000) => {
    const id = String(++toastId);
    const toast: Toast = { id, type: "success", message, duration };
    listeners.forEach(l => l(prev => [...prev, toast]));
  },
  error: (message: string, duration = 5000) => {
    const id = String(++toastId);
    const toast: Toast = { id, type: "error", message, duration };
    listeners.forEach(l => l(prev => [...prev, toast]));
  },
  info: (message: string, duration = 3000) => {
    const id = String(++toastId);
    const toast: Toast = { id, type: "info", message, duration };
    listeners.forEach(l => l(prev => [...prev, toast]));
  },
  warning: (message: string, duration = 4000) => {
    const id = String(++toastId);
    const toast: Toast = { id, type: "warning", message, duration };
    listeners.forEach(l => l(prev => [...prev, toast]));
  },
};

export function useToast() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    listeners.add(setToasts);
    return () => {
      listeners.delete(setToasts);
    };
  }, []);

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  return { toasts, removeToast };
}
