import React from 'react';

interface ProgressBarProps {
  progress: number;
  status: 'running' | 'success' | 'error';
  height?: number;
}

export function NodeProgressBar({ progress, status, height = 3 }: ProgressBarProps) {
  const color = status === 'success' ? '#4CAF50' : 
                status === 'error' ? '#F44336' : '#FF9800';
  
  return (
    <div style={containerStyle(height)}>
      <div style={{
        ...barStyle,
        width: `${progress}%`,
        background: `linear-gradient(90deg, ${color}, ${color}CC)`,
        boxShadow: status === 'running' ? `0 0 6px ${color}88` : 'none',
      }} />
    </div>
  );
}

function containerStyle(height: number): React.CSSProperties {
  return {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height,
    background: 'rgba(0,0,0,0.3)',
    borderRadius: `0 0 8px 8px`,
    overflow: 'hidden',
  };
}

function barStyle(): React.CSSProperties {
  return {
    height: '100%',
    transition: 'width 0.3s ease, box-shadow 0.3s ease',
  };
}
