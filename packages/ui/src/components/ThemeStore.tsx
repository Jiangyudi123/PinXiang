import React, { useState } from "react";
import { THEME, THEMES } from "../theme/index.ts";
import { useSettings } from "../hooks/useSettings.ts";
import type { ThemeMode } from "../hooks/useTheme.ts";

// dark 对应 midnight，light 对应 arctic
const DARK_LIGHT_MAP: Record<string, string> = {
  'dark': 'midnight',
  'light': 'arctic',
};

// 反向映射：主题ID -> dark/light
const REVERSE_MAP: Record<string, string> = {
  'midnight': 'dark',
  'arctic': 'light',
};

interface ThemeOption {
  id: string;
  name: string;
  preview: string;
  colors: {
    primary: string;
    accent: string;
    bg: string;
  };
}

const THEMES_LIST: ThemeOption[] = [
  ...Object.values(THEMES).map(t => ({
    id: t.id,
    name: t.name,
    preview: t.icon,
    colors: {
      primary: t.colors['--bg-primary'],
      accent: t.colors['--color-accent'],
      bg: t.colors['--bg-card'],
    }
  }))
];

interface ThemeStoreProps {
  onClose: () => void;
  currentTheme: ThemeMode;
  onApplyTheme: (themeId: string) => void;
}

// 获取当前激活的主题ID
function getActiveThemeId(currentTheme: ThemeMode): string {
  // 如果是 dark/light，映射到对应的主题
  if (currentTheme === 'dark') return 'midnight';
  if (currentTheme === 'light') return 'arctic';
  // 否则直接返回（已经是主题ID）
  return currentTheme;
}

