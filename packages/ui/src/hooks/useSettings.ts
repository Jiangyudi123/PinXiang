import { useState, useEffect, useCallback } from 'react';

export type FontSize = 12 | 14 | 16 | 18;
export type LayoutDensity = 'compact' | 'normal' | 'spacious';
export type ThemeMode = 'dark' | 'light';

export interface UserSettings {
  theme: string;
  fontSize: FontSize;
  layoutDensity: LayoutDensity;
  themeMode: ThemeMode;
  accentColor: string;
  borderRadius: string;
  showGrid: boolean;
  gridSpacing: 'small' | 'medium' | 'large';
}

const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  fontSize: 14,
  layoutDensity: 'normal',
  themeMode: 'dark',
  accentColor: '#4f7cff',
  borderRadius: '8px',
  showGrid: true,
  gridSpacing: 'medium',
};

// 键名沿用旧值：改名会导致已保存的本地设置丢失，此处刻意不改
const STORAGE_KEY = 'ai-workflow-settings';

function loadSettings(): UserSettings {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(stored) };
    }
  } catch (e) {
    console.warn('Failed to load settings:', e);
  }
  return DEFAULT_SETTINGS;
}

function saveSettings(settings: UserSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn('Failed to save settings:', e);
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<UserSettings>(loadSettings);

  const updateSetting = useCallback(<K extends keyof UserSettings>(
    key: K,
    value: UserSettings[K]
  ) => {
    setSettings(prev => {
      const next = { ...prev, [key]: value };
      saveSettings(next);
      return next;
    });
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    saveSettings(DEFAULT_SETTINGS);
  }, []);

  // 应用字体大小到 CSS
  useEffect(() => {
    document.documentElement.style.fontSize = `${settings.fontSize}px`;
  }, [settings.fontSize]);

  // 应用布局密度
  useEffect(() => {
    document.documentElement.setAttribute(
      'data-density',
      settings.layoutDensity
    );
  }, [settings.layoutDensity]);

  // 应用主题模式
  useEffect(() => {
    document.documentElement.setAttribute(
      'data-theme',
      settings.themeMode
    );
  }, [settings.themeMode]);

  // 应用主色
  useEffect(() => {
    document.documentElement.style.setProperty('--accent-color', settings.accentColor);
  }, [settings.accentColor]);

  return {
    settings,
    updateSetting,
    resetSettings,
  };
}

// 预设配色方案
export const PRESET_THEMES = [
  { id: 'midnight-blue', name: '午夜蓝', colors: { primary: '#0a1628', accent: '#00d4ff', bg: '#112240' } },
  { id: 'forest', name: '森林绿', colors: { primary: '#0a1a0f', accent: '#4ade80', bg: '#1a2f1f' } },
  { id: 'sunset', name: '日落橙', colors: { primary: '#1a0a0a', accent: '#ff6b35', bg: '#2d1a1a' } },
  { id: 'purple', name: '紫罗兰', colors: { primary: '#0f0a1a', accent: '#a855f7', bg: '#1a1025' } },
  { id: 'rose', name: '玫瑰金', colors: { primary: '#1a0f14', accent: '#f43f5e', bg: '#2d1a20' } },
  { id: 'cyan', name: '青金石', colors: { primary: '#0a1a1a', accent: '#06b6d4', bg: '#1a2f2f' } },
];

// 字体大小选项
export const FONT_SIZES: { value: FontSize; label: string }[] = [
  { value: 12, label: '小' },
  { value: 14, label: '标准' },
  { value: 16, label: '大' },
  { value: 18, label: '特大' },
];

// 布局密度选项
export const LAYOUT_DENSITIES: { value: LayoutDensity; label: string; description: string }[] = [
  { value: 'compact', label: '紧凑', description: '节点高度 36px，适合大屏幕' },
  { value: 'normal', label: '标准', description: '节点高度 48px，默认设置' },
  { value: 'spacious', label: '宽松', description: '节点高度 60px，适合操作' },
];
