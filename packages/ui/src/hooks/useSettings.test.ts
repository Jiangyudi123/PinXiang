import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSettings } from './useSettings';

describe('useSettings', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('should load default settings when nothing is stored', () => {
    const { result } = renderHook(() => useSettings());
    
    expect(result.current.settings.theme).toBe('dark');
    expect(result.current.settings.fontSize).toBe(14);
    expect(result.current.settings.layoutDensity).toBe('normal');
    expect(result.current.settings.themeMode).toBe('dark');
  });

  it('should load saved settings from localStorage', () => {
    const savedSettings = {
      theme: 'light',
      fontSize: 16,
      layoutDensity: 'compact',
      themeMode: 'light',
      accentColor: '#ff0000',
    };
    localStorage.setItem('ai-workflow-settings', JSON.stringify(savedSettings));
    
    const { result } = renderHook(() => useSettings());
    
    expect(result.current.settings.theme).toBe('light');
    expect(result.current.settings.fontSize).toBe(16);
    expect(result.current.settings.accentColor).toBe('#ff0000');
  });

  it('should update a single setting', () => {
    const { result } = renderHook(() => useSettings());
    
    act(() => {
      result.current.updateSetting('fontSize', 16);
    });
    
    expect(result.current.settings.fontSize).toBe(16);
    expect(result.current.settings.theme).toBe('dark'); // unchanged
  });

  it('should persist settings to localStorage', () => {
    const { result } = renderHook(() => useSettings());
    
    act(() => {
      result.current.updateSetting('accentColor', '#123456');
    });
    
    const saved = JSON.parse(localStorage.getItem('ai-workflow-settings') || '{}');
    expect(saved.accentColor).toBe('#123456');
  });

  it('should reset settings to defaults', () => {
    const { result } = renderHook(() => useSettings());
    
    act(() => {
      result.current.updateSetting('fontSize', 18);
    });
    
    act(() => {
      result.current.resetSettings();
    });
    
    expect(result.current.settings.fontSize).toBe(14);
    expect(result.current.settings.theme).toBe('dark');
  });

  it('should handle invalid localStorage data gracefully', () => {
    localStorage.setItem('ai-workflow-settings', 'invalid json');
    
    const { result } = renderHook(() => useSettings());
    
    expect(result.current.settings).toEqual(expect.objectContaining({
      theme: 'dark',
      fontSize: 14,
    }));
  });
});
