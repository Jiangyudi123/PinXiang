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
        // value 既可能是 { url, images }，也可能直接是 url 字符串（旧节点）
        const rawUrl = typeof result.value === "string"
          ? (result.value as string)
          : (val?.url as string | undefined);
        // 纯文本 / JSON / base64 文本 / 只有 URL 没有图的条目一律不进结果面板：
        // 这是「结果」面板，卖家要看图，不看数据结构（dataURL 是文本，不是可下载产物）
        const usableUrl = rawUrl && !/^data:/i.test(rawUrl) ? rawUrl : undefined;
        const images = Array.isArray(val?.images)
          ? (val!.images as ResultItem["images"])!.filter((im) => im && im.url)
          : undefined;
        const hasImages = !!(images && images.length > 0);
        const isVisualType = result.type === DataType.IMAGE || result.type === DataType.VIDEO;
        if (!hasImages && !(isVisualType && usableUrl)) continue;
        results.push({
          nodeId,
          portId,
          type: result.type,
          value: result.value,
          metadata: result.metadata,
          url: usableUrl,
          prompt: val?.prompt as string | undefined,
          images: hasImages ? images : undefined,
        });
      }
    }
  }

  const hasImages = results.some(r => r.images && r.images.length > 0);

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
          {hasImages && executionId && (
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

      {results.length === 0 ? (
        <div style={styles.empty}>
          <EmojiIcon name="🖼" size={22} />
          <div style={{ fontSize: 11, color: THEME.color.textSecondary }}>暂无图片结果</div>
          <div style={{ fontSize: 9, color: THEME.color.textSecondary }}>跑一次出图节点后，这里按缩略图展示产物</div>
        </div>
      ) : (
        <div style={styles.grid}>
          {results.map((r, i) => (
            <ResultItem key={i} result={r} onRegenerate={onRegenerate} />
          ))}
        </div>
      )}
    </div>
  );
}

function ResultItem({ result, onRegenerate }: { result: ResultItem; onRegenerate?: (nodeId: string) => void }) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [zoomedUrl, setZoomedUrl] = useState<string | null>(null);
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

  const imgs = (result.images || []).filter((im) => im && im.url);
  // 单图：类型是 image/video 且带 url，或 images 只有 1 张（如抠图产物）
  const singleUrl = result.url || (imgs.length === 1 ? imgs[0].url : undefined);

  // 批量出图（9 张等）：3 列缩略图网格，点图放大、右上角下载（结果墙同口径）
  if (imgs.length > 1) {
    return (
      <div style={{ ...styles.item, gridColumn: "1 / -1" }} data-role="result-batch">
        <div style={{ padding: 6 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 4 }}>
            {imgs.map((im, i) => (
              <div
                key={`${im.slot}-${i}`}
                onClick={() => setZoomedUrl(im.url)}
                title={im.name || im.prompt || `第 ${im.slot + 1} 张`}
                style={{
                  position: "relative",
                  aspectRatio: "1 / 1",
                  overflow: "hidden",
                  borderRadius: 6,
                  background: "#162032",
                  cursor: "zoom-in",
                }}
              >
                <img
                  src={im.url}
                  alt={`slot ${im.slot + 1}`}
                  loading="lazy"
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
                <a
                  href={im.url}
                  download
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  title="下载这张"
                  style={{
                    position: "absolute", top: 2, right: 2, width: 16, height: 16,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    borderRadius: 3, background: "rgba(0,0,0,0.55)", color: "#e6edf3",
                    fontSize: 10, textDecoration: "none",
                  }}
                >
                  ⬇
                </a>
              </div>
            ))}
          </div>
        </div>
        <div style={styles.footer}>
          <span style={styles.nodeTag}>{result.nodeId.slice(0, 12)} · {imgs.length} 张</span>
          <div style={styles.actions}>
            {onRegenerate && (
              <button style={styles.iconBtn} onClick={() => onRegenerate(result.nodeId)} title="重新生成">↻</button>
            )}
          </div>
        </div>
        {zoomedUrl && (
          <div style={styles.zoomOverlay} onClick={() => setZoomedUrl(null)}>
            <img src={zoomedUrl} alt="zoomed" style={styles.zoomedImage} />
            <div style={styles.zoomHint}>点击关闭</div>
          </div>
        )}
      </div>
    );
  }

  // 单图（IMAGE / 只有一个 images 的 RESULT，如抠图产物）→ 一张大图 + 点击放大
  if (result.type !== DataType.VIDEO && singleUrl) {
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
              src={singleUrl}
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
              <img src={singleUrl} alt="zoomed" style={styles.zoomedImage} />
              <div style={styles.zoomHint}>点击关闭</div>
            </div>
          )}
        </div>
        <div style={styles.footer}>
          <span style={styles.nodeTag}>{result.nodeId.slice(0, 12)}</span>
          <div style={styles.actions}>
            <a href={singleUrl} download target="_blank" rel="noreferrer" style={styles.iconBtn} title="下载">⬇</a>
            <button style={styles.iconBtn} onClick={() => setZoomed(true)} title="点击打开（放大查看）">🔍</button>
            {onRegenerate && (
              <button style={styles.iconBtn} onClick={() => onRegenerate(result.nodeId)} title="重新生成">↻</button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (result.type === DataType.VIDEO && singleUrl) {
    return (
      <div style={styles.item}>
        <div style={styles.videoWrapper}>
          <video src={singleUrl} controls style={styles.video} preload="metadata" />
          {result.prompt && (
            <div style={styles.promptOverlay}>{result.prompt.slice(0, 60)}{result.prompt.length > 60 ? "..." : ""}</div>
          )}
        </div>
        <div style={styles.footer}>
          <span style={styles.nodeTag}>{result.nodeId.slice(0, 12)}</span>
          <div style={styles.actions}>
            <a href={singleUrl} download target="_blank" rel="noreferrer" style={styles.iconBtn} title="下载">⬇</a>
          </div>
        </div>
      </div>
    );
  }

  // 纯文本 / JSON / base64 文本 / 只有 URL 没有图的条目已在收集阶段过滤，
  // 这里不再渲染原始数据结构（结果面板只给卖家看图）
  return null;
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
  empty: {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    padding: "28px 12px",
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
