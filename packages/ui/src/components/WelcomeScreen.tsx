import React, { useMemo } from "react";
import { Icon } from "./Icon.tsx";

/**
 * 欢迎页
 *
 * 解决"打开软件一片空白、不知道下一步干什么"的问题：
 * 继续上次的工作、从最近打开、从模板开始、新建空白、导入文件，都摆在一屏里。
 */
interface WorkflowItem {
  id: string;
  name: string;
  updated_at?: number;
  updatedAt?: number;
}

interface Props {
  workflows: WorkflowItem[];
  lastId?: string | null;
  version?: string;
  onOpen: (id: string) => void;
  onNew: () => void;
  onImport: () => void;
  onClose: () => void;
}

const card: React.CSSProperties = {
  display: "flex", alignItems: "center", justifyContent: "space-between",
  gap: 12, padding: "10px 12px", borderRadius: 8,
  background: "#161b22", border: "1px solid #21262d", cursor: "pointer",
  transition: "border-color 120ms, background 120ms",
};

const sectionTitle: React.CSSProperties = {
  fontSize: 11, letterSpacing: 0.6, color: "#6e7681", textTransform: "uppercase",
  marginBottom: 10, fontWeight: 600,
};

export function WelcomeScreen({ workflows, lastId, version, onOpen, onNew, onImport, onClose }: Props) {
  const sorted = useMemo(() => {
    const list = [...(workflows || [])];
    list.sort((a, b) => ((b.updated_at ?? b.updatedAt ?? 0) - (a.updated_at ?? a.updatedAt ?? 0)));
    return list;
  }, [workflows]);

  const last = sorted.find((w) => w.id === lastId) || sorted[0];
  const recents = sorted.filter((w) => w.id !== last?.id).slice(0, 4);
  const templates = ["电商一体化工作流", "文本生成图像", "文本生成视频", "图像转图像", "图像转视频"];
  const templateItems = sorted.filter((w) => templates.includes(w.name)).slice(0, 5);

  return (
    <div style={{
      position: "fixed", top: 36, left: 0, right: 0, bottom: 0, zIndex: 900,
      background: "linear-gradient(180deg, #0d1117 0%, #0b0f16 100%)",
      display: "flex", alignItems: "center", justifyContent: "center", padding: 32,
    }}>
      <div style={{ width: "min(920px, 100%)", maxHeight: "100%", overflow: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 26 }}>
          <div style={{
            width: 44, height: 44, borderRadius: 11, background: "#4f7cff",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 22, fontWeight: 600, color: "#fff",
          }}>品</div>
          <div>
            <div style={{ fontSize: 19, fontWeight: 600, color: "#e6edf3" }}>品相</div>
            <div style={{ fontSize: 12, color: "#8b949e", marginTop: 2 }}>
              电商视觉内容生产工具{version ? ` · v${version}` : ""}
            </div>
          </div>
          <div style={{ flex: 1 }} />
          <button
            onClick={onClose}
            title="关闭（回到画布）"
            style={{
              background: "transparent", border: "1px solid #21262d", borderRadius: 6,
              color: "#8b949e", width: 30, height: 30, cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <Icon name="close" size={13} />
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1.15fr 1fr", gap: 24 }}>
          <div>
            <div style={sectionTitle}>继续上次</div>
            {last ? (
              <div
                onClick={() => onOpen(last.id)}
                style={{ ...card, padding: "16px", flexDirection: "column", alignItems: "flex-start", gap: 10 }}
                onMouseEnter={(e) => (e.currentTarget.style.borderColor = "#4f7cff66")}
                onMouseLeave={(e) => (e.currentTarget.style.borderColor = "#21262d")}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
                  <Icon name="workflow" size={16} style={{ color: "#4f7cff" }} />
                  <span style={{ fontSize: 14, color: "#e6edf3", fontWeight: 500, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {last.name || "未命名工作流"}
                  </span>
                  <Icon name="play" size={13} style={{ color: "#8b949e" }} />
                </div>
                <div style={{ fontSize: 12, color: "#6e7681" }}>
                  点击继续编辑
                </div>
              </div>
            ) : (
              <div style={{ ...card, cursor: "default", color: "#6e7681", fontSize: 12 }}>
                还没有打开过的工作流
              </div>
            )}

            <div style={{ ...sectionTitle, marginTop: 22 }}>最近打开</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {recents.length ? recents.map((w) => (
                <div
                  key={w.id}
                  onClick={() => onOpen(w.id)}
                  style={card}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "#1b2230")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "#161b22")}
                >
                  <span style={{ fontSize: 13, color: "#c9d1d9", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {w.name || "未命名工作流"}
                  </span>
                  <Icon name="workflow" size={13} style={{ color: "#6e7681" }} />
                </div>
              )) : (
                <div style={{ fontSize: 12, color: "#6e7681", padding: "6px 2px" }}>暂无其他工作流</div>
              )}
            </div>
          </div>

          <div>
            <div style={sectionTitle}>从模板开始</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {templateItems.map((w) => (
                <div
                  key={w.id}
                  onClick={() => onOpen(w.id)}
                  style={card}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "#1b2230")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "#161b22")}
                >
                  <span style={{ fontSize: 13, color: "#c9d1d9" }}>{w.name}</span>
                  <Icon name="layers" size={13} style={{ color: "#6e7681" }} />
                </div>
              ))}
              {!templateItems.length && (
                <div style={{ fontSize: 12, color: "#6e7681", padding: "6px 2px" }}>暂无模板</div>
              )}
            </div>

            <div style={{ ...sectionTitle, marginTop: 22 }}>开始新的</div>
            <div style={{ display: "flex", gap: 10 }}>
              <button
                onClick={onNew}
                style={{
                  flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7,
                  background: "#1f6feb", border: "none", borderRadius: 8, color: "#fff",
                  padding: "10px 14px", fontSize: 13, fontWeight: 500, cursor: "pointer",
                }}
              >
                <Icon name="workflow" size={14} />新建空白
              </button>
              <button
                onClick={onImport}
                style={{
                  flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7,
                  background: "#21262d", border: "1px solid #30363d", borderRadius: 8, color: "#e6edf3",
                  padding: "10px 14px", fontSize: 13, cursor: "pointer",
                }}
              >
                <Icon name="upload" size={14} />导入 JSON
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
