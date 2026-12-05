import React, { useState, useCallback, useRef, useEffect } from "react";
import { THEME } from "../theme/index.ts";

interface Props {
  reactFlowInstance?: any;
}

export type GridSize = "small" | "medium" | "large";

export function CanvasTools({ reactFlowInstance }: Props) {
  const [showGrid, setShowGrid] = useState(true);
  const [gridSize, setGridSize] = useState<GridSize>("medium");
  const [zoomPercent, setZoomPercent] = useState(100);
  const [zoomInput, setZoomInput] = useState("");
  const [showZoomInput, setShowZoomInput] = useState(false);
  const zoomInputRef = useRef<HTMLInputElement>(null);

  const GRID_SIZES: Record<GridSize, number> = {
    small: 10,
    medium: 20,
    large: 40,
  };

  // 更新缩放百分比显示
  const updateZoomDisplay = useCallback((viewport?: { zoom?: number }) => {
    if (viewport && viewport.zoom !== undefined) {
      setZoomPercent(Math.round(viewport.zoom * 100));
    }
  }, []);

  // 初始的 fitView 和异步载入工作流都不会触发 onViewportChange，
  // 导致百分比一直显示 100%（实际可能是 29%）。这里多次取样对齐。
  useEffect(() => {
    if (!reactFlowInstance) return;
    const sync = () => {
      try {
        const vp = reactFlowInstance.getViewport?.();
        if (vp && typeof vp.zoom === "number") setZoomPercent(Math.round(vp.zoom * 100));
      } catch { /* 实例未就绪就算了 */ }
    };
    const timers = [50, 400, 900, 1600].map((ms) => window.setTimeout(sync, ms));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [reactFlowInstance]);

  const handleFitView = useCallback(() => {
    if (reactFlowInstance) {
      reactFlowInstance.fitView({ padding: 0.2 });
    }
  }, [reactFlowInstance]);

  const handleZoomIn = useCallback(() => {
    if (reactFlowInstance) {
      const currentZoom = reactFlowInstance.getZoom();
      const newZoom = Math.min(currentZoom * 1.2, 5);
      reactFlowInstance.setViewport({ zoom: newZoom, smoothScroll: true });
    }
  }, [reactFlowInstance]);

  const handleZoomOut = useCallback(() => {
    if (reactFlowInstance) {
      const currentZoom = reactFlowInstance.getZoom();
      const newZoom = Math.max(currentZoom / 1.2, 0.1);
      reactFlowInstance.setViewport({ zoom: newZoom, smoothScroll: true });
    }
  }, [reactFlowInstance]);

  const handleResetZoom = useCallback(() => {
    if (reactFlowInstance) {
      reactFlowInstance.setViewport({ zoom: 1, x: 0, y: 0, smoothScroll: true });
    }
  }, [reactFlowInstance]);

  const handleZoomTo = useCallback((percent: number) => {
    if (reactFlowInstance) {
      const zoom = percent / 100;
      reactFlowInstance.setViewport({ zoom, smoothScroll: true });
    }
  }, [reactFlowInstance]);

  const handleZoomInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setZoomInput(e.target.value);
  }, []);

  const handleZoomInputSubmit = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const value = parseInt(zoomInput);
      if (!isNaN(value) && value >= 10 && value <= 500) {
        handleZoomTo(value);
        setShowZoomInput(false);
      }
    }
  }, [zoomInput, handleZoomTo]);

  const handleZoomInputBlur = useCallback(() => {
    setTimeout(() => setShowZoomInput(false), 200);
  }, []);

  const handleToggleGrid = useCallback(() => {
    setShowGrid(v => !v);
  }, []);

  const handleGridSizeChange = useCallback((size: GridSize) => {
    setGridSize(size);
  }, []);

  const presetZoms = [25, 50, 75, 100, 150, 200];

  return (
    <div style={styles.container}>
      {/* Fit View */}
      <button style={styles.btn} onClick={handleFitView} title="适应视图 (F)">⊞</button>
      
      {/* Zoom Out */}
      <button style={styles.btn} onClick={handleZoomOut} title="缩小 (-)">−</button>
      
      {/* Zoom In */}
      <button style={styles.btn} onClick={handleZoomIn} title="放大 (+)">+</button>
      
      {/* Reset Zoom */}
      <button style={styles.btn} onClick={handleResetZoom} title="重置 (0)">1:1</button>
      
      <div style={styles.divider} />
      
      {/* Zoom Percentage Display */}
      <button
        style={{ ...styles.btn, ...styles.zoomDisplay, minWidth: 48 }}
        onClick={() => setShowZoomInput(!showZoomInput)}
        title="点击输入精确比例"
      >
        {zoomPercent}%
      </button>
      
      {/* Zoom Input Modal */}
      {showZoomInput && (
        <div style={styles.zoomInputGroup}>
          <input
            ref={zoomInputRef}
            type="number"
            min={10}
            max={500}
            value={zoomInput || zoomPercent.toString()}
            onChange={handleZoomInputChange}
            onKeyDown={handleZoomInputSubmit}
            onBlur={handleZoomInputBlur}
            placeholder="输入比例..."
            style={styles.zoomInput}
            autoFocus
          />
          <button
            style={styles.zoomConfirmBtn}
            onClick={() => {
              const value = parseInt(zoomInput);
              if (!isNaN(value)) handleZoomTo(value);
              setShowZoomInput(false);
            }}
          >
            ✓
          </button>
        </div>
      )}
      
      {/* Preset Zoom Buttons */}
      <div style={styles.presetGroup}>
        {presetZoms.map(p => (
          <button
            key={p}
            style={{
              ...styles.presetBtn,
              ...(zoomPercent === p ? styles.presetBtnActive : {}),
            }}
            onClick={() => handleZoomTo(p)}
            title={`${p}%`}
          >
            {p}%
          </button>
        ))}
      </div>
      
      <div style={styles.divider} />
      
      {/* Grid Toggle */}
      <button
        style={{ ...styles.btn, ...(showGrid ? styles.btnActive : {}) }}
        onClick={handleToggleGrid}
        title="切换网格 (G)"
      >
        ▦
      </button>
      
      {showGrid && (
        <>
          <div style={styles.divider} />
          <div style={styles.gridSizeGroup}>
            <button
              style={{ ...styles.gridBtn, ...(gridSize === "small" ? styles.gridBtnActive : {}) }}
              onClick={() => handleGridSizeChange("small")}
              title="小网格"
            >·</button>
            <button
              style={{ ...styles.gridBtn, ...(gridSize === "medium" ? styles.gridBtnActive : {}) }}
              onClick={() => handleGridSizeChange("medium")}
              title="中网格"
            >∘</button>
            <button
              style={{ ...styles.gridBtn, ...(gridSize === "large" ? styles.gridBtnActive : {}) }}
              onClick={() => handleGridSizeChange("large")}
              title="大网格"
            >○</button>
          </div>
        </>
      )}
    </div>
  );
}

