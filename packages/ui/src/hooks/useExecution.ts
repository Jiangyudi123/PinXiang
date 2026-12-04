/**
 * useExecution - 节点执行状态管理 Hook
 * 
 * 追踪每个节点的执行状态、进度、耗时
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import type { Node } from 'reactflow';

export type NodeStatus = 'idle' | 'running' | 'success' | 'error' | 'skipped';

export interface NodeExecution {
  nodeId: string;
  status: NodeStatus;
  progress: number;           // 0-100
  startTime?: number;
  endTime?: number;
  duration?: number;
  error?: string;
}

export interface UseExecutionReturn {
  /** 所有节点执行状态 */
  executions: Map<string, NodeExecution>;
  /** 获取节点执行状态 */
  getExecution: (nodeId: string) => NodeExecution | null;
  /** 开始执行节点 */
  startExecution: (nodeId: string) => void;
  /** 更新节点进度 */
  updateProgress: (nodeId: string, progress: number) => void;
  /** 完成节点执行 */
  completeExecution: (nodeId: string, success: boolean, duration?: number) => void;
  /** 重置所有状态 */
  resetAll: () => void;
  /** 重置单个节点 */
  resetNode: (nodeId: string) => void;
  /** 总执行时间 */
  totalDuration: number;
}

export function useExecution(): UseExecutionReturn {
  const [executions, setExecutions] = useState<Map<string, NodeExecution>>(new Map());
  const workflowStartTime = useRef<number | null>(null);

  /**
   * 开始执行节点
   */
  const startExecution = useCallback((nodeId: string) => {
    setExecutions(prev => {
      const next = new Map(prev);
      next.set(nodeId, {
        nodeId,
        status: 'running',
        progress: 0,
        startTime: Date.now(),
      });
      return next;
    });
    
    if (workflowStartTime.current === null) {
      workflowStartTime.current = Date.now();
    }
  }, []);

  /**
   * 更新节点进度
   */
  const updateProgress = useCallback((nodeId: string, progress: number) => {
    setExecutions(prev => {
      const next = new Map(prev);
      const execution = next.get(nodeId);
      if (execution && execution.status === 'running') {
        next.set(nodeId, {
          ...execution,
          progress: Math.min(100, Math.max(0, progress)),
        });
      }
      return next;
    });
  }, []);

  /**
   * 完成节点执行
   */
  const completeExecution = useCallback((nodeId: string, success: boolean, duration?: number) => {
    setExecutions(prev => {
      const next = new Map(prev);
      const execution = next.get(nodeId);
      const endTime = Date.now();
      
      next.set(nodeId, {
        nodeId,
        status: success ? 'success' : 'error',
        progress: success ? 100 : execution?.progress || 0,
        startTime: execution?.startTime,
        endTime,
        duration: duration ?? execution?.duration ?? (endTime - (execution?.startTime || endTime)),
        error: success ? undefined : execution?.error,
      });
      return next;
    });
  }, []);

  /**
   * 获取节点执行状态
   */
  const getExecution = useCallback((nodeId: string): NodeExecution | null => {
    return executions.get(nodeId) || null;
  }, [executions]);

  /**
   * 重置所有状态
   */
  const resetAll = useCallback(() => {
    setExecutions(new Map());
    workflowStartTime.current = null;
  }, []);

  /**
   * 重置单个节点
   */
  const resetNode = useCallback((nodeId: string) => {
    setExecutions(prev => {
      const next = new Map(prev);
      next.delete(nodeId);
      return next;
    });
  }, []);

  /**
   * 计算总执行时间
   */
  const totalDuration = useRef(0);
  useEffect(() => {
    const allEndTimes = Array.from(executions.values())
      .filter(e => e.endTime)
      .map(e => e.endTime!);
    
    if (allEndTimes.length > 0) {
      totalDuration.current = Math.max(...allEndTimes) - (workflowStartTime.current || allEndTimes[0]);
    }
  }, [executions]);

  return {
    executions,
    getExecution,
    startExecution,
    updateProgress,
    completeExecution,
    resetAll,
    resetNode,
    totalDuration: totalDuration.current,
  };
}
