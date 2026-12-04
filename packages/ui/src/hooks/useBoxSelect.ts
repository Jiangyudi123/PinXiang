/**
 * useBoxSelect - 框选功能管理 Hook
 * 
 * 支持在画布上拖拽绘制选框来批量选择节点
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import type { Node } from 'reactflow';

export interface BoxSelectState {
  isActive: boolean;
  start: { x: number; y: number };
  current: { x: number; y: number };
  selectedNodeIds: Set<string>;
}

export interface UseBoxSelectReturn {
  /** 是否正在框选 */
  isBoxSelecting: boolean;
  /** 选框起始位置 */
  boxStart: { x: number; y: number } | null;
  /** 选框当前位置 */
  boxCurrent: { x: number; y: number } | null;
  /** 框选范围内选中的节点ID */
  boxSelectedNodeIds: Set<string>;
  /** 开始框选 */
  startBoxSelect: (x: number, y: number) => void;
  /** 更新框选位置 */
  updateBoxSelect: (x: number, y: number) => void;
  /** 完成框选并返回选中节点 */
  finishBoxSelect: () => { x: number; y: number } | null;
  /** 取消框选 */
  cancelBoxSelect: () => void;
}

export function useBoxSelect(
  nodes: Node[],
  onNodesChange?: (changes: any[]) => void
): UseBoxSelectReturn {
  const [isBoxSelecting, setIsBoxSelecting] = useState(false);
  const [boxStart, setBoxStart] = useState<{ x: number; y: number } | null>(null);
  const [boxCurrent, setBoxCurrent] = useState<{ x: number; y: number } | null>(null);
  const [boxSelectedNodeIds, setBoxSelectedNodeIds] = useState<Set<string>>(new Set());
  
  const tempSelectedIds = useRef<Set<string>>(new Set());

  /**
   * 判断点是否在矩形内
   */
  const isPointInBox = useCallback((
    point: { x: number; y: number },
    box: { x: number; y: number; width: number; height: number }
  ): boolean => {
    return (
      point.x >= box.x &&
      point.x <= box.x + box.width &&
      point.y >= box.y &&
      point.y <= box.y + box.height
    );
  }, []);

  /**
   * 获取节点的边界矩形
   */
  const getNodeBounds = useCallback((node: Node): { x: number; y: number; width: number; height: number } => {
    return {
      x: node.position.x,
      y: node.position.y,
      width: node.width || 150,
      height: node.height || 40,
    };
  }, []);

  /**
   * 计算框选范围内的节点
   */
  const calculateBoxSelectedNodes = useCallback((
    start: { x: number; y: number },
    current: { x: number; y: number }
  ): Set<string> => {
    const minX = Math.min(start.x, current.x);
    const minY = Math.min(start.y, current.y);
    const maxX = Math.max(start.x, current.x);
    const maxY = Math.max(start.y, current.y);
    
    const box = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
    
    const selectedIds = new Set<string>();
    nodes.forEach(node => {
      const bounds = getNodeBounds(node);
      // 检查节点中心点是否在选框内
      const centerX = bounds.x + bounds.width / 2;
      const centerY = bounds.y + bounds.height / 2;
      if (isPointInBox({ x: centerX, y: centerY }, box)) {
        selectedIds.add(node.id);
      }
    });
    
    return selectedIds;
  }, [nodes, getNodeBounds, isPointInBox]);

  /**
   * 开始框选
   */
  const startBoxSelect = useCallback((x: number, y: number) => {
    setIsBoxSelecting(true);
    setBoxStart({ x, y });
    setBoxCurrent({ x, y });
    tempSelectedIds.current = new Set();
  }, []);

  /**
   * 更新框选位置
   */
  const updateBoxSelect = useCallback((x: number, y: number) => {
    setBoxCurrent({ x, y });
    if (boxStart) {
      const selectedIds = calculateBoxSelectedNodes(boxStart, { x, y });
      tempSelectedIds.current = selectedIds;
      setBoxSelectedNodeIds(selectedIds);
    }
  }, [boxStart, calculateBoxSelectedNodes]);

  /**
   * 取消框选
   */
  const cancelBoxSelect = useCallback(() => {
    setIsBoxSelecting(false);
    setBoxStart(null);
    setBoxCurrent(null);
    setBoxSelectedNodeIds(new Set());
    tempSelectedIds.current = new Set();
  }, []);

  /**
   * 完成框选
   */
  const finishBoxSelect = useCallback((): { x: number; y: number } | null => {
    if (!isBoxSelecting || !boxStart || !boxCurrent) {
      return null;
    }
    
    // 如果选框太小，认为是点击而非框选
    const width = Math.abs(boxCurrent.x - boxStart.x);
    const height = Math.abs(boxCurrent.y - boxStart.y);
    if (width < 5 && height < 5) {
      cancelBoxSelect();
      return null;
    }
    
    const result = { x: boxStart.x, y: boxStart.y };
    setIsBoxSelecting(false);
    setBoxStart(null);
    setBoxCurrent(null);
    
    return result;
  }, [isBoxSelecting, boxStart, boxCurrent, cancelBoxSelect]);

  return {
    isBoxSelecting,
    boxStart,
    boxCurrent,
    boxSelectedNodeIds,
    startBoxSelect,
    updateBoxSelect,
    finishBoxSelect,
    cancelBoxSelect,
  };
}
