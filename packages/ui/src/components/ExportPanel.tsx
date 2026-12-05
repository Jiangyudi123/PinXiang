import React, { useState, useRef } from 'react';
import { EmojiIcon } from "./Icon.tsx";
import { toast } from "./ToastContainer.tsx";
import { THEME } from '../theme/index.ts';
import type { Node, Edge } from 'reactflow';

export interface ExportOptions {
  format: 'png' | 'svg' | 'json';
  resolution: 1 | 2 | 3;
  backgroundColor: string;
  includeBackground: boolean;
  includeGrid: boolean;
  includeLegend: boolean;
}

interface Props {
  nodes: Node[];
  edges: Edge[];
  workflowName: string;
  onClose: () => void;
  onExport: (options: ExportOptions) => void;
}

export function ExportPanel({ nodes, edges, workflowName, onClose, onExport }: Props) {
  const [options, setOptions] = useState<ExportOptions>({
    format: 'png',
    resolution: 2,
    backgroundColor: '#1a1a1a',
    includeBackground: true,
    includeGrid: false,
    includeLegend: true,
  });
  const [exporting, setExporting] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const handleExport = async () => {
    if (options.format === 'png' || options.format === 'svg') {
      setExporting(true);
      try {
        await simulateExport(options);
        onExport(options);
        toast.success(`已导出 ${options.format.toUpperCase()}`);
        onClose();
      } catch (e) {
        toast.error('导出失败');
      } finally {
        setExporting(false);
      }
    } else {
      // JSON export
      const data = {
        name: workflowName,
        version: '1.0',
        exportedAt: new Date().toISOString(),
        nodes: nodes.map(n => ({
          id: n.id,
          type: n.type,
          position: n.position,
          data: n.data,
        })),
        edges: edges.map(e => ({
          id: e.id,
          source: e.source,
          target: e.target,
          type: e.type,
          data: e.data,
        })),
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${workflowName.replace(/\s+/g, '-')}-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onExport(options);
      onClose();
    }
  };

  const simulateExport = async (opts: ExportOptions) => {
    // Simulate export process
    await new Promise(resolve => setTimeout(resolve, 500));
    
    if (opts.format === 'png') {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const scale = opts.resolution;
          canvas.width = 1920 * scale;
          canvas.height = 1080 * scale;
          
          // Draw background
          ctx.fillStyle = opts.backgroundColor;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          
          // Draw grid
          if (opts.includeGrid) {
            ctx.strokeStyle = '#333';
            ctx.lineWidth = 1;
            const gridSize = 20 * scale;
            for (let x = 0; x < canvas.width; x += gridSize) {
              ctx.beginPath();
              ctx.moveTo(x, 0);
              ctx.lineTo(x, canvas.height);
              ctx.stroke();
            }
            for (let y = 0; y < canvas.height; y += gridSize) {
              ctx.beginPath();
              ctx.moveTo(0, y);
              ctx.lineTo(canvas.width, y);
              ctx.stroke();
            }
          }
          
          // Draw nodes
          const nodeSpacing = 150 * scale;
          const startY = 100 * scale;
          nodes.forEach((node, i) => {
            const x = 100 * scale + (i % 5) * nodeSpacing;
            const y = startY + Math.floor(i / 5) * nodeSpacing * 1.5;
            
            // Node background
            ctx.fillStyle = '#2a2a2a';
            ctx.strokeStyle = '#4f7cff';
            ctx.lineWidth = 2;
            roundRect(ctx, x, y, 120 * scale, 40 * scale, 8 * scale);
            ctx.fill();
            ctx.stroke();
            
            // Node label
            ctx.fillStyle = '#DDD';
            ctx.font = `${12 * scale}px sans-serif`;
            ctx.fillText(node.data?.label || node.type, x + 10 * scale, y + 25 * scale);
          });
          
          // Download
          canvas.toBlob((blob) => {
            if (blob) {
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${workflowName.replace(/\s+/g, '-')}-export.png`;
              a.click();
              URL.revokeObjectURL(url);
            }
          });
        }
      }
    }
  };

  const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.container} onClick={e => e.stopPropagation()}>
        <div style={styles.header}>
          <div>
            <h2 style={styles.title}><EmojiIcon name="📤" size={16} /> 导出工作流</h2>
            <p style={styles.subtitle}>{workflowName}</p>
          </div>
          <button style={styles.closeBtn} onClick={onClose}>×</button>
        </div>

        {/* Format Selection */}
        <div style={styles.section}>
          <div style={styles.sectionTitle}>导出格式</div>
          <div style={styles.formatGroup}>
            {(['png', 'svg', 'json'] as const).map(fmt => (
              <button
                key={fmt}
                style={{
                  ...styles.formatBtn,
                  ...(options.format === fmt ? styles.formatBtnActive : {}),
                }}
                onClick={() => setOptions({ ...options, format: fmt })}
              >
                <EmojiIcon name={fmt === 'png' ? '🖼' : '📄'} size={13} /> {fmt.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {/* PNG Options */}
        {options.format === 'png' && (
          <>
            <div style={styles.section}>
              <div style={styles.sectionTitle}>分辨率</div>
              <div style={styles.formatGroup}>
                {([1, 2, 3] as const).map(res => (
                  <button
                    key={res}
                    style={{
                      ...styles.formatBtn,
                      ...(options.resolution === res ? styles.formatBtnActive : {}),
                    }}
                    onClick={() => setOptions({ ...options, resolution: res })}
                  >
                    {res}x
                  </button>
                ))}
              </div>
            </div>

            <div style={styles.section}>
              <div style={styles.sectionTitle}>背景</div>
              <div style={styles.formatGroup}>
                {[
                  { value: '#1a1a1a', label: '深色' },
                  { value: '#ffffff', label: '白色' },
                  { value: 'transparent', label: '透明' },
                ].map(bg => (
                  <button
                    key={bg.value}
                    style={{
                      ...styles.formatBtn,
                      ...(options.backgroundColor === bg.value ? styles.formatBtnActive : {}),
                      background: bg.value === 'transparent' ? 'repeating-conic-gradient(#444 0% 25%, #666 0% 50%) 50% / 10px 10px' : bg.value,
                    }}
                    onClick={() => setOptions({ ...options, backgroundColor: bg.value })}
                  >
                    {bg.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={styles.section}>
              <div style={styles.sectionTitle}>包含元素</div>
              {[
                { key: 'includeBackground', label: '背景' },
                { key: 'includeGrid', label: '网格' },
                { key: 'includeLegend', label: '图例' },
              ].map(item => (
                <label key={item.key} style={styles.checkbox}>
                  <input
                    type="checkbox"
                    checked={options[item.key as keyof ExportOptions] as boolean}
                    onChange={e => setOptions({ ...options, [item.key]: e.target.checked })}
                    style={styles.checkboxInput}
                  />
                  <span style={styles.checkboxLabel}>{item.label}</span>
                </label>
              ))}
            </div>
          </>
        )}

        {/* Info */}
        <div style={styles.info}>
          <div style={styles.infoItem}>
            <span style={styles.infoLabel}>节点数:</span>
            <span style={styles.infoValue}>{nodes.length}</span>
          </div>
          <div style={styles.infoItem}>
            <span style={styles.infoLabel}>连线数:</span>
            <span style={styles.infoValue}>{edges.length}</span>
          </div>
          <div style={styles.infoItem}>
            <span style={styles.infoLabel}>预览:</span>
            <span style={styles.infoValue}>
              {options.format === 'png' ? `${1920 * options.resolution}×${1080 * options.resolution}px` : '-'}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div style={styles.actions}>
          <button style={styles.cancelBtn} onClick={onClose}>取消</button>
          <button 
            style={{
              ...styles.exportBtn,
              opacity: exporting ? 0.7 : 1,
            }}
            onClick={handleExport}
            disabled={exporting}
          >
            {exporting ? '导出中...' : '导出'}
          </button>
        </div>

        {/* Hidden canvas for PNG export */}
        <canvas ref={canvasRef} style={{ display: 'none' }} />
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: 'fixed' as const,
    inset: 0,
    background: 'rgba(0,0,0,0.7)',
    backdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  container: {
    background: THEME.bg.card,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.lg,
    width: '90%',
    maxWidth: 480,
    maxHeight: '85vh',
    overflow: 'auto',
    display: 'flex',
    flexDirection: 'column' as const,
    boxShadow: THEME.shadow.lg,
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: '16px 20px',
    borderBottom: `1px solid ${THEME.border.default}`,
  },
  title: {
    fontSize: 18,
    fontWeight: 600,
    color: THEME.text.primary,
    margin: 0,
  },
  subtitle: {
    fontSize: 12,
    color: THEME.text.secondary,
    margin: '4px 0 0',
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: THEME.text.secondary,
    fontSize: 24,
    cursor: 'pointer',
    padding: '0 4px',
    lineHeight: 1,
  },
  section: {
    padding: '14px 20px',
    borderBottom: `1px solid ${THEME.border.subtle}`,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: 600,
    color: THEME.text.secondary,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px',
    marginBottom: 10,
  },
  formatGroup: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap' as const,
  },
  formatBtn: {
    fontSize: 12,
    padding: '6px 14px',
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.md,
    background: 'transparent',
    color: THEME.text.primary,
    cursor: 'pointer',
    transition: 'all 0.15s',
    display: 'flex',
    alignItems: 'center',
    gap: 4,
  },
  formatBtnActive: {
    background: THEME.color.accent + '22',
    borderColor: THEME.color.accent,
    color: THEME.color.accent,
  },
  checkbox: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '6px 0',
    cursor: 'pointer',
  },
  checkboxInput: {
    accentColor: THEME.color.accent,
    width: 16,
    height: 16,
    cursor: 'pointer',
  },
  checkboxLabel: {
    fontSize: 13,
    color: THEME.text.primary,
  },
  info: {
    display: 'flex',
    gap: 16,
    padding: '12px 20px',
    borderBottom: `1px solid ${THEME.border.subtle}`,
    background: THEME.bg.secondary,
  },
  infoItem: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 2,
  },
  infoLabel: {
    fontSize: 10,
    color: THEME.text.muted,
  },
  infoValue: {
    fontSize: 13,
    color: THEME.text.primary,
    fontWeight: 500,
  },
  actions: {
    display: 'flex',
    gap: 10,
    padding: '16px 20px',
    marginTop: 'auto',
  },
  cancelBtn: {
    flex: 1,
    fontSize: 13,
    padding: '8px 16px',
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.md,
    background: 'transparent',
    color: THEME.text.secondary,
    cursor: 'pointer',
    transition: 'all 0.15s',
  },
  exportBtn: {
    flex: 1,
    fontSize: 13,
    padding: '8px 16px',
    border: 'none',
    borderRadius: THEME.radius.md,
    background: `linear-gradient(135deg, ${THEME.color.accent}, ${THEME.color.primary})`,
    color: '#fff',
    cursor: 'pointer',
    fontWeight: 600,
    transition: 'all 0.15s',
  },
};
