import React, { useRef, useState } from "react";
import { THEME } from "../theme/index.ts";

interface FABProps {
  onRunWorkflow?: () => void;
  onCreateTask?: () => void;
  onAddNode?: (type: string) => void;
  isRunning?: boolean;
  onShowVersionHistory?: () => void;
  onExport?: () => void;
}

export function FloatingActionFAB({
  onRunWorkflow,
  onCreateTask,
  onAddNode,
  isRunning = false,
  onShowVersionHistory,
  onExport,
}: FABProps) {
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const fabActions = [
    { key: "run", label: "运行工作流", icon: "▶", action: onRunWorkflow, color: THEME.color.success, disabled: isRunning },
    { key: "task", label: "创建任务", icon: "📝", action: onCreateTask },
    { key: "version", label: "版本历史", icon: "📦", action: onShowVersionHistory },
    { key: "export", label: "导出", icon: "📤", action: onExport },
    { key: "start", label: "添加开始", icon: "＋", action: () => onAddNode?.("start") },
    { key: "prompt", label: "添加提示词", icon: "Aa", action: () => onAddNode?.("prompt_receiver") },
    { key: "prompt_expand", label: "添加卖点扩写", icon: "✍", action: () => onAddNode?.("prompt_expand") },
    { key: "model", label: "添加模型", icon: "◆", action: () => onAddNode?.("model") },
    { key: "output", label: "添加输出", icon: "→", action: () => onAddNode?.("output") },
  ];

  return (
    <div style={{
      position: "fixed",
      right: 16,
      bottom: 200,
      zIndex: 200,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 6,
    }}>
      {showMenu && (
        <div ref={menuRef} style={{
          display: "flex",
          flexDirection: "column",
          gap: 4,
          marginBottom: 6,
          background: THEME.bg.card,
          border: `1px solid ${THEME.border.default}`,
          borderRadius: THEME.radius.md,
          padding: 4,
          boxShadow: THEME.shadow.lg,
          minWidth: 130,
          animation: 'fadeIn 0.15s ease-out',
        }}>
          {fabActions.map(action => (
            <button
              key={action.key}
              onClick={() => {
                action.action?.();
                setShowMenu(false);
              }}
              disabled={action.disabled}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 10px",
                border: "none",
                borderRadius: THEME.radius.sm,
                background: action.disabled ? THEME.bg.elevated : "transparent",
                color: action.disabled ? THEME.text.muted : THEME.text.primary,
                fontSize: 11,
                cursor: action.disabled ? "not-allowed" : "pointer",
                transition: "all 0.15s",
                width: "100%",
                textAlign: "left" as const,
              }}
              onMouseEnter={(e) => {
                if (!action.disabled) {
                  (e.currentTarget as HTMLButtonElement).style.background = THEME.bg.elevated;
                }
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background = action.disabled ? THEME.bg.elevated : "transparent";
              }}
            >
              <span style={{ fontSize: 12, width: 18, textAlign: "center" }}>{action.icon}</span>
              <span>{action.label}</span>
            </button>
          ))}
        </div>
      )}

      <button
        onClick={() => setShowMenu(v => !v)}
        style={{
          width: 36,
          height: 36,
          borderRadius: THEME.radius.md,
          border: `1px solid ${THEME.border.default}`,
          background: THEME.bg.card,
          color: THEME.text.primary,
          fontSize: 18,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: THEME.shadow.md,
          transition: "all 0.15s",
          userSelect: "none" as const,
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.background = THEME.bg.elevated;
          (e.currentTarget as HTMLButtonElement).style.borderColor = THEME.border.focus;
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.background = THEME.bg.card;
          (e.currentTarget as HTMLButtonElement).style.borderColor = THEME.border.default;
        }}
      >
        {isRunning ? "▶" : "+"}
      </button>
    </div>
  );
}
