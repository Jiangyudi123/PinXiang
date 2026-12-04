import React, { useState, useEffect } from "react";
import { DataType } from "pinxiang-core";

interface GenerationItem {
  nodeId: string;
  portId: string;
  type: string;
  url?: string;
  prompt?: string;
  modelId?: string;
  // 模型回显信息（provider 响应里带回的实际模型）
  modelEchoed?: string;
  echoSource?: "response" | "requested" | "mock";
  mock?: boolean;
  durationMs?: number;
  createdAt: number;
  version?: number;
  iteration?: number;
  status?: string;
  feedback?: string;
}

interface ResultHistoryPanelProps {
  executionId?: string;
  generations?: GenerationItem[];
  currentResult?: GenerationItem | null;
  onRegenerate?: (nodeId: string) => void;
  onCompare?: (item: GenerationItem) => void;
  loading?: boolean;
  page?: number;
  onPageChange?: (page: number) => void;
}

export function ResultHistoryPanel({
  executionId,
  generations = [],
  currentResult,
  onRegenerate,
  onCompare,
  loading = false,
}: ResultHistoryPanelProps) {
  const [history, setHistory] = useState<GenerationItem[]>(generations);
  const [fetched, setFetched] = useState(false);
  
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);const [compareMode, setCompareMode] = useState(false);
  const [compareItem, setCompareItem] = useState<GenerationItem | null>(null);

  useEffect(() => {
    setHistory(generations);
  }, [generations]);

  useEffect(() => {
    if (executionId && !fetched) {
      setFetched(true);
      fetch("/api/executions/" + executionId + "/generation-history")
        .then((res) => res.json())
        .then((data) => {
          setHistory(data.generations || []);
        })
        .catch((err) => console.error("Failed to load generation history:", err));
    }
  }, [executionId]);

  if (loading) {
    return (
      <div style={styles.container}>
        <div style={styles.header}> 生成历史</div>
        <div style={styles.loading}>加载中...</div>
      </div>
    );
  }

  if (history.length === 0 && !executionId) {
    return null;
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span> 生成历史 ({history.length})</span>
        {history.length > 1 && (
          <button
            style={styles.compareBtn}
            onClick={() => setCompareMode(!compareMode)}
          >
            {compareMode ? " 退出对比" : " 对比"}
          </button>
        )}
      </div>
      <div style={styles.list}>
        {history.map((item, index) => {
          const isCurrent =
            currentResult?.nodeId === item.nodeId &&
            currentResult?.url === item.url;
          return (
            <div
              key={index}
              style={{
                ...styles.item,
                ...(isCurrent ? styles.itemCurrent : {}),
                ...(compareMode && compareItem?.nodeId === item.nodeId
                  ? styles.itemCompare
                  : {}),
              }}
            >
              <div style={styles.itemHeader}>
                <span style={styles.version}>v{index + 1}</span>
                {item.iteration && (
                  <span style={styles.iteration}>iter {item.iteration}</span>
                )}
                <span style={styles.nodeId}>{item.nodeId}</span>
                <span style={styles.time}>{formatTime(item.createdAt)}</span>
              </div>
              {item.url && (
                <div style={styles.preview}>
                  {item.type === DataType.IMAGE || item.type === "IMAGE" ? (
                    <img
                      src={item.url}
                      alt={"version " + (index + 1)}
                      style={styles.thumbnail}
                      onLoad={() => {}}
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                  ) : item.type === DataType.VIDEO || item.type === "VIDEO" ? (
                    <video
                      src={item.url}
                      controls
                      style={styles.thumbnail}
                    />
                  ) : (
                    <div style={styles.placeholder}> {item.type}</div>
                  )}
                </div>
              )}
              {item.prompt && (
                <div style={styles.prompt} title={item.prompt}>
                  {item.prompt.slice(0, 50)}
                  {item.prompt.length > 50 ? "..." : ""}
                </div>
              )}
              {item.modelId && (
                <div style={styles.model}> {item.modelId}</div>
              )}
              {item.modelEchoed && (
                <div
                  style={{
                    ...styles.model,
                    opacity: 0.8,
                    color: item.echoSource === "response" ? "#3fb950" : item.mock ? "#8b949e" : undefined,
                    fontSize: 11,
                  }}
                  title={
                    item.echoSource === "response"
                      ? "provider 响应中带回的实际模型"
                      : item.mock
                        ? "模拟模式（未真实调用）"
                        : "以请求模型为准（响应未回传模型字段）"
                  }
                >
                  ⚡ 实际调用: {item.modelEchoed}
                  {item.echoSource === "response" && " ✓"}
                  {item.mock && " (mock)"}
                </div>
              )}
              {item.durationMs && (
                <div style={styles.duration}> {item.durationMs}ms</div>
              )}
              <div style={styles.actions}>
                {onCompare && history.length > 1 && (
                  <button
                    style={styles.btnCompare}
                    onClick={() => {
                      if (compareMode) {
                        setCompareItem(compareItem?.nodeId === item.nodeId ? null : item);
                      } else {
                        setCompareItem(item);
                        setCompareMode(true);
                      }
                    }}
                  >
                    {compareItem?.nodeId === item.nodeId ? "取消" : "对比"}
                  </button>
                )}
                {onRegenerate && (
                  <button
                    style={styles.btnRegen}
                    onClick={() => onRegenerate(item.nodeId)}
                  >
                     重新生成                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {compareMode && compareItem && (
        <ComparePanel item={compareItem} allItems={history} onClose={() => setCompareMode(false)} />
      )}
    </div>
  );
}

function ComparePanel({
  item,
  allItems,
  onClose,
}: {
  item: GenerationItem;
  allItems: GenerationItem[];
  onClose: () => void;
}) {
  const idx = allItems.findIndex((i) => i.nodeId === item.nodeId && i.url === item.url);
  const prevItem = idx > 0 ? allItems[idx - 1] : null;

  return (
    <div style={styles.compareOverlay}>
      <div style={styles.compareHeader}>
        <span>版本对比</span>
        <button style={styles.closeBtn} onClick={onClose}></button>
      </div>
      <div style={styles.compareBody}>
        {prevItem ? (
          <div style={styles.compareCol}>
            <div style={styles.compareLabel}>旧版 v{idx}</div>
            {prevItem.url && renderPreview(prevItem)}
            <div style={styles.compareInfo}>{prevItem.prompt && <div style={styles.infoText}> {prevItem.prompt.slice(0, 80)}</div>}</div>
          </div>
        ) : (
          <div style={styles.compareCol}>
            <div style={styles.compareLabel}>无历史版本</div>
          </div>
        )}
        <div style={styles.compareCol}>
          <div style={styles.compareLabel}>当前版本 v{idx + 1}</div>
          {item.url && renderPreview(item)}
          <div style={styles.compareInfo}>{item.prompt && <div style={styles.infoText}> {item.prompt.slice(0, 80)}</div>}</div>
        </div>
      </div>
    </div>
  );
}

function renderPreview(item: GenerationItem) {
  if (item.type === DataType.IMAGE || item.type === "IMAGE") {
    return <img src={item.url} alt="compare" style={styles.compareImage} />;
  }
  if (item.type === DataType.VIDEO || item.type === "VIDEO") {
    return <video src={item.url} controls style={styles.compareImage} />;
  }
  return <div style={styles.placeholder}> {item.type}</div>;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString();
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    position: "absolute",
    top: 0,
    right: 0,
    width: "clamp(260px, 30vw, 300px)",
    background: "rgba(10,14,26,0.96)",
    border: "1px solid #2a3a5a",
    borderBottom: "none",
    borderRadius: "0 0 8px 0",
    zIndex: 99,
    padding: "8px 12px",
    maxHeight: 400,
    overflow: "auto",
  },
  header: {
    fontSize: 10,
    color: "#4a90d9",
    fontWeight: 600,
    marginBottom: 6,
    textTransform: "uppercase" as const,
    letterSpacing: 1,
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  compareBtn: {
    fontSize: 9,
    padding: "2px 6px",
    background: "rgba(74,144,217,0.2)",
    color: "#4a90d9",
    border: "1px solid rgba(74,144,217,0.3)",
    borderRadius: 2,
    cursor: "pointer",
  },
  loading: {
    fontSize: 11,
    color: "#888",
    textAlign: "center" as const,
    padding: "20px 0",
  },
  list: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 6,
  },
  item: {
    background: "rgba(255,255,255,0.05)",
    borderRadius: 4,
    padding: "6px 8px",
    border: "1px solid transparent",
  },
  itemCurrent: {
    border: "1px solid #4a90d9",
    background: "rgba(74,144,217,0.1)",
  },
  itemCompare: {
    border: "1px solid #f39c12",
    background: "rgba(243,156,18,0.1)",
  },
  itemHeader: {
    display: "flex",
    gap: 6,
    alignItems: "center",
    marginBottom: 4,
  },
  version: {
    fontSize: 9,
    color: "#4a90d9",
    fontWeight: 600,
    background: "rgba(74,144,217,0.2)",
    padding: "1px 4px",
    borderRadius: 2,
  },
  iteration: {
    fontSize: 9,
    color: "#888",
  },
  nodeId: {
    fontSize: 10,
    color: "#aaa",
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  },
  time: {
    fontSize: 9,
    color: "#666",
  },
  preview: {
    margin: "4px 0",
    maxHeight: 100,
    overflow: "hidden",
  },
  thumbnail: {
    width: "100%",
    height: 100,
    objectFit: "cover" as const,
    borderRadius: 2,
  },
  placeholder: {
    fontSize: 10,
    color: "#666",
    padding: "8px 0",
    textAlign: "center" as const,
  },
  prompt: {
    fontSize: 9,
    color: "#888",
    marginTop: 2,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  },
  model: {
    fontSize: 9,
    color: "#666",
    marginTop: 1,
  },
  duration: {
    fontSize: 9,
    color: "#666",
    marginTop: 1,
  },
  actions: {
    display: "flex",
    gap: 4,
    marginTop: 4,
  },
  btnCompare: {
    fontSize: 9,
    padding: "2px 6px",
    background: "rgba(74,144,217,0.2)",
    color: "#4a90d9",
    border: "1px solid rgba(74,144,217,0.3)",
    borderRadius: 2,
    cursor: "pointer",
  },
  btnRegen: {
    fontSize: 9,
    padding: "2px 6px",
    background: "rgba(80,200,120,0.2)",
    color: "#50c878",
    border: "1px solid rgba(80,200,120,0.3)",
    borderRadius: 2,
    cursor: "pointer",
    marginLeft: "auto",
  },
  compareOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(10,14,26,0.98)",
    borderRadius: "0 0 8px 0",
    zIndex: 100,
    display: "flex",
    flexDirection: "column" as const,
  },
  compareHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 12px",
    borderBottom: "1px solid #2a3a5a",
  },
  closeBtn: {
    background: "none",
    border: "none",
    color: "#888",
    cursor: "pointer",
    fontSize: 12,
  },
  compareBody: {
    display: "flex",
    flex: 1,
    overflow: "hidden",
  },
  compareCol: {
    flex: 1,
    padding: "8px",
    display: "flex",
    flexDirection: "column" as const,
    gap: 4,
  },
  compareLabel: {
    fontSize: 10,
    color: "#4a90d9",
    fontWeight: 600,
    marginBottom: 4,
  },
  compareImage: {
    width: "100%",
    height: 120,
    objectFit: "cover" as const,
    borderRadius: 4,
    border: "1px solid #2a3a5a",
  },
  compareInfo: {
    fontSize: 9,
    color: "#888",
    overflow: "hidden",
  },
  infoText: {
    fontSize: 9,
    color: "#aaa",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  },
  pageBtn: {
    fontSize: 11,
    padding: "2px 8px",
    background: "rgba(74,144,217,0.2)",
    color: "#4a90d9",
    border: "1px solid rgba(74,144,217,0.3)",
    borderRadius: 2,
    cursor: "pointer",
  },
  pageInfo: {
    fontSize: 10,
    color: "#888",
  },
};
