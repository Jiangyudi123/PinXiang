/**
 * useMultiSelect - 批量选择管理 Hook
 * 
 * 支持框选、Shift点击多选、批量操作
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import type { Node, Edge } from 'reactflow';

export interface SelectionBox {
  start: { x: number; y: number };
  end: { x: number; y: number };
}

export interface SelectedNodes {
  nodeIds: Set<string>;
  nodes: Node[];
}

export interface UseMultiSelectReturn {
  /** 当前选中的节点ID集合 */
  selectedNodeIds: Set<string>;
  /** 当前选中的节点列表 */
  selectedNodes: Node[];
  /** 是否正在框选 */
  isSelecting: boolean;
  /** 选框位置 */
  selectionBox: SelectionBox | null;
  /** 设置选框 */
  setSelectionBox: (box: SelectionBox | null) => void;
  /** 选择节点（累加或替换） */
  selectNode: (nodeId: string, merge?: boolean) => void;
  /** 取消选择所有节点 */
  clearSelection: () => void;
  /** 获取选中节点的位置范围 */
  getSelectedBounds: () => { x: number; y: number; width: number; height: number } | null;
}

export function useMultiSelect(
  nodes: Node[],
  onNodesChange?: (changes: any[]) => void
): UseMultiSelectReturn {
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectionBox, setSelectionBox] = useState<SelectionBox | null>(null);
  
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const isShiftPressed = useRef(false);

  /**
   * 判断点是否在矩形内
   */
  const isPointInRect = useCallback((
    point: { x: number; y: number },
    rect: { x: number; y: number; width: number; height: number }
  ): boolean => {
    return (
      point.x >= rect.x &&
      point.x <= rect.x + rect.width &&
      point.y >= rect.y &&
      point.y <= rect.y + rect.height
    );
  }, []);

  /**
   * 获取选中节点的位置范围
   */
  const getSelectedBounds = useCallback((): { x: number; y: number; width: number; height: number } | null => {
    if (selectedNodeIds.size === 0) return null;
    
    const selectedNodes = nodes.filter(n => selectedNodeIds.has(n.id));
    if (selectedNodes.length === 0) return null;
    
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    
    selectedNodes.forEach(node => {
      minX = Math.min(minX, node.position.x);
      minY = Math.min(minY, node.position.y);
      maxX = Math.max(maxX, node.position.x + (node.width || 150));
      maxY = Math.max(maxY, node.position.y + (node.height || 40));
    });
    
    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    };
  }, [selectedNodeIds, nodes]);

  /**
   * 选择单个节点
   */
  const selectNode = useCallback((nodeId: string, merge = false) => {
    setSelectedNodeIds(prev => {
      const next = new Set(prev);
      if (merge) {
        next.add(nodeId);
      } else {
        next.clear();
        next.add(nodeId);
      }
      return next;
    });
  }, []);

  /**
   * 取消选择
   */
  const clearSelection = useCallback(() => {
    setSelectedNodeIds(new Set());
    setSelectionBox(null);
    setIsSelecting(false);
  }, []);

  // 监听 Shift 键
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        isShiftPressed.current = true;
      }
    };
    
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        isShiftPressed.current = false;
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  return {
    selectedNodeIds,
    selectedNodes: nodes.filter(n => selectedNodeIds.has(n.id)),
    isSelecting,
    selectionBox,
    setSelectionBox,
    selectNode,
    clearSelection,
    getSelectedBounds,
  };
}
