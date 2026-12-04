import React, { useState, useCallback } from "react";
import type { AssetInfo, TaskCreateResponse } from "../types.ts";
import { apiFetch } from "../utils/api.ts";
import { MaterialUploader } from "./MaterialUploader.tsx";

interface TaskCreatePanelProps {
  onCreate: (response: TaskCreateResponse) => void;
  onClose?: () => void;
  userId?: string;
}

export function TaskCreatePanel({ onCreate, onClose, userId }: TaskCreatePanelProps) {
  const [prompt, setPrompt] = useState("");
  const [materials, setMaterials] = useState<AssetInfo[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = useCallback(async () => {
    if (creating) return;
    if (!prompt.trim()) { setError("请输入任务描述"); return; }
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          userId: userId || undefined,
          materialIds: materials.map((m) => m.assetId),
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json() as TaskCreateResponse;
      onCreate(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  }, [prompt, materials, onCreate]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: "#4a90d9" }}>创建新任务</div>

      <div>
        <div style={{ fontSize: 11, color: "#888", marginBottom: 4 }}>任务描述</div>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="例如：生成一个跨境电商商品宣传视频，商品是运动鞋..."
          rows={3}
          style={{
            width: "100%", background: "#1a1a2e", border: "1px solid #2a3a5a",
            borderRadius: 6, padding: "8px 10px", color: "#eee", fontSize: 12,
            resize: "vertical" as const, outline: "none", boxSizing: "border-box" as const,
          }}
        />
      </div>

      <div>
        <div style={{ fontSize: 11, color: "#888", marginBottom: 4 }}>上传素材（可选）</div>
        <MaterialUploader {...({ onUploaded: setMaterials } as any)} />
      </div>

      <button
        onClick={handleCreate}
        disabled={creating || !prompt.trim()}
        style={{
          padding: "10px 0", borderRadius: 6, border: "none",
          background: creating || !prompt.trim() ? "#333" : "#4a90d9",
          color: "#fff", fontSize: 13, fontWeight: 600, cursor: creating || !prompt.trim() ? "not-allowed" : "pointer",
          transition: "background 0.15s",
        }}
      >
        {creating ? "创建任务中..." : "创建并执行任务"}
      </button>

      {error && <div style={{ fontSize: 11, color: "#e74c3c" }}>✕ {error}</div>}

      {onClose && (
        <button onClick={onClose} style={{ fontSize: 11, color: "#556", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
          返回画布编辑模式
        </button>
      )}
    </div>
  );
}
