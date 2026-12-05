import React, { useEffect, useState } from "react";
import { Icon } from "./Icon.tsx";

/**
 * 自绘标题栏
 *
 * 为什么要有它：Electron 默认那套系统标题栏 + 页面工具栏叠在一起，
 * 看着就是"网页装进窗口"。去掉系统标题栏后，身份、当前工作流、窗口按钮
 * 都收在这一条里，观感才像桌面软件。
 */
export function TitleBar({ workflowName, onRename, onHome }: { workflowName?: string; onRename?: (name: string) => void; onHome?: () => void }) {
  const controls = (window as any)?.electronAPI?.windowControls;
  const [maximized, setMaximized] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(workflowName || "");

  useEffect(() => { setDraft(workflowName || ""); }, [workflowName]);

  const commitRename = () => {
    const next = draft.trim();
    if (next && next !== workflowName) onRename?.(next);
    setEditing(false);
  };

  useEffect(() => {
    if (!controls) return;
    let alive = true;
    controls.isMaximized?.().then((v: boolean) => { if (alive) setMaximized(!!v); }).catch(() => {});
    const off = controls.onMaximizedChange?.((v: boolean) => setMaximized(!!v));
    return () => { alive = false; if (typeof off === "function") off(); };
  }, [controls]);

  const noDrag = { WebkitAppRegion: "no-drag" } as React.CSSProperties;
  const drag = { WebkitAppRegion: "drag" } as React.CSSProperties;

  const btnStyle = (hover?: string): React.CSSProperties => ({
    width: 46, height: "100%", display: "flex", alignItems: "center", justifyContent: "center",
    background: "transparent", border: "none", color: "#c9d1d9", cursor: "default", padding: 0,
    transition: "background 120ms",
    ...noDrag,
  });

  return (
    <div
      style={{
        height: 36, flex: "0 0 36px", display: "flex", alignItems: "center",
        background: "#0d1117", borderBottom: "1px solid #1b2233",
        userSelect: "none", ...drag,
      }}
      onDoubleClick={() => controls?.toggleMaximize?.()}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, paddingLeft: 12, minWidth: 0 }}>
        <button
          title="回到首页"
          onClick={(e) => { e.stopPropagation(); onHome?.(); }}
          onDoubleClick={(e) => e.stopPropagation()}
          style={{
            width: 18, height: 18, borderRadius: 5, background: "#4f7cff", border: "none",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 11, fontWeight: 600, color: "#fff", flex: "0 0 18px", padding: 0,
            cursor: "pointer", ...noDrag,
          }}>品</button>
        <span style={{ fontSize: 13, fontWeight: 600, color: "#e6edf3", letterSpacing: 0.2 }}>品相</span>
        <span style={{ width: 1, height: 12, background: "#21262d", margin: "0 2px" }} />
        {editing ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitRename}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") { setDraft(workflowName || ""); setEditing(false); }
            }}
            style={{
              background: "#161b22", border: "1px solid #30363d", borderRadius: 4,
              color: "#e6edf3", fontSize: 12, padding: "2px 6px", outline: "none",
              width: 220, ...noDrag,
            }}
          />
        ) : (
          <span
            title="点击重命名"
            onClick={(e) => { e.stopPropagation(); setEditing(true); }}
            onDoubleClick={(e) => e.stopPropagation()}
            style={{
              fontSize: 12, color: "#8b949e", overflow: "hidden", textOverflow: "ellipsis",
              whiteSpace: "nowrap", maxWidth: 340, cursor: "text", padding: "2px 4px",
              borderRadius: 4, ...noDrag,
            }}
          >
            {workflowName || "未命名工作流"}
          </span>
        )}
      </div>

      <div style={{ flex: 1 }} />

      {onHome && (
        <button
          title="首页（最近打开 / 模板）"
          onClick={(e) => { e.stopPropagation(); onHome(); }}
          onDoubleClick={(e) => e.stopPropagation()}
          style={{ ...btnStyle(), width: 32, height: 24, marginRight: 6, borderRadius: 4 }}
          onMouseEnter={(ev) => (ev.currentTarget.style.background = "rgba(255,255,255,0.08)")}
          onMouseLeave={(ev) => (ev.currentTarget.style.background = "transparent")}
        >
          <Icon name="home" size={13} />
        </button>
      )}

      {controls && (
        <div style={{ display: "flex", height: "100%", ...noDrag }}>
          <button
            title="最小化"
            style={btnStyle()}
            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            onClick={() => controls.minimize?.()}
          >
            <svg width="10" height="10" viewBox="0 0 10 10"><line x1="2" y1="5" x2="8" y2="5" stroke="currentColor" strokeWidth="1" /></svg>
          </button>
          <button
            title={maximized ? "还原" : "最大化"}
            style={btnStyle()}
            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            onClick={() => controls.toggleMaximize?.()}
          >
            {maximized ? (
              <svg width="10" height="10" viewBox="0 0 10 10">
                <rect x="2.5" y="0.5" width="6" height="6" fill="none" stroke="currentColor" strokeWidth="1" />
                <rect x="0.5" y="2.5" width="6" height="6" fill="#0d1117" stroke="currentColor" strokeWidth="1" />
              </svg>
            ) : (
              <svg width="10" height="10" viewBox="0 0 10 10">
                <rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1" />
              </svg>
            )}
          </button>
          <button
            title="关闭"
            style={btnStyle()}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#da3633"; e.currentTarget.style.color = "#fff"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "#c9d1d9"; }}
            onClick={() => controls.close?.()}
          >
            <svg width="10" height="10" viewBox="0 0 10 10">
              <path d="M1 1 L9 9 M9 1 L1 9" stroke="currentColor" strokeWidth="1" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
