import React, { useEffect, useState } from "react";
import { THEME, STATUS_COLOR } from "../theme/index.ts";

interface HistoryPanelProps {
  onClose: () => void;
}

interface HistoryItem {
  executionId: string;
  workflowId: string;
  status: string;
  startedAt: number;
  completedAt?: number;
  durationMs?: number;
  progress: number;
  error?: string;
}

export function TaskHistoryPanel({ onClose }: HistoryPanelProps) {
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ limit: "100" });
        if (search) params.set("q", search);
        const r = await fetch(`/api/tasks/history?${params}`);
        if (r.ok) {
          const d = await r.json();
          setItems(d.results || []);
          setTotal(d.total || 0);
        }
      } catch { /* ignore */ }
      setLoading(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const formatTime = (ts: number) => {
    if (!ts) return "-";
    return new Date(ts).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div style={{
      position: "absolute", top: 48, left: 0, right: 0,
      height: 240, background: THEME.bg.card, borderBottom: `1px solid ${THEME.border.default}`,
      display: "flex", flexDirection: "column", zIndex: 200,
    }}>
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${THEME.border.subtle}`,
        display: "flex", alignItems: "center", gap: 8,
      }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: THEME.text.primary }}>任务历史</span>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索工作流ID、任务ID或错误信息..."
          style={{
            flex: 1, background: THEME.bg.secondary, border: `1px solid ${THEME.border.default}`,
            borderRadius: THEME.radius.md, padding: "4px 8px", color: THEME.text.primary, fontSize: 11, outline: "none",
          }}
        />
        <span style={{ fontSize: 10, color: THEME.text.muted }}>{total} 条</span>
        <button onClick={onClose} style={{
          background: "none", border: "none", color: THEME.text.secondary, fontSize: 14, cursor: "pointer",
        }}>✕</button>
      </div>

      <div style={{ flex: 1, overflow: "auto" }}>
        {loading ? (
          <div style={{ padding: 16, textAlign: "center", color: THEME.text.muted, fontSize: 12 }}>加载中...</div>
        ) : items.length === 0 ? (
          <div style={{ padding: 16, textAlign: "center", color: THEME.text.muted, fontSize: 12 }}>
            {search ? "没有匹配的记录" : "暂无任务历史"}
          </div>
        ) : (
          <table style={{ width: "100%", fontSize: 11, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: THEME.bg.secondary, color: THEME.text.muted, position: "sticky", top: 0 }}>
                <th style={{ padding: "6px 10px", textAlign: "left", borderBottom: `1px solid ${THEME.border.subtle}` }}>ID</th>
                <th style={{ padding: "6px 10px", textAlign: "left", borderBottom: `1px solid ${THEME.border.subtle}` }}>状态</th>
                <th style={{ padding: "6px 10px", textAlign: "left", borderBottom: `1px solid ${THEME.border.subtle}` }}>开始时间</th>
                <th style={{ padding: "6px 10px", textAlign: "left", borderBottom: `1px solid ${THEME.border.subtle}` }}>耗时</th>
                <th style={{ padding: "6px 10px", textAlign: "left", borderBottom: `1px solid ${THEME.border.subtle}` }}>进度</th>
                <th style={{ padding: "6px 10px", textAlign: "left", borderBottom: `1px solid ${THEME.border.subtle}` }}>错误</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.executionId} style={{ borderBottom: `1px solid ${THEME.border.subtle}` }}>
                  <td style={{ padding: "5px 10px", color: THEME.text.muted, fontFamily: "monospace", fontSize: 10 }}>
                    {item.executionId.slice(0, 8)}
                  </td>
                  <td style={{ padding: "5px 10px" }}>
                    <span style={{
                      color: STATUS_COLOR[item.status] || THEME.text.muted,
                      background: `${STATUS_COLOR[item.status] || THEME.text.muted}22`,
                      padding: "1px 6px", borderRadius: THEME.radius.xl, fontWeight: 600,
                    }}>
                      {item.status}
                    </span>
                  </td>
                  <td style={{ padding: "5px 10px", color: THEME.text.secondary }}>{formatTime(item.startedAt)}</td>
                  <td style={{ padding: "5px 10px", color: THEME.text.secondary }}>
                    {item.durationMs != null ? (item.durationMs / 1000).toFixed(1) + "s" : "-"}
                  </td>
                  <td style={{ padding: "5px 10px", color: THEME.text.secondary }}>{item.progress}%</td>
                  <td style={{ padding: "5px 10px", color: THEME.color.error, maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {item.error || "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
