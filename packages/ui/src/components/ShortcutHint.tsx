import React, { useState, useEffect, useRef } from "react";

const KEYBOARD_SHORTCUTS = [
  { category: "编辑", items: [
    { key: "Ctrl + Z", action: "撤销", desc: "撤销上一步操作" },
    { key: "Ctrl + Y", action: "重做", desc: "重做已撤销的操作" },
    { key: "Delete", action: "删除", desc: "删除选中节点" },
    { key: "Ctrl + D", action: "复制", desc: "复制选中节点" },
  ]},
  { category: "文件", items: [
    { key: "Ctrl + S", action: "保存", desc: "保存工作流" },
    { key: "Ctrl + Enter", action: "运行", desc: "运行工作流" },
  ]},
  { category: "视图", items: [
    { key: "/", action: "快捷键", desc: "显示此面板" },
    { key: "Esc", action: "取消", desc: "取消选择/关闭面板" },
    { key: "Ctrl + T", action: "模板", desc: "打开模板库" },
    { key: "Ctrl + M", action: "主题", desc: "打开主题商店" },
    { key: "F11", action: "全屏", desc: "全屏显示" },
  ]},
  { category: "画布", items: [
    { key: "滚轮", action: "缩放", desc: "放大/缩小画布" },
    { key: "空格+拖拽", action: "平移", desc: "平移画布视图" },
  ]},
];

interface ShortcutHintProps {
  position?: { x: number; y: number };
}

export function ShortcutHint({ position }: ShortcutHintProps) {
  const [show, setShow] = useState(false);
  const [visible, setVisible] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);

  const [panelPos, setPanelPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "/") {
        e.preventDefault();
        setShow(v => !v);
        setVisible(true);
      }
      if (e.key === "Escape") {
        setShow(false);
        setVisible(false);
      }
      if (e.key === "F11") {
        e.preventDefault();
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen();
        } else {
          document.exitFullscreen();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    if (!show || !fabRef.current) return;
    
    const updatePosition = () => {
      const fabRect = fabRef.current?.getBoundingClientRect();
      if (!fabRect) return;
      
      const panelWidth = 280;
      const panelHeight = 360;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      
      let x = fabRect.right + 12;
      let y = fabRect.top - panelHeight + fabRect.height;
      
      if (x + panelWidth > viewportWidth) {
        x = fabRect.left - panelWidth - 12;
      }
      
      if (y < 0) {
        y = fabRect.top + fabRect.height + 12;
      }
      
      setPanelPos({ x, y });
    };
    
    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [show]);

  const toggle = () => {
    setVisible(v => !v);
    setShow(s => !s);
  };

  return (
    <>
      <button
        ref={fabRef}
        style={{
          ...styles.fab,
          ...(visible ? styles.fabVisible : {}),
        }}
        onClick={toggle}
        title="快捷键提示 (按 / 切换)"
      >
        ⌨️
      </button>

      {show && (
        <div
          ref={panelRef}
          style={{
            ...styles.panel,
            left: panelPos.x,
            top: panelPos.y,
          }}
        >
          <div style={styles.header}>
            <span style={styles.title}>快捷键</span>
            <button 
              style={styles.closeBtn} 
              onClick={() => { setShow(false); setVisible(false); }}
            >×</button>
          </div>
          <div style={styles.list}>
            {KEYBOARD_SHORTCUTS.map((group, gi) => (
              <div key={gi} style={{ marginBottom: 12 }}>
                <div style={styles.category}>{group.category}</div>
                {group.items.map((item, i) => (
                  <div key={i} style={styles.row}>
                    <kbd style={styles.kbd}>{item.key}</kbd>
                    <div style={styles.actionInfo}>
                      <span style={styles.action}>{item.action}</span>
                      <span style={styles.desc}>{item.desc}</span>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

const styles = {
  fab: {
    position: "fixed",
    bottom: 24,
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 6,
    background: "#21262d",
    border: "1px solid #30363d",
    cursor: "pointer",
    fontSize: 16,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 2px 8px rgba(0,0,0,0.4)",
    transition: "all 0.15s",
    zIndex: 60,
    opacity: 0.9,
    color: "#c9d1d9",
  } as React.CSSProperties,
  fabVisible: {
    opacity: 1,
    transform: "scale(1.05)",
  } as React.CSSProperties,
  panel: {
    position: "fixed",
    background: "#161b22",
    border: "1px solid #30363d",
    borderRadius: 8,
    minWidth: 260,
    maxWidth: 280,
    boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
    zIndex: 60,
    animation: "fadeIn 0.2s ease",
  } as React.CSSProperties,
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 12px",
    borderBottom: "1px solid #30363d",
  } as React.CSSProperties,
  title: {
    fontSize: 12,
    fontWeight: 600,
    color: "#e6edf3",
  } as React.CSSProperties,
  closeBtn: {
    background: "transparent",
    border: "none",
    color: "#8b949e",
    cursor: "pointer",
    fontSize: 18,
    padding: "0 4px",
    lineHeight: 1,
  } as React.CSSProperties,
  list: {
    padding: 10,
    maxHeight: 320,
    overflowY: "auto",
  } as React.CSSProperties,
  category: {
    fontSize: 10,
    fontWeight: 600,
    color: "#58a6ff",
    textTransform: "uppercase" as const,
    letterSpacing: 0.8,
    marginBottom: 6,
  } as React.CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "5px 8px",
    borderRadius: 4,
  } as React.CSSProperties,
  kbd: {
    fontFamily: "monospace",
    fontSize: 10,
    background: "#0d1117",
    border: "1px solid #30363d",
    borderRadius: 3,
    padding: "2px 6px",
    color: "#8b949e",
    minWidth: 75,
    textAlign: "center" as const,
    flexShrink: 0,
  } as React.CSSProperties,
  actionInfo: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 1,
  } as React.CSSProperties,
  action: {
    fontSize: 11,
    color: "#e6edf3",
    fontWeight: 500,
  } as React.CSSProperties,
  desc: {
    fontSize: 10,
    color: "#8b949e",
  } as React.CSSProperties,
};
