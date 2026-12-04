import React from 'react';

interface ExecutionBadgeProps {
  status: 'idle' | 'running' | 'success' | 'error' | 'skipped';
  progress?: number;
  duration?: number;
  showTooltip?: boolean;
}

export function ExecutionBadge({ status, progress = 0, duration, showTooltip = false }: ExecutionBadgeProps) {
  const [showTooltipState, setShowTooltipState] = React.useState(false);
  
  const statusConfig = {
    idle: { icon: '○', color: '#666', label: '未执行' },
    running: { icon: '⟳', color: '#FF9800', label: '运行中' },
    success: { icon: '✓', color: '#4CAF50', label: '成功' },
    error: { icon: '✗', color: '#F44336', label: '失败' },
    skipped: { icon: '→', color: '#9E9E9E', label: '跳过' },
  };
  
  const config = statusConfig[status];
  const tooltipText = duration !== undefined 
    ? `耗时: ${duration.toFixed(2)}s` 
    : config.label;

  return (
    <div 
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 16,
        height: 16,
        cursor: showTooltip ? 'help' : 'default',
      }}
      onMouseEnter={() => showTooltip && setShowTooltipState(true)}
      onMouseLeave={() => setShowTooltipState(false)}
    >
      {/* 状态图标 */}
      <span style={{
        fontSize: 10,
        color: config.color,
        fontWeight: 700,
        animation: status === 'running' ? 'pulse-badge 1s ease-in-out infinite' : 'none',
        lineHeight: 1,
      }}>
        {config.icon}
      </span>
      
      {/* Tooltip */}
      {(showTooltip && showTooltipState) && (
        <div style={tooltipStyle}>
          {tooltipText}
        </div>
      )}
      
      {/* 进度条（仅运行中显示） */}
      {status === 'running' && (
        <div style={progressContainerStyle}>
          <div style={{
            ...progressBarStyle,
            width: `${progress}%`,
          }} />
        </div>
      )}
    </div>
  );
}

const tooltipStyle: React.CSSProperties = {
  position: 'absolute',
  bottom: '100%',
  left: '50%',
  transform: 'translateX(-50%)',
  background: 'rgba(0,0,0,0.9)',
  color: '#DDD',
  fontSize: 10,
  padding: '2px 6px',
  borderRadius: 4,
  whiteSpace: 'nowrap',
  marginBottom: 4,
  zIndex: 1000,
  pointerEvents: 'none',
};

const progressContainerStyle: React.CSSProperties = {
  position: 'absolute',
  bottom: -4,
  left: 0,
  right: 0,
  height: 2,
  background: 'rgba(255,152,0,0.2)',
  borderRadius: 1,
};

const progressBarStyle: React.CSSProperties = {
  height: '100%',
  background: 'linear-gradient(90deg, #FF9800, #FFC107)',
  borderRadius: 1,
  transition: 'width 0.3s ease',
};
