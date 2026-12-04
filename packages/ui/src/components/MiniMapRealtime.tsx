import { memo, useState, useRef, useCallback } from 'react';
import { useViewport, useNodesInitialized } from 'reactflow';
import { MiniMap } from 'reactflow';
import type { Node, Edge } from 'reactflow';
import { THEME } from '../theme/index.ts';
// reactflow v11 的 MiniMap 只吃自身 store，这里的 nodes/edges 是历史写法，类型上绕一下
const MiniMapAny = MiniMap as any;

interface MiniMapRealtimeProps {
  nodes: Node[];
  edges: Edge[];
  nodeColors?: Record<string, string>;
  className?: string;
  /** 是否在鼠标移动时更新 */
  realtime?: boolean;
}

export const MiniMapRealtime = memo(({ 
  nodes, 
  edges, 
  nodeColors, 
  className,
  realtime = true
}: MiniMapRealtimeProps) => {
  const [isHovered, setIsHovered] = useState(false);
  const { x, y, zoom } = useViewport();
  const nodesInitialized = useNodesInitialized();
  const prevViewport = useRef({ x, y, zoom });

  // 实时更新模式：每次视口变化都重新渲染
  const shouldUpdate = !realtime || isHovered || prevViewport.current.x !== x 
    || prevViewport.current.y !== y 
    || prevViewport.current.zoom !== zoom;
  
  prevViewport.current = { x, y, zoom };

  return (
    <div 
      className={className}
      style={styles.wrapper}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <MiniMapAny
        nodes={nodes}
        edges={edges}
        nodeColor={(node) => {
          const state = node.data?.execution;
          if (state?.status === 'running') return THEME.color.running;
          if (state?.status === 'success') return THEME.color.success;
          if (state?.status === 'error') return THEME.color.error;
          return nodeColors?.[node.type] || THEME.text.muted;
        }}
        maskColor="rgba(13, 17, 23, 0.6)"
        bgColor="#161b22"
        className={`${styles.minimap} ${isHovered ? styles.minimapActive : ''}`}
        pannable={isHovered}
        zoomable={isHovered}
        showInteractive={isHovered || realtime}
      />
      {isHovered && (
        <div style={styles.info}>
          <span>X: {Math.round(x)}</span>
          <span>Y: {Math.round(y)}</span>
          <span>Z: {(zoom * 100).toFixed(0)}%</span>
        </div>
      )}
    </div>
  );
});

MiniMapRealtime.displayName = 'MiniMapRealtime';

const styles = {
  wrapper: {
    position: 'absolute' as const,
    bottom: 16,
    right: 16,
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'flex-end',
    gap: 4,
    cursor: 'pointer',
  },
  minimap: {
    border: `1px solid ${THEME.border.default}` as const,
    borderRadius: THEME.radius.md,
    overflow: 'hidden',
    boxShadow: THEME.shadow.md,
    opacity: 0.6,
    transition: 'opacity 0.2s, transform 0.2s',
  },
  minimapActive: {
    opacity: 1,
    transform: 'scale(1.05)',
  },
  info: {
    display: 'flex',
    gap: 8,
    background: `${THEME.bg.card}e6`,
    padding: '4px 8px',
    borderRadius: THEME.radius.sm,
    border: `1px solid ${THEME.border.default}`,
    fontSize: 9,
    color: THEME.text.secondary,
    fontFamily: 'monospace',
  },
};

export default MiniMapRealtime;