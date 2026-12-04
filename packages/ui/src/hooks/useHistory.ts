/**
 * useHistory - 画布操作历史栈管理Hook
 * 
 * 支持撤销/重做功能，用于工作流编辑? * 自动追踪节点和连线的增删改操? */

import { useState, useCallback, useRef, useEffect } from 'react';
import type { Node, Edge } from 'reactflow';

export interface HistoryEntry {
  nodes: Node[];
  edges: Edge[];
  timestamp: number;
}

export interface HistoryState {
  past: HistoryEntry[];
  present: HistoryEntry;
  future: HistoryEntry[];
}

export interface UseHistoryReturn {
  /** 当前节点列表 */
  nodes: Node[];
  /** 设置节点并记录历?*/
  setNodesWithHistory: (nodes: Node[] | ((prev: Node[]) => Node[])) => void;
  /** 当前连线列表 */
  edges: Edge[];
  /** 设置连线并记录历?*/
  setEdgesWithHistory: (edges: Edge[] | ((prev: Edge[]) => Edge[])) => void;
  /** 是否可撤销 */
  canUndo: boolean;
  /** 是否可重?*/
  canRedo: boolean;
  /** 执行撤销 */
  undo: () => void;
  /** 执行重做 */
  redo: () => void;
  /** 清空历史 */
  clearHistory: () => void;
  /** 当前历史步数 */
  historyLength: number;
}

const MAX_HISTORY_SIZE = 50;

export function useHistory(
  initialNodes: Node[] = [],
  initialEdges: Edge[] = []
): UseHistoryReturn {
  const [history, setHistory] = useState<HistoryState>({
    past: [],
    present: { nodes: initialNodes, edges: initialEdges, timestamp: Date.now() },
    future: [],
  });
  
  const skipNextPush = useRef(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * 将当前状态推入历史栈
   */
  const pushToHistory = useCallback(() => {
    if (skipNextPush.current) {
      skipNextPush.current = false;
      return;
    }

    setHistory(prev => {
      const newPast = [...prev.past, prev.present];
      // 限制历史栈大小
      if (newPast.length > MAX_HISTORY_SIZE) {
        newPast.shift();
      }
      return {
        past: newPast,
        present: prev.present,
        future: [], // 新操作清空重做栈
      };
    });
  }, []);

  /**
   * 设置节点并记录历史（支持函数式更新）
   */
  const setNodesWithHistory = useCallback((updater: Node[] | ((prev: Node[]) => Node[])) => {
    setHistory(prev => {
      const currentNodes = typeof updater === 'function' 
        ? updater(prev.present.nodes) 
        : updater;
      
      return {
        ...prev,
        present: {
          ...prev.present,
          nodes: currentNodes,
          timestamp: Date.now(),
        },
      };
    });
    
    // 防抖推入历史（避免拖动时每帧都记录）
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }
    debounceTimer.current = setTimeout(() => {
      pushToHistory();
    }, 150);
  }, [pushToHistory]);

  /**
   * 设置连线并记录历?   */
  const setEdgesWithHistory = useCallback((updater: any) => {
    setHistory((prev) => {
      const currentEdges =
        typeof updater === "function" ? updater(prev.present.edges) : updater;
      return {
        ...prev,
        present: {
          ...prev.present,
          edges: currentEdges,
          timestamp: Date.now(),
        },
      };
    });
    pushToHistory();
  }, [pushToHistory]);

  /**
   * 执行撤销
   */
  const undo = useCallback(() => {
    setHistory(prev => {
      if (prev.past.length === 0) return prev;
      
      const previous = prev.past[prev.past.length - 1];
      const newPast = prev.past.slice(0, -1);
      
      return {
        past: newPast,
        present: previous,
        future: [prev.present, ...prev.future],
      };
    });
  }, []);

  /**
   * 执行重做
   */
  const redo = useCallback(() => {
    setHistory(prev => {
      if (prev.future.length === 0) return prev;
      
      const next = prev.future[0];
      const newFuture = prev.future.slice(1);
      
      return {
        past: [...prev.past, prev.present],
        present: next,
        future: newFuture,
      };
    });
  }, []);

  /**
   * 清空历史
   */
  const clearHistory = useCallback(() => {
    setHistory({
      past: [],
      present: { nodes: [], edges: [], timestamp: Date.now() },
      future: [],
    });
  }, []);

  // 组件卸载时清理防抖定时器
  useEffect(() => {
    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, []);

  return {
    nodes: history.present.nodes,
    setNodesWithHistory,
    edges: history.present.edges,
    setEdgesWithHistory,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo,
    redo,
    clearHistory,
    historyLength: history.past.length + history.future.length,
  };
}
