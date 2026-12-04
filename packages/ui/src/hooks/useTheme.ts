import { useState, useEffect, useCallback } from "react";
import { THEMES, type ThemeId } from "../theme/index.ts";

export type ThemeMode = ThemeId | 'dark' | 'light';

const THEME_COLORS: Record<string, Record<string, string>> = {
  dark: THEMES.midnight.colors,
  light: THEMES.arctic.colors,
  ...Object.fromEntries(
    Object.entries(THEMES).map(([id, theme]) => [id, theme.colors])
  ),
};

export function useTheme() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem("theme-mode") as ThemeMode;
    if (saved && (saved === 'dark' || saved === 'light' || saved in THEMES)) {
      return saved;
    }
    return "dark";
  });

  useEffect(() => {
    const root = document.documentElement;
    const colors = THEME_COLORS[theme] || THEME_COLORS.dark;
    Object.entries(colors).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });
    localStorage.setItem("theme-mode", theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme(t => t === "dark" ? "light" : "dark");
  }, []);

  const applyTheme = useCallback((themeId: string) => {
    setTheme(themeId as ThemeMode);
  }, []);

  // 兼容：部分界面按 isDark 判断当前是不是深色
  const isDark = theme !== 'light' && theme !== 'arctic';
  return { theme, toggleTheme, applyTheme, isDark };
}
