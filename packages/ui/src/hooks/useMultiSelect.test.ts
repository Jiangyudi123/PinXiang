import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMultiSelect } from './useMultiSelect';
import type { Node } from 'reactflow';

describe('useMultiSelect', () => {
  const mockNodes: Node[] = [
    { id: 'node-1', type: 'start', position: { x: 0, y: 0 }, data: { label: 'Node 1' }, width: 150, height: 40 },
    { id: 'node-2', type: 'prompt', position: { x: 200, y: 0 }, data: { label: 'Node 2' }, width: 150, height: 40 },
    { id: 'node-3', type: 'image_model', position: { x: 400, y: 0 }, data: { label: 'Node 3' }, width: 150, height: 40 },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should start with no selections', () => {
    const { result } = renderHook(() => useMultiSelect(mockNodes));
    
    expect(result.current.selectedNodeIds.size).toBe(0);
    expect(result.current.selectedNodes).toEqual([]);
    expect(result.current.getSelectedBounds()).toBeNull();
  });

  it('should select a single node', () => {
    const { result } = renderHook(() => useMultiSelect(mockNodes));
    
    act(() => {
      result.current.selectNode('node-1');
    });
    
    expect(result.current.selectedNodeIds.has('node-1')).toBe(true);
    expect(result.current.selectedNodes).toHaveLength(1);
    expect(result.current.selectedNodes[0].id).toBe('node-1');
  });

  it('should merge selection with shift click', () => {
    const { result } = renderHook(() => useMultiSelect(mockNodes));
    
    act(() => {
      result.current.selectNode('node-1');
      result.current.selectNode('node-2', true);
    });
    
    expect(result.current.selectedNodeIds.size).toBe(2);
    expect(result.current.selectedNodeIds.has('node-1')).toBe(true);
    expect(result.current.selectedNodeIds.has('node-2')).toBe(true);
  });

  it('should replace selection without shift', () => {
    const { result } = renderHook(() => useMultiSelect(mockNodes));
    
    act(() => {
      result.current.selectNode('node-1');
      result.current.selectNode('node-2'); // no merge
    });
    
    expect(result.current.selectedNodeIds.size).toBe(1);
    expect(result.current.selectedNodeIds.has('node-1')).toBe(false);
    expect(result.current.selectedNodeIds.has('node-2')).toBe(true);
  });

  it('should clear all selections', () => {
    const { result } = renderHook(() => useMultiSelect(mockNodes));
    
    act(() => {
      result.current.selectNode('node-1');
      result.current.selectNode('node-2');
      result.current.clearSelection();
    });
    
    expect(result.current.selectedNodeIds.size).toBe(0);
    expect(result.current.selectedNodes).toEqual([]);
  });

  it('should calculate selection bounds', () => {
    const { result } = renderHook(() => useMultiSelect(mockNodes));
    
    act(() => {
      result.current.selectNode('node-1');
      result.current.selectNode('node-3', true); // merge
    });
    
    expect(result.current.selectedNodeIds.size).toBe(2);
    expect(result.current.selectedNodeIds.has('node-1')).toBe(true);
    expect(result.current.selectedNodeIds.has('node-3')).toBe(true);
    
    const bounds = result.current.getSelectedBounds();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBe(0);
    expect(bounds!.y).toBe(0);
    expect(bounds!.width).toBe(550); // node-1 at x=0, node-3 at x=400 + width=150
    expect(bounds!.height).toBe(40);
  });

  it('should return null bounds when nothing selected', () => {
    const { result } = renderHook(() => useMultiSelect(mockNodes));
    
    expect(result.current.getSelectedBounds()).toBeNull();
  });
});
