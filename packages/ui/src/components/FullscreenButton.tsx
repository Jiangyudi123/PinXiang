import { memo, useState } from 'react';

interface FullscreenButtonProps {
  onToggle?: (isFullscreen: boolean) => void;
}

const MaximizeIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>
  </svg>
);

const MinimizeIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M5 16h3a2 2 0 0 1 2 2v3"/>
  </svg>
);

export const FullscreenButton = memo(({ onToggle }: FullscreenButtonProps) => {
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => {
        setIsFullscreen(true);
        onToggle?.(true);
      }).catch(err => {
        console.error('Failed to enter fullscreen:', err);
      });
    } else {
      document.exitFullscreen().then(() => {
        setIsFullscreen(false);
        onToggle?.(false);
      });
    }
  };

  return (
    <button
      onClick={toggleFullscreen}
      title={isFullscreen ? '退出全屏 (F11)' : '全屏显示 (F11)'}
      style={{
        background: '#21262d',
        border: '1px solid #30363d',
        borderRadius: 6,
        padding: '6px 12px',
        color: '#c9d1d9',
        cursor: 'pointer',
        fontSize: 12,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        transition: 'all 0.15s',
        marginLeft: 8,
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = '#30363d';
        (e.currentTarget as HTMLButtonElement).style.borderColor = '#484f58';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = '#21262d';
        (e.currentTarget as HTMLButtonElement).style.borderColor = '#30363d';
      }}
    >
      {isFullscreen ? <MinimizeIcon /> : <MaximizeIcon />}
      <span>{isFullscreen ? '退出' : '全屏'}</span>
    </button>
  );
});

FullscreenButton.displayName = 'FullscreenButton';
