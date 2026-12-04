import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useExecution } from './useExecution';
import type { NodeExecution } from './useExecution';

describe('useExecution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should start with empty executions', () => {
    const { result } = renderHook(() => useExecution());
    
    expect(result.current.executions.size).toBe(0);
    expect(result.current.getExecution('node-1')).toBeNull();
  });

  it('should start execution for a node', () => {
    const { result } = renderHook(() => useExecution());
    
    act(() => {
      result.current.startExecution('node-1');
    });
    
    const exec = result.current.getExecution('node-1');
    expect(exec).not.toBeNull();
    expect(exec!.status).toBe('running');
    expect(exec!.progress).toBe(0);
    expect(exec!.startTime).toBeDefined();
  });

  it('should update progress', () => {
    const { result } = renderHook(() => useExecution());
    
    act(() => {
      result.current.startExecution('node-1');
      result.current.updateProgress('node-1', 50);
    });
    
    const exec = result.current.getExecution('node-1');
    expect(exec!.progress).toBe(50);
  });

  it('should clamp progress to 0-100', () => {
    const { result } = renderHook(() => useExecution());
    
    act(() => {
      result.current.startExecution('node-1');
      result.current.updateProgress('node-1', 150);
    });
    
    expect(result.current.getExecution('node-1')!.progress).toBe(100);
    
    act(() => {
      result.current.updateProgress('node-1', -10);
    });
    
    expect(result.current.getExecution('node-1')!.progress).toBe(0);
  });

  it('should complete execution successfully', () => {
    const { result } = renderHook(() => useExecution());
    
    act(() => {
      result.current.startExecution('node-1');
      result.current.completeExecution('node-1', true);
    });
    
    const exec = result.current.getExecution('node-1');
    expect(exec!.status).toBe('success');
    expect(exec!.progress).toBe(100);
    expect(exec!.endTime).toBeDefined();
    expect(exec!.duration).toBeDefined();
  });

  it('should complete execution with error', () => {
    const { result } = renderHook(() => useExecution());
    
    act(() => {
      result.current.startExecution('node-1');
      result.current.completeExecution('node-1', false);
    });
    
    const exec = result.current.getExecution('node-1');
    expect(exec!.status).toBe('error');
  });

  it('should reset all executions', () => {
    const { result } = renderHook(() => useExecution());
    
    act(() => {
      result.current.startExecution('node-1');
      result.current.startExecution('node-2');
      result.current.resetAll();
    });
    
    expect(result.current.executions.size).toBe(0);
    expect(result.current.getExecution('node-1')).toBeNull();
    expect(result.current.getExecution('node-2')).toBeNull();
  });

  it('should reset single node execution', () => {
    const { result } = renderHook(() => useExecution());
    
    act(() => {
      result.current.startExecution('node-1');
      result.current.startExecution('node-2');
      result.current.resetNode('node-1');
    });
    
    expect(result.current.getExecution('node-1')).toBeNull();
    expect(result.current.getExecution('node-2')).not.toBeNull();
  });

  it('should calculate total duration', async () => {
    const { result } = renderHook(() => useExecution());
    
    act(() => {
      result.current.startExecution('node-1');
      result.current.completeExecution('node-1', true, 1000);
    });
    
    // Wait for effect to run
    await new Promise(r => setTimeout(r, 10));
    
    expect(result.current.totalDuration).toBeGreaterThanOrEqual(0);
  });
});
