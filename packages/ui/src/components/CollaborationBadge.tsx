import React from 'react';
import { THEME } from '../theme/index.ts';

export interface Collaborator {
  id: string;
  name: string;
  avatar?: string;
  color: string;
  isOnline: boolean;
  cursorPosition?: { x: number; y: number };
  selectedNodes?: string[];
}

interface Props {
  collaborators: Collaborator[];
  onHover?: (collaborator: Collaborator | null) => void;
}

export function CollaborationBadge({ collaborators, onHover }: Props) {
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);

  const onlineCount = collaborators.filter(c => c.isOnline).length;

  if (collaborators.length === 0) return null;

  return (
    <div style={styles.container}>
      {/* Online Count */}
      <div style={styles.countBadge}>
        <span style={styles.onlineDot} />
        <span style={styles.countText}>{onlineCount} 人在线</span>
      </div>

      {/* Collaborator Avatars */}
      <div style={styles.avatarGroup}>
        {collaborators.slice(0, 5).map(col => (
          <div
            key={col.id}
            style={{
              ...styles.avatarWrapper,
              borderColor: col.isOnline ? col.color : '#555',
            }}
            onMouseEnter={() => {
              setHoveredId(col.id);
              onHover?.(col);
            }}
            onMouseLeave={() => {
              setHoveredId(null);
              onHover?.(null);
            }}
          >
            {col.avatar ? (
              <img src={col.avatar} alt={col.name} style={styles.avatar} />
            ) : (
              <span style={{ ...styles.avatarInitial, background: col.color }}>
                {col.name[0]}
              </span>
            )}
            {col.isOnline && <span style={styles.onlineIndicator} />}
            
            {/* Tooltip */}
            {hoveredId === col.id && (
              <div style={styles.tooltip}>
                <div style={styles.tooltipName}>{col.name}</div>
                <div style={styles.tooltipStatus}>
                  {col.isOnline ? '🟢 在线' : '⚪ 离线'}
                </div>
                {col.cursorPosition && (
                  <div style={styles.tooltipPos}>
                    位置: ({Math.round(col.cursorPosition.x)}, {Math.round(col.cursorPosition.y)})
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        
        {collaborators.length > 5 && (
          <div style={styles.moreBadge}>+{collaborators.length - 5}</div>
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    position: 'absolute' as const,
    top: 12,
    right: 12,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    background: 'rgba(26,26,26,0.9)',
    border: '1px solid #444',
    borderRadius: 20,
    padding: '4px 10px',
    zIndex: 100,
    backdropFilter: 'blur(8px)',
  },
  countBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: '50%',
    background: THEME.color.success,
    animation: 'pulse 2s infinite',
  },
  countText: {
    fontSize: 11,
    color: '#888',
  },
  avatarGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: -4,
  },
  avatarWrapper: {
    position: 'relative' as const,
    width: 28,
    height: 28,
    borderRadius: '50%',
    border: '2px solid transparent',
    marginLeft: -6,
    cursor: 'pointer',
    transition: 'transform 0.15s, border-color 0.15s',
    '&:hover': {
      transform: 'scale(1.1)',
      zIndex: 10,
    },
  },
  avatar: {
    width: '100%',
    height: '100%',
    borderRadius: '50%',
    objectFit: 'cover' as const,
  },
  avatarInitial: {
    width: '100%',
    height: '100%',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 12,
    fontWeight: 600,
    color: '#fff',
  },
  onlineIndicator: {
    position: 'absolute' as const,
    bottom: 0,
    right: 0,
    width: 8,
    height: 8,
    borderRadius: '50%',
    background: THEME.color.success,
    border: '2px solid #1a1a1a',
  },
  tooltip: {
    position: 'absolute' as const,
    bottom: 36,
    left: '50%',
    transform: 'translateX(-50%)',
    background: '#2a2a2a',
    border: '1px solid #444',
    borderRadius: 6,
    padding: '8px 12px',
    minWidth: 120,
    zIndex: 1000,
    boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
  },
  tooltipName: {
    fontSize: 12,
    fontWeight: 600,
    color: '#DDD',
    marginBottom: 4,
  },
  tooltipStatus: {
    fontSize: 11,
    color: '#888',
  },
  tooltipPos: {
    fontSize: 10,
    color: '#666',
    fontFamily: 'monospace',
    marginTop: 4,
  },
  moreBadge: {
    width: 28,
    height: 28,
    borderRadius: '50%',
    background: '#333',
    border: '2px solid #444',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 10,
    color: '#888',
    marginLeft: -6,
  },
};
