import React, { useState, useEffect, useRef } from "react";
import { EmojiIcon } from "./Icon.tsx";
import { THEME } from "../theme/index.ts";

interface NodePreview {
  type: string;
  nodeType?: string;
  position?: { x: number; y: number };
  label: string;
  description: string;
  inputs: string[];
  outputs: string[];
  params: string[];
}

const NODE_PREVIEWS: Record<string, NodePreview> = {
  start: {
    type: "start",
    label: "开始",
    description: "启动当前工作流",
    inputs: [],
    outputs: ["control"],
    params: [],
  },
  material_input: {
    type: "material_input",
    label: "素材输入",
    description: "上传图片或视频",
    inputs: [],
    outputs: ["image", "video"],
    params: ["file_type"],
  },
  prompt: {
    type: "prompt",
    label: "提示词",
    description: "手动输入 / 大模型生成 / 参考图反推",
    inputs: ["text", "image"],
    outputs: ["prompt"],
    params: ["mode", "provider", "model"],
  },
  image_gen: {
    type: "image_gen",
    label: "图像生成",
    description: "文生图/图生图",
    inputs: ["prompt", "image", "model_config"],
    outputs: ["image"],
    params: ["width", "height", "steps", "cfg_scale"],
  },
  video_gen: {
    type: "video_gen",
    label: "视频生成",
    description: "文生视频/图生视频",
    inputs: ["prompt", "image", "video", "model_config"],
    outputs: ["video"],
    params: ["duration", "fps", "resolution"],
  },
  output: {
    type: "output",
    label: "结果输出",
    description: "输出最终结果",
    inputs: ["image", "video", "text"],
    outputs: [],
    params: [],
  },
  human_input: {
    type: "human_input",
    label: "人工审核",
    description: "等待人工确认",
    inputs: ["value"],
    outputs: ["approved", "rejected"],
    params: ["prompt"],
  },
};

interface MenuItem {
  id: string;
  label: string;
  icon?: string;
  shortcut?: string;
  disabled?: boolean;
  separator?: boolean;
  action?: () => void;
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [onClose]);

  useEffect(() => {
    const updatePos = () => {
      const windowWidth = window.innerWidth;
      const windowHeight = window.innerHeight;
      const menuWidth = 200;
      const menuHeight = items.length * 34 + 20;
      
      let newX = x;
      let newY = y;
      
      if (x + menuWidth > windowWidth) {
        newX = windowWidth - menuWidth - 8;
      }
      if (y + menuHeight > windowHeight) {
        newY = windowHeight - menuHeight - 8;
      }
      
      setPos({ x: newX, y: newY });
    };
    
    updatePos();
  }, [x, y, items.length]);

  const handleAction = (item: MenuItem) => {
    if (item.action && !item.disabled) {
      item.action();
      onClose();
    }
  };

  return (
    <div
      ref={menuRef}
      style={{
        position: "fixed",
        left: pos.x,
        top: pos.y,
        background: THEME.bg.card,
        border: `1px solid ${THEME.border.default}`,
        borderRadius: THEME.radius.md,
        minWidth: 180,
        maxWidth: 220,
        boxShadow: THEME.shadow.lg,
        zIndex: 9999,
        padding: "4px 0",
        animation: 'contextMenuFadeIn 0.15s ease',
      }}
    >
      {items.map((item, index) => {
        if (item.separator) {
          return <div key={index} style={styles.separator} />;
        }
        return (
          <button
            key={item.id}
            onClick={() => handleAction(item)}
            disabled={item.disabled}
            style={{
              ...styles.item,
              ...(item.disabled ? styles.itemDisabled : {}),
            }}
            onMouseEnter={(e) => {
              if (!item.disabled) {
                (e.currentTarget as HTMLButtonElement).style.background = "#3a3a3a";
              }
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLButtonElement).style.background = "transparent";
            }}
          >
            {item.icon && <span style={styles.icon}><EmojiIcon name={item.icon} size={13} /></span>}
            <span style={styles.label}>{item.label}</span>
            {item.shortcut && <span style={styles.shortcut}>{item.shortcut}</span>}
          </button>
        );
      })}
    </div>
  );
}

const styles = {
  separator: {
    height: 1,
    background: THEME.border.default,
    margin: "4px 0",
  } as React.CSSProperties,
  item: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "7px 14px",
    border: "none",
    background: "transparent",
    color: THEME.text.primary,
    fontSize: 12,
    cursor: "pointer",
    textAlign: "left" as const,
    transition: "background 0.1s",
  } as React.CSSProperties,
  itemDisabled: {
    color: THEME.text.muted,
    cursor: "not-allowed",
  } as React.CSSProperties,
  icon: {
    width: 16,
    fontSize: 13,
    textAlign: "center",
  } as React.CSSProperties,
  label: {
    flex: 1,
  } as React.CSSProperties,
  shortcut: {
    fontSize: 10,
    color: THEME.text.secondary,
    fontFamily: "monospace",
  } as React.CSSProperties,
  previewLabel: {
    fontSize: 10,
    fontWeight: 600,
    color: THEME.text.secondary,
    textTransform: "uppercase" as const,
    letterSpacing: "0.5px",
    marginBottom: 4,
  } as React.CSSProperties,
  previewValues: {
    display: "flex",
    flexWrap: "wrap" as const,
    gap: 4,
  } as React.CSSProperties,
  previewValue: {
    fontSize: 10,
    padding: "2px 6px",
    background: THEME.bg.elevated,
    borderRadius: THEME.radius.sm,
    color: THEME.text.primary,
    fontFamily: "monospace",
  } as React.CSSProperties,
};

// Node Preview Tooltip
interface NodePreviewProps {
  nodeType: string;
  position: { x: number; y: number };
}

export function NodePreview({ nodeType, position }: NodePreview) {
  const preview = NODE_PREVIEWS[nodeType];
  if (!preview) return null;

  return (
    <div
      style={{
        position: "fixed",
        left: position.x + 16,
        top: position.y - 10,
        background: THEME.bg.card,
        border: `1px solid ${THEME.border.default}`,
        borderRadius: THEME.radius.md,
        padding: "10px 12px",
        minWidth: 180,
        maxWidth: 260,
        boxShadow: THEME.shadow.lg,
        zIndex: 100,
        animation: "fadeIn 0.2s ease",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 16 }}>{NODE_TYPE_ICONS[nodeType] || "●"}</span>
        <span style={{ fontSize: 13, fontWeight: 600, color: THEME.text.primary }}>{preview.label}</span>
      </div>
      <div style={{ fontSize: 11, color: THEME.text.secondary, marginBottom: 10, lineHeight: 1.4 }}>
        {preview.description}
      </div>
      
      {preview.inputs.length > 0 && (
        <div style={{ marginBottom: 6 }}>
          <div style={styles.previewLabel}>输入端口</div>
          <div style={styles.previewValues}>
            {preview.inputs.map(i => (
              <span key={i} style={styles.previewValue}>{i}</span>
            ))}
          </div>
        </div>
      )}
      
      {preview.outputs.length > 0 && (
        <div style={{ marginBottom: 6 }}>
          <div style={styles.previewLabel}>输出端口</div>
          <div style={styles.previewValues}>
            {preview.outputs.map(o => (
              <span key={o} style={styles.previewValue}>{o}</span>
            ))}
          </div>
        </div>
      )}
      
      {preview.params.length > 0 && (
        <div>
          <div style={styles.previewLabel}>参数</div>
          <div style={styles.previewValues}>
            {preview.params.map(p => (
              <span key={p} style={{ ...styles.previewValue, background: "#3a2a2a" }}>{p}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const NODE_TYPE_ICONS: Record<string, string> = {
  start: "▶",
  material_input: "📥",
  prompt: "✏️",
  params: "⚙️",
  image_model: "◆",
  video_model: "🎬",
  llm: "💬",
  image_gen: "🖼",
  video_gen: "🎬",
  output: "📤",
  human_input: "👤",
  constant: "📌",
  planner: "🗺",
};

const previewStyles = {
  previewLabel: {
    fontSize: 10,
    fontWeight: 600,
    color: "#888",
    textTransform: "uppercase" as const,
    letterSpacing: "0.5px",
    marginBottom: 4,
  } as React.CSSProperties,
  previewValues: {
    display: "flex",
    flexWrap: "wrap" as const,
    gap: 4,
  } as React.CSSProperties,
  previewValue: {
    fontSize: 10,
    padding: "2px 6px",
    background: "#333",
    borderRadius: 3,
    color: "#BBB",
    fontFamily: "monospace",
  } as React.CSSProperties,
};