const styles = {
  container: {
    position: "absolute",
    bottom: 16,
    right: 16,
    background: "#2a2a2a",
    border: "1px solid #555",
    borderRadius: 6,
    padding: "4px 8px",
    display: "flex",
    gap: 4,
    alignItems: "center",
    boxShadow: "0 2px 8px rgba(0,0,0,0.5)",
    zIndex: 50,
    flexWrap: "wrap" as const,
    maxWidth: "calc(100% - 200px)",
  } as React.CSSProperties,
  btn: {
    width: 28,
    height: 28,
    borderRadius: 4,
    border: "1px solid #444",
    background: "#353535",
    color: "#999",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 12,
    transition: "all 0.15s",
  } as React.CSSProperties,
  zoomDisplay: {
    minWidth: 44,
    fontSize: 11,
    color: THEME.color.accent,
    fontWeight: 500,
  } as React.CSSProperties,
  zoomInputGroup: {
    display: "flex",
    gap: 2,
    alignItems: "center",
  } as React.CSSProperties,
  zoomInput: {
    width: 50,
    height: 28,
    background: "#1a1a1a",
    border: "1px solid #555",
    borderRadius: 4,
    color: "#DDD",
    fontSize: 11,
    textAlign: "center" as const,
    outline: "none",
  } as React.CSSProperties,
  zoomConfirmBtn: {
    width: 24,
    height: 28,
    background: THEME.color.accent + "20",
    border: "1px solid " + THEME.color.accent,
    borderRadius: 4,
    color: THEME.color.accent,
    cursor: "pointer",
    fontSize: 12,
  } as React.CSSProperties,
  presetGroup: {
    display: "flex",
    gap: 2,
  } as React.CSSProperties,
  presetBtn: {
    height: 22,
    padding: "0 6px",
    borderRadius: 3,
    border: "1px solid #444",
    background: "#2a2a2a",
    color: "#888",
    cursor: "pointer",
    fontSize: 10,
    transition: "all 0.15s",
  } as React.CSSProperties,
  presetBtnActive: {
    background: THEME.color.accent,
    borderColor: THEME.color.accent,
    color: "#fff",
  } as React.CSSProperties,
  btnActive: {
    background: "#454545",
    borderColor: "#888",
    color: "#DDD",
  } as React.CSSProperties,
  divider: {
    width: 1,
    height: 20,
    background: "#555",
  } as React.CSSProperties,
  gridSizeGroup: {
    display: "flex",
    gap: 2,
  } as React.CSSProperties,
  gridBtn: {
    width: 20,
    height: 20,
    borderRadius: 3,
    border: "1px solid #444",
    background: "#2a2a2a",
    color: "#666",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 10,
    transition: "all 0.15s",
  } as React.CSSProperties,
  gridBtnActive: {
    background: "#BB86FC",
    borderColor: "#BB86FC",
    color: "#202020",
  } as React.CSSProperties,
};
