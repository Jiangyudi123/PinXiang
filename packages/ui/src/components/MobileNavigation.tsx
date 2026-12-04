import React from "react";

/**
 * MobileNavigation - 移动端底部导航栏
 * 在小屏幕设备上显示简化的导航
 */
export function MobileNavigation({
  onToggleSidebar,
  onToggleTaskCenter,
  onToggleSettings,
  onToggleVersionHistory,
  onToggleExport,
}: {
  onToggleSidebar: () => void;
  onToggleTaskCenter: () => void;
  onToggleSettings: () => void;
  onToggleVersionHistory?: () => void;
  onToggleExport?: () => void;
}) {
  return (
    <nav style={{...styles.nav, display: 'flex'}} className="mobile-nav">
      <button style={styles.navBtn} onClick={onToggleSidebar} title="节点库">
        <span style={styles.navIcon}>📦</span>
        <span style={styles.navLabel}>节点</span>
      </button>
      <button style={styles.navBtn} onClick={onToggleTaskCenter} title="任务中心">
        <span style={styles.navIcon}>📋</span>
        <span style={styles.navLabel}>任务</span>
      </button>
      {onToggleVersionHistory && (
        <button style={styles.navBtn} onClick={onToggleVersionHistory} title="版本历史">
          <span style={styles.navIcon}>📜</span>
          <span style={styles.navLabel}>历史</span>
        </button>
      )}
      {onToggleExport && (
        <button style={styles.navBtn} onClick={onToggleExport} title="导出">
          <span style={styles.navIcon}>📤</span>
          <span style={styles.navLabel}>导出</span>
        </button>
      )}
      <button style={styles.navBtn} onClick={onToggleSettings} title="设置">
        <span style={styles.navIcon}>⚙️</span>
        <span style={styles.navLabel}>设置</span>
      </button>
    </nav>
  );
}

const styles = {
  nav: {
    position: "fixed",
    bottom: 0,
    left: 0,
    right: 0,
    height: 60,
    background: "var(--bg-card)",
    borderTop: "1px solid var(--border-default)",
    display: "none",
    justifyContent: "space-around",
    alignItems: "center",
    zIndex: 200,
    padding: "0 8px",
    boxShadow: "0 -2px 10px rgba(0,0,0,0.3)",
  } as React.CSSProperties,
  navBtn: {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    gap: 4,
    background: "transparent",
    border: "none",
    cursor: "pointer",
    padding: "8px 12px",
    borderRadius: "var(--radius-md)",
    color: "var(--text-secondary)",
    minWidth: 50,
    transition: "all 0.2s",
  } as React.CSSProperties,
  navIcon: {
    fontSize: 22,
    filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.3))",
  } as React.CSSProperties,
  navLabel: {
    fontSize: 10,
    fontWeight: 500,
  } as React.CSSProperties,
};
