import React, { useMemo } from 'react';
import { MiniMap, type Node, type Edge } from 'reactflow';
import { STATUS_COLOR, THEME } from '../theme/index.ts';
// reactflow v11 的 MiniMap 只吃自身 store，这里的 nodes/edges 是历史写法，类型上绕一下
const MiniMapAny = MiniMap as any;

interface MiniMapEnhancedProps {
  nodes: Node[];
  edges: Edge[];
  nodeColors?: Record<string, string>;
  className?: string;
  show?: boolean;
}

export function MiniMapEnhanced({ nodes, edges, nodeColors, className, show = false }: MiniMapEnhancedProps) {
  // 根据节点状态着色
  const processedNodes = useMemo(() => {
    return nodes.map(node => {
      const state = node.data?.execution;
      let bgColor = nodeColors?.[node.type] || '#666';
      
      if (state?.status === 'running') {
        bgColor = STATUS_COLOR.running;
      } else if (state?.status === 'success') {
        bgColor = STATUS_COLOR.success;
      } else if (state?.status === 'error') {
        bgColor = STATUS_COLOR.error;
      }
      
      return {
        ...node,
        style: {
          ...node.style,
          background: bgColor,
          border: `1px solid ${bgColor}`,
        },
      };
    });
  }, [nodes, nodeColors]);

  if (!show) {
    return null;
  }

  return (
    <div className={className} style={styles.wrapper}>
      <MiniMapAny
        nodes={processedNodes}
        edges={edges}
        nodeColor={(node) => {
          const state = node.data?.execution;
          if (state?.status === 'running') return STATUS_COLOR.running;
          if (state?.status === 'success') return STATUS_COLOR.success;
          if (state?.status === 'error') return STATUS_COLOR.error;
          return nodeColors?.[node.type] || THEME.text.muted;
        }}
        maskColor="rgba(0, 0, 0, 0.5)"
        bgColor={THEME.bg.primary}
        style={styles.minimap as React.CSSProperties}
      />
      <div style={styles.legend}>
        <div style={styles.legendItem}>
          <span style={{ ...styles.legendDot, background: STATUS_COLOR.running }} />
          <span style={styles.legendText}>运行中</span>
        </div>
        <div style={styles.legendItem}>
          <span style={{ ...styles.legendDot, background: STATUS_COLOR.success }} />
          <span style={styles.legendText}>成功</span>
        </div>
        <div style={styles.legendItem}>
          <span style={{ ...styles.legendDot, background: STATUS_COLOR.error }} />
          <span style={styles.legendText}>失败</span>
        </div>
      </div>
    </div>
  );
}

const styles = {
  wrapper: {
    position: 'absolute' as const,
    bottom: 16,
    right: 16,
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 8,
    alignItems: 'flex-end',
    animation: 'fadeIn 0.3s ease',
  },
  minimap: {
    border: `1px solid ${THEME.border.default}` as const,
    borderRadius: THEME.radius.md,
    overflow: 'hidden',
    boxShadow: THEME.shadow.md,
  },
  legend: {
    display: 'flex',
    gap: 12,
    background: `${THEME.bg.card}e6`,
    padding: '6px 12px',
    borderRadius: THEME.radius.md,
    border: `1px solid ${THEME.border.default}`,
    backdropFilter: 'blur(8px)',
  },
  legendItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
  },
  legendText: {
    fontSize: 10,
    color: THEME.text.secondary,
  },
};