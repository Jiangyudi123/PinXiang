import React, { useState, useCallback, useEffect, useRef } from "react";
import { EmojiIcon } from "./Icon.tsx";
import { DataType } from "pinxiang-core";
import { THEME } from "../theme/index.ts";

interface ResultPreviewProps {
  nodeResults: Record<string, Record<string, any>>;
  nodeIdStates: Record<string, any>;
  executionId?: string;
  onRegenerate?: (nodeId: string) => void;
  onClose?: () => void;
}

interface ResultItem {
  nodeId: string;
  portId: string;
  type: string;
  value: unknown;
  metadata?: Record<string, unknown>;
  prompt?: string;
  url?: string;
  durationMs?: number;
  images?: Array<{ slot: number; prompt?: string; url: string; status: string; name?: string }>;
}

/** P3.1 打包下载 zip */
async function downloadZip(executionId: string, nodeId: string) {
  try {
    const apiUrl = ((import.meta.env as any).VITE_API_URL || window.location.origin) as string;
    const resp = await fetch(`${apiUrl}/api/executions/${executionId}/zip?nodeId=${encodeURIComponent(nodeId)}`);
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(errBody.slice(0, 200) || `HTTP ${resp.status}`);
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    a.download = `batch_${dateStr}_${nodeId}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (e: any) {
    console.error('[P3.1] zip 下载失败:', e.message);
    alert('打包下载失败: ' + (e.message || e));
  }
}

export function ResultPreview({ nodeResults, nodeIdStates, executionId, onRegenerate, onClose }: ResultPreviewProps) {
  const [zipStatus, setZipStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [zipError, setZipError] = useState('');

  const onZipDownload = async (nodeId: string) => {
    if (!executionId) { alert('没有执行 ID，无法打包'); return; }
    setZipStatus('loading');
    setZipError('');
    try {
      await downloadZip(executionId, nodeId);
      setZipStatus('done');
      setTimeout(() => setZipStatus('idle'), 3000);
    } catch (e: any) {
      setZipError(e.message || '下载失败');
      setZipStatus('error');
    }
  };

  const results: ResultItem[] = [];

  for (const [nodeId, ports] of Object.entries(nodeResults)) {
    const state = nodeIdStates?.[nodeId];
    // 有结果但没状态记录时，按成功处理（历史回填、跨会话场景）
    if (state && state.status !== "success") continue;
    for (const [portId, result] of Object.entries(ports)) {
      if (result.type === DataType.IMAGE || result.type === DataType.VIDEO || result.type === DataType.RESULT) {
        const val = result.value as Record<string, unknown> | undefined;
        results.push({
          nodeId,
          portId,
          type: result.type,
          value: result.value,
          metadata: result.metadata,
          url: val?.url as string | undefined,
          prompt: val?.prompt as string | undefined,
          images: val?.images as ResultItem["images"],
        });
      }
    }
  }

  if (results.length === 0) return null;

  return (
    <div style={styles.container as React.CSSProperties} data-role="result-panel">
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <span style={styles.title}>生成结果</span>
          {executionId && <span style={styles.executionId}>{executionId.slice(0, 8)}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={styles.badge}>{results.length} 个结果</div>
          {/* P3.1 打包下载按钮（仅当有图片结果时显示） */}
          {results.some(r => r.images && r.images.length > 0) && executionId && (
            <button
              onClick={() => {
                const batchItem = results.find(r => r.images && r.images.length > 0);
                if (batchItem) onZipDownload(batchItem.nodeId);
              }}
              disabled={zipStatus === 'loading'}
              style={{
                ...styles.iconBtn,
                fontSize: 10,
                padding: '2px 8px',
                border: '1px solid #58a6ff33',
                borderRadius: 4,
                background: zipStatus === 'loading' ? 'rgba(88,166,255,0.15)' : 'rgba(88,166,255,0.08)',
                color: zipStatus === 'error' ? '#f85149' : '#58a6ff',
                whiteSpace: 'nowrap',
              }}
            >
              {zipStatus === 'loading' ? '打包中…' : zipStatus === 'done' ? '已下载' : zipStatus === 'error' ? '❌ 失败' : '📦 打包下载'}
            </button>
          )}
          {zipStatus === 'error' && zipError && (
            <span style={{ fontSize: 9, color: '#f85149' }}>{zipError.slice(0, 40)}</span>
          )}
          {onClose && (
            <button style={styles.closeBtn} onClick={onClose} title="关闭结果面板" aria-label="关闭">×</button>
          )}
        </div>
      </div>
      
      <div style={styles.grid}>
        {results.map((r, i) => (
          <ResultItem key={i} result={r} onRegenerate={onRegenerate} />
        ))}
      </div>
    </div>
  );
}

function ResultItem({ result, onRegenerate }: { result: ResultItem; onRegenerate?: (nodeId: string) => void }) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const imgRef = useRef<HTMLDivElement>(null);

  // 懒加载：只有当元素可见时才加载图片
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '50px' }
    );

    if (imgRef.current) {
      observer.observe(imgRef.current);
    }

    return () => observer.disconnect();
  }, []);

  if (result.type === DataType.IMAGE && result.url) {
    return (
      <div style={styles.item}>
        <div style={styles.imageWrapper} ref={imgRef}>
          {!isVisible || (!loaded && !error) ? (
            <div style={styles.imagePlaceholder}>
              <EmojiIcon name="🖼" size={24} />
              <div style={{ fontSize: 9, color: THEME.color.textSecondary }}>加载中...</div>
            </div>
          ) : error ? (
            <div style={styles.imageError}>
              <span style={{ fontSize: 20 }}>✕</span>
              <div style={{ fontSize: 9, color: THEME.color.error }}>加载失败</div>
            </div>
          ) : (
            <img
              src={result.url}
              alt="generated"
              style={{ ...styles.image, display: loaded ? "block" : "none", cursor: zoomed ? 'zoom-out' : 'zoom-in' }}
              onClick={() => setZoomed(!zoomed)}
              onLoad={() => setLoaded(true)}
              onError={() => setError(true)}
            />
          )}
          {result.prompt && (
            <div style={styles.promptOverlay}>{result.prompt.slice(0, 60)}{result.prompt.length > 60 ? "..." : ""}</div>
          )}
          {zoomed && (
            <div style={styles.zoomOverlay} onClick={() => setZoomed(false)}>
              <img src={result.url} alt="zoomed" style={styles.zoomedImage} />
              <div style={styles.zoomHint}>点击关闭</div>
            </div>
          )}
        </div>
        <div style={styles.footer}>
          <span style={styles.nodeTag}>{result.nodeId.slice(0, 12)}</span>
          <div style={styles.actions}>
            <a href={result.url} download target="_blank" rel="noreferrer" style={styles.iconBtn} title="下载">⬇</a>
            <button style={styles.iconBtn} onClick={() => setZoomed(true)} title="放大查看">🔍</button>
            {onRegenerate && (
              <button style={styles.iconBtn} onClick={() => onRegenerate(result.nodeId)} title="重新生成">↻</button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (result.type === DataType.VIDEO && result.url) {
    return (
      <div style={styles.item}>
        <div style={styles.videoWrapper}>
          <video src={result.url} controls style={styles.video} preload="metadata" />
          {result.prompt && (
            <div style={styles.promptOverlay}>{result.prompt.slice(0, 60)}{result.prompt.length > 60 ? "..." : ""}</div>
          )}
        </div>
        <div style={styles.footer}>
          <span style={styles.nodeTag}>{result.nodeId.slice(0, 12)}</span>
          <div style={styles.actions}>
            <a href={result.url} download target="_blank" rel="noreferrer" style={styles.iconBtn} title="下载">⬇</a>
          </div>
        </div>
      </div>
    );
  }

  // Generic result with URL
  if (result.url) {
    return (
      <div style={styles.item}>
        <div style={styles.fileIcon}>
          <span style={{ fontSize: 28 }}>📄</span>
        </div>
        <div style={styles.linkInfo}>
          <a href={result.url} target="_blank" rel="noreferrer" style={styles.link}>
            {result.url.slice(0, 50)}
          </a>
          <span style={styles.meta}>点击打开</span>
        </div>
        <div style={styles.footer}>
          <span style={styles.nodeTag}>{result.nodeId.slice(0, 12)}</span>
        </div>
      </div>
    );
  }

  // Text or other result
  return (
    <div style={styles.item}>
      <div style={styles.textContent}>
        <pre style={styles.pre}>
          {typeof result.value === "string" 
            ? (result.value as string).slice(0, 200)
            : JSON.stringify(result.value, null, 2).slice(0, 200)
          }
        </pre>
      </div>
      <div style={styles.footer}>
        <span style={styles.nodeTag}>{result.nodeId}:{result.portId}</span>
        <button 
          style={styles.copyBtn}
          onClick={() => navigator.clipboard.writeText(
            typeof result.value === "string" ? result.value as string : JSON.stringify(result.value)
          )}
        >
          📋
        </button>
      </div>
    </div>
  );
}

const styles = {
  container: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    background: "rgba(10,14,26,0.96)",
    border: "1px solid #2a3a5a",
    borderTop: "none",
    borderRadius: "0 0 8px 8px",
    zIndex: 99,
    maxHeight: "55vh",
    overflow: "auto",
    boxShadow: "0 -4px 12px rgba(0,0,0,0.3)",
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "8px 12px",
    borderBottom: "1px solid #2a3a5a",
    flexShrink: 0,
    background: "rgba(22,33,62,0.8)",
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  title: {
    fontSize: THEME.fontSize.sm,
    fontWeight: 600 as const,
    color: THEME.color.textPrimary,
  },
  executionId: {
    fontSize: THEME.fontSize.xs,
    color: THEME.color.textSecondary,
    fontFamily: "monospace",
  },
  badge: {
    fontSize: THEME.fontSize.xs,
    padding: "2px 8px",
    borderRadius: 10,
    background: THEME.color.primary + "20",
    color: THEME.color.primary,
  },
  closeBtn: {
    background: "none",
    border: "none",
    color: THEME.color.textSecondary,
    fontSize: THEME.fontSize.lg,
    cursor: "pointer",
    padding: "0 4px",
    lineHeight: 1,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
    gap: 10,
    padding: 12,
  },
  item: {
    background: "#1e2a3a",
    border: "1px solid #2a3a5a",
    borderRadius: 6,
    overflow: "hidden",
    transition: "transform 0.15s, box-shadow 0.15s",
  },
  imageWrapper: {
    position: "relative" as const,
    width: "100%",
    height: 120,
    overflow: "hidden",
  },
  image: {
    width: "100%",
    height: "100%",
    objectFit: "cover" as const,
  },
  imagePlaceholder: {
    width: "100%",
    height: "100%",
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    justifyContent: "center",
    background: "#162032",
    gap: 4,
  },
  imageError: {
    width: "100%",
    height: "100%",
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    justifyContent: "center",
    background: "#2a1a1a",
    gap: 4,
  },
  promptOverlay: {
    position: "absolute" as const,
    bottom: 0,
    left: 0,
    right: 0,
    padding: "2px 6px",
    background: "linear-gradient(transparent, rgba(0,0,0,0.8))",
    color: "#ccc",
    fontSize: 9,
    whiteSpace: "nowrap" as const,
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  zoomOverlay: {
    position: "fixed" as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(0,0,0,0.9)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    cursor: "zoom-out",
  },
  zoomedImage: {
    maxWidth: "90%",
    maxHeight: "90%",
    objectFit: "contain" as const,
  },
  zoomHint: {
    position: "absolute" as const,
    bottom: 20,
    left: "50%",
    transform: "translateX(-50%)",
    color: "#888",
    fontSize: 12,
  },
  videoWrapper: {
    position: "relative" as const,
    width: "100%",
    height: 120,
    overflow: "hidden",
    background: "#000",
  },
  video: {
    width: "100%",
    height: "100%",
    objectFit: "cover" as const,
  },
  fileIcon: {
    width: "100%",
    height: 120,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#1e2a3a",
  },
  linkInfo: {
    padding: "8px",
  },
  link: {
    fontSize: 11,
    color: THEME.color.primary,
    wordBreak: "break-all" as const,
    textDecoration: "none",
  },
  meta: {
    display: "block",
    fontSize: 9,
    color: THEME.color.textSecondary,
    marginTop: 2,
  },
  textContent: {
    padding: 8,
    maxHeight: 100,
    overflow: "auto",
  },
  pre: {
    fontSize: 10,
    color: THEME.color.textSecondary,
    margin: 0,
    whiteSpace: "pre-wrap" as const,
    wordBreak: "break-all" as const,
  },
  footer: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "4px 6px",
    borderTop: "1px solid #2a3a5a",
    background: "#162032",
  },
  nodeTag: {
    fontSize: 9,
    color: THEME.color.textSecondary,
    fontFamily: "monospace",
    overflow: "hidden",
    textOverflow: "ellipsis",
    maxWidth: 80,
  },
  actions: {
    display: "flex",
    gap: 4,
  },
  iconBtn: {
    background: "none",
    border: "none",
    color: THEME.color.textSecondary,
    fontSize: 12,
    cursor: "pointer",
    padding: "2px 4px",
    borderRadius: 3,
    textDecoration: "none",
    lineHeight: 1,
  },
  copyBtn: {
    background: "none",
    border: "none",
    fontSize: 12,
    cursor: "pointer",
    padding: "2px 4px",
  },
};