export function ThemeStore({ onClose, currentTheme, onApplyTheme }: ThemeStoreProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [customAccent, setCustomAccent] = useState("");
  const [hoveredTheme, setHoveredTheme] = useState<string | null>(null);
  const { settings, updateSetting } = useSettings();
  
  const activeThemeId = getActiveThemeId(currentTheme);

  const filteredThemes = THEMES_LIST.filter(t =>
    t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleApplyTheme = (themeId: string) => {
    onApplyTheme(themeId);
    if (customAccent) {
      document.documentElement.style.setProperty('--color-accent', customAccent);
      updateSetting('accentColor', customAccent);
    }
  };

  // 应用自定义色
  React.useEffect(() => {
    if (customAccent) {
      document.documentElement.style.setProperty('--color-accent', customAccent);
    } else {
      // 恢复默认
      const themeColors = THEMES[activeThemeId as keyof typeof THEMES]?.colors;
      if (themeColors?.['--color-accent']) {
        document.documentElement.style.setProperty('--color-accent', themeColors['--color-accent']);
      }
    }
  }, [customAccent, activeThemeId]);

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.container} onClick={e => e.stopPropagation()}>
        <div style={styles.header}>
          <div>
            <h2 style={styles.title}>主题商店</h2>
            <p style={styles.subtitle}>选择适合你的视觉风格</p>
          </div>
          <button style={styles.closeBtn} onClick={onClose}>×</button>
        </div>

        {/* Search */}
        <div style={styles.searchBox}>
          <input
            type="text"
            placeholder="搜索主题..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={styles.searchInput}
          />
        </div>

        {/* Custom Color */}
        <div style={styles.customSection}>
          <div style={styles.customLabel}>自定义强调色</div>
          <div style={styles.colorPickerRow}>
            <input
              type="color"
              value={customAccent || settings.accentColor}
              onChange={e => setCustomAccent(e.target.value)}
              style={styles.colorInput}
            />
            <span style={styles.colorHex}>{customAccent || '默认'}</span>
            {customAccent && (
              <button 
                style={styles.resetBtn}
                onClick={() => setCustomAccent('')}
              >
                重置
              </button>
            )}
          </div>
        </div>

        {/* Theme Grid */}
        <div style={styles.grid}>
          {filteredThemes.map(theme => (
            <div
              key={theme.id}
              style={{
                ...styles.themeCard,
                ...(activeThemeId === theme.id ? styles.themeCardActive : {}),
                ...(hoveredTheme === theme.id ? styles.themeCardHover : {}),
              }}
              onClick={() => handleApplyTheme(theme.id)}
              onMouseEnter={() => setHoveredTheme(theme.id)}
              onMouseLeave={() => setHoveredTheme(null)}
            >
              <div style={styles.themePreview}>
                <div
                  style={{
                    ...styles.previewSwatch,
                    background: `linear-gradient(135deg, ${theme.colors.primary} 0%, ${theme.colors.bg} 100%)`,
                  }}
                >
                  <span style={styles.previewEmoji}>{theme.preview}</span>
                </div>
                <div
                  style={{
                    ...styles.accentBar,
                    background: customAccent || theme.colors.accent,
                  }}
                />
              </div>
              <div style={styles.themeInfo}>
                <div style={styles.themeName}>{theme.name}</div>
                <div style={styles.themeColors}>
                  <span
                    style={{ ...styles.colorDot, background: customAccent || theme.colors.accent }}
                  />
                  <span style={styles.colorText}>强调色</span>
                </div>
              </div>
              {activeThemeId === theme.id && (
                <div style={styles.activeBadge}>✓ 使用中</div>
              )}
              {hoveredTheme === theme.id && activeThemeId !== theme.id && (
                <div style={styles.previewBadge}>预览</div>
              )}
            </div>
          ))}
        </div>

        {filteredThemes.length === 0 && (
          <div style={styles.empty}>未找到匹配的主题</div>
        )}
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(0,0,0,0.7)",
    zIndex: 1000,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  } as React.CSSProperties,
  container: {
    background: THEME.bg.card,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.xl,
    width: "90%",
    maxWidth: 800,
    maxHeight: "85vh",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column" as const,
  } as React.CSSProperties,
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: "20px 24px",
    borderBottom: `1px solid ${THEME.border.default}`,
  } as React.CSSProperties,
  title: {
    fontSize: 20,
    fontWeight: 700,
    color: THEME.text.primary,
    margin: 0,
  } as React.CSSProperties,
  subtitle: {
    fontSize: 13,
    color: THEME.text.muted,
    margin: "4px 0 0",
  } as React.CSSProperties,
  closeBtn: {
    background: "transparent",
    border: "none",
    color: THEME.text.muted,
    fontSize: 24,
    cursor: "pointer",
    padding: "0 8px",
    lineHeight: 1,
  } as React.CSSProperties,
  searchBox: {
    padding: "16px 24px",
    borderBottom: `1px solid ${THEME.border.default}`,
  } as React.CSSProperties,
  searchInput: {
    width: "100%",
    background: THEME.bg.secondary,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.md,
    padding: "10px 14px",
    color: THEME.text.primary,
    fontSize: 14,
    outline: "none",
    boxSizing: "border-box" as const,
  } as React.CSSProperties,
  customSection: {
    padding: "16px 24px",
    borderBottom: `1px solid ${THEME.border.default}`,
  } as React.CSSProperties,
  customLabel: {
    fontSize: 12,
    fontWeight: 600,
    color: THEME.text.secondary,
    marginBottom: 8,
    textTransform: "uppercase" as const,
    letterSpacing: "0.5px",
  } as React.CSSProperties,
  colorPickerRow: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  } as React.CSSProperties,
  colorInput: {
    width: 40,
    height: 32,
    border: "none",
    background: "transparent",
    cursor: "pointer",
    borderRadius: 4,
  } as React.CSSProperties,
  colorHex: {
    fontSize: 13,
    color: THEME.text.secondary,
    fontFamily: "monospace",
    minWidth: 60,
  } as React.CSSProperties,
  resetBtn: {
    fontSize: 11,
    padding: "4px 10px",
    border: "1px solid #555",
    borderRadius: 4,
    background: "transparent",
    color: THEME.text.secondary,
    cursor: "pointer",
  } as React.CSSProperties,
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
    gap: 16,
    padding: 24,
    overflowY: "auto" as const,
    flex: 1,
  } as React.CSSProperties,
  themeCard: {
    background: THEME.bg.secondary,
    border: `2px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.lg,
    padding: 12,
    cursor: "pointer",
    transition: "all 0.2s ease",
    position: "relative" as const,
    transform: "scale(1)",
  } as React.CSSProperties,
  themeCardActive: {
    borderColor: THEME.color.accent,
    boxShadow: `0 0 0 3px ${THEME.color.accent}33`,
  } as React.CSSProperties,
  themeCardHover: {
    transform: "scale(1.02)",
    boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
  } as React.CSSProperties,
  previewBadge: {
    position: "absolute" as const,
    top: 8,
    right: 8,
    background: THEME.color.info,
    color: "#fff",
    fontSize: 10,
    padding: "2px 6px",
    borderRadius: 10,
    fontWeight: 600,
  } as React.CSSProperties,
  themePreview: {
    borderRadius: THEME.radius.md,
    overflow: "hidden",
    marginBottom: 10,
  } as React.CSSProperties,
  previewSwatch: {
    height: 50,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  } as React.CSSProperties,
  previewEmoji: {
    fontSize: 22,
    filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.3))",
  } as React.CSSProperties,
  accentBar: {
    height: 4,
    width: "100%",
  } as React.CSSProperties,
  themeInfo: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  } as React.CSSProperties,
  themeName: {
    fontSize: 13,
    fontWeight: 600,
    color: THEME.text.primary,
  } as React.CSSProperties,
  themeColors: {
    display: "flex",
    alignItems: "center",
    gap: 4,
  } as React.CSSProperties,
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: "50%",
    display: "inline-block",
  } as React.CSSProperties,
  colorText: {
    fontSize: 11,
    color: THEME.text.muted,
  } as React.CSSProperties,
  activeBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    background: THEME.color.success,
    color: "#fff",
    fontSize: 10,
    padding: "2px 6px",
    borderRadius: 10,
    fontWeight: 600,
  } as React.CSSProperties,
  empty: {
    padding: 40,
    textAlign: "center" as const,
    color: THEME.text.muted,
    fontSize: 14,
  } as React.CSSProperties,
};
