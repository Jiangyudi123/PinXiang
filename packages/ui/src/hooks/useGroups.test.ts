import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGroups } from './useGroups';
import type { Node } from 'reactflow';

describe('useGroups', () => {
  const mockNodes: Node[] = [
    { id: 'node-1', type: 'start', position: { x: 0, y: 0 }, data: { label: 'Node 1' }, width: 150, height: 40 },
    { id: 'node-2', type: 'prompt', position: { x: 200, y: 0 }, data: { label: 'Node 2' }, width: 150, height: 40 },
    { id: 'node-3', type: 'image_model', position: { x: 400, y: 0 }, data: { label: 'Node 3' }, width: 150, height: 40 },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should start with no groups', () => {
    const { result } = renderHook(() => useGroups());
    
    expect(result.current.groups).toEqual([]);
    expect(result.current.selectedGroupId).toBeNull();
  });

  it('should create a group', () => {
    const { result } = renderHook(() => useGroups());
    
    act(() => {
      result.current.createGroup(['node-1', 'node-2'], mockNodes);
    });
    
    expect(result.current.groups).toHaveLength(1);
    expect(result.current.groups[0].nodeIds).toContain('node-1');
    expect(result.current.groups[0].nodeIds).toContain('node-2');
    expect(result.current.selectedGroupId).toBe(result.current.groups[0].id);
  });

  it('should delete a group', () => {
    const { result } = renderHook(() => useGroups());
    
    let groupId: string;
    act(() => {
      const group = result.current.createGroup(['node-1', 'node-2'], mockNodes);
      groupId = group.id;
    });
    
    act(() => {
      result.current.deleteGroup(groupId!);
    });
    
    expect(result.current.groups).toHaveLength(0);
    expect(result.current.selectedGroupId).toBeNull();
  });

  it('should toggle group collapse state', () => {
    const { result } = renderHook(() => useGroups());
    
    let groupId: string;
    act(() => {
      const group = result.current.createGroup(['node-1'], mockNodes);
      groupId = group.id;
    });
    
    act(() => {
      result.current.toggleGroup(groupId!);
    });
    
    expect(result.current.groups[0].collapsed).toBe(true);
    
    act(() => {
      result.current.toggleGroup(groupId!);
    });
    
    expect(result.current.groups[0].collapsed).toBe(false);
  });

  it('should get group for a node', () => {
    const { result } = renderHook(() => useGroups());
    
    act(() => {
      result.current.createGroup(['node-1', 'node-2'], mockNodes);
    });
    
    const group = result.current.getGroupForNode('node-1');
    expect(group).not.toBeNull();
    expect(group!.nodeIds).toContain('node-1');
    
    const noGroup = result.current.getGroupForNode('node-3');
    expect(noGroup).toBeNull();
  });

  it('should select and deselect groups', () => {
    const { result } = renderHook(() => useGroups());
    
    act(() => {
      result.current.createGroup(['node-1'], mockNodes);
      result.current.createGroup(['node-2'], mockNodes);
    });
    
    act(() => {
      result.current.selectGroup(result.current.groups[1].id);
    });
    
    expect(result.current.selectedGroupId).toBe(result.current.groups[1].id);
    
    act(() => {
      result.current.selectGroup(null);
    });
    
    expect(result.current.selectedGroupId).toBeNull();
  });
});
