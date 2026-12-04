import React, { useState, useRef, useCallback } from 'react';
import { THEME } from '../theme/index.ts';
import type { ExecutionResult } from '../types.ts';

export interface QueueTask {
  id: string;
  workflowId: string;
  workflowName: string;
  status: 'pending' | 'queued' | 'running' | 'completed' | 'failed';
  priority: number;
  createdAt: number;
  updatedAt: number;
  progress?: number;
  estimatedTime?: number;
}

interface Props {
  tasks: QueueTask[];
  onCancel?: (taskId: string) => void;
  onPause?: (taskId: string) => void;
  onResume?: (taskId: string) => void;
  onPriorityChange?: (taskId: string, priority: number) => void;
}

export function QueuePanel({ tasks, onCancel, onPause, onResume, onPriorityChange }: Props) {
  const [filter, setFilter] = useState<'all' | 'active' | 'pending' | 'running'>('all');
  const dragItem = useRef<number | null>(null);
  const dragOverItem = useRef<number | null>(null);

  const filteredTasks = tasks.filter(task => {
    if (filter === 'all') return true;
    if (filter === 'active') return task.status === 'running' || task.status === 'queued';
    if (filter === 'pending') return task.status === 'pending' || task.status === 'queued';
    if (filter === 'running') return task.status === 'running';
    return true;
  });

  const handleDragStart = (index: number) => {
    dragItem.current = index;
  };

  const handleDragOver = (index: number) => {
    dragOverItem.current = index;
  };

  const handleDragEnd = () => {
    if (dragItem.current !== null && dragOverItem.current !== null && dragItem.current !== dragOverItem.current) {
      const newTasks = [...tasks];
      const [removed] = newTasks.splice(dragItem.current, 1);
      newTasks.splice(dragOverItem.current, 0, removed);
      // 更新优先级
      newTasks.forEach((task, idx) => {
        if (onPriorityChange && (task.status === 'pending' || task.status === 'queued')) {
          onPriorityChange(task.id, idx);
        }
      });
    }
    dragItem.current = null;
    dragOverItem.current = null;
  };

  const formatTime = (ts: number) => {
    const diff = Date.now() - ts;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
    return `${Math.floor(diff / 3600000)}小时前`;
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'running': return THEME.color.primary;
      case 'pending': case 'queued': return THEME.color.warning;
      case 'completed': return THEME.color.success;
      case 'failed': return THEME.color.error;
      default: return THEME.color.textSecondary;
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'running': return '执行中';
      case 'pending': return '等待中';
      case 'queued': return '排队中';
      case 'completed': return '已完成';
      case 'failed': return '失败';
      default: return status;
    }
  };

  if (tasks.length === 0) {
    return (
      <div style={styles.container}>
        <div style={styles.empty}>
          <div style={styles.emptyIcon}>📭</div>
          <div style={styles.emptyText}>队列为空</div>
          <div style={styles.emptySubtext}>执行工作流后，任务将显示在这里</div>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Filter Tabs */}
      <div style={styles.filterBar}>
        {(['all', 'active', 'pending', 'running'] as const).map(f => (
          <button
            key={f}
            style={{
              ...styles.filterBtn,
              ...(filter === f ? styles.filterBtnActive : {}),
            }}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? '全部' : f === 'active' ? '活跃' : f === 'pending' ? '等待' : '执行中'}
            {f === 'all' && ` (${tasks.length})`}
            {f === 'active' && ` (${tasks.filter(t => t.status === 'running' || t.status === 'queued').length})`}
            {f === 'pending' && ` (${tasks.filter(t => t.status === 'pending' || t.status === 'queued').length})`}
            {f === 'running' && ` (${tasks.filter(t => t.status === 'running').length})`}
          </button>
        ))}
      </div>

      {/* Task List */}
      <div style={styles.taskList}>
        {filteredTasks.map((task, index) => (
          <div
            key={task.id}
            style={{
              ...styles.taskItem,
              borderLeft: `3px solid ${getStatusColor(task.status)}`,
              opacity: dragItem.current === index ? 0.5 : 1,
            }}
            draggable
            onDragStart={() => handleDragStart(index)}
            onDragOver={(e) => { e.preventDefault(); handleDragOver(index); }}
            onDragEnd={handleDragEnd}
          >
            <div style={styles.taskHeader}>
              <div style={styles.taskInfo}>
                <span style={styles.taskName}>{task.workflowName || '未命名工作流'}</span>
                <span style={styles.taskId}>{task.id.slice(0, 8)}</span>
              </div>
              <span style={{ ...styles.statusBadge, background: getStatusColor(task.status) + '20', color: getStatusColor(task.status) }}>
                {getStatusLabel(task.status)}
              </span>
            </div>

            {task.progress !== undefined && (
              <div style={styles.progressBar}>
                <div style={{ ...styles.progressFill, width: `${task.progress}%` }} />
                <span style={styles.progressText}>{task.progress}%</span>
              </div>
            )}

            <div style={styles.taskFooter}>
              <span style={styles.taskTime}>{formatTime(task.createdAt)}</span>
              {task.priority !== undefined && (
                <span style={styles.priorityBadge}>优先级 {task.priority}</span>
              )}
              {task.estimatedTime && (
                <span style={styles.estimatedTime}>预计 {task.estimatedTime}s</span>
              )}
              <div style={styles.actionButtons}>
                {task.status === 'running' && (
                  <button
                    style={styles.cancelBtn}
                    onClick={() => onCancel?.(task.id)}
                    title="取消任务"
                  >
                    ✕
                  </button>
                )}
                {(task.status === 'pending' || task.status === 'queued') && (
                  <>
                    <button
                      style={styles.pauseBtn}
                      onClick={() => onPause?.(task.id)}
                      title="暂停"
                    >
                      ⏸
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const styles = {
  container: {
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column' as const,
    background: '#1a1a1a',
  },
  empty: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyIcon: {
    fontSize: 48,
    opacity: 0.5,
  },
  emptyText: {
    fontSize: 14,
    color: '#888',
  },
  emptySubtext: {
    fontSize: 12,
    color: '#666',
  },
  filterBar: {
    display: 'flex',
    gap: 4,
    padding: '6px 8px',
    borderBottom: '1px solid #333',
  },
  filterBtn: {
    fontSize: 11,
    padding: '3px 8px',
    border: '1px solid #444',
    borderRadius: 10,
    background: 'transparent',
    color: '#888',
    cursor: 'pointer',
    whiteSpace: 'nowrap' as const,
  },
  filterBtnActive: {
    background: '#2a5a2a',
    borderColor: '#4CAF50',
    color: '#8FC78F',
  },
  taskList: {
    flex: 1,
    overflow: 'auto',
    padding: '4px 0',
  },
  taskItem: {
    padding: '8px 10px',
    borderBottom: '1px solid #2a2a2a',
    cursor: 'grab',
    transition: 'opacity 0.2s',
  },
  taskHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  taskInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  taskName: {
    fontSize: 12,
    fontWeight: 500,
    color: '#DDD',
    maxWidth: 150,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  taskId: {
    fontSize: 10,
    color: '#666',
    fontFamily: 'monospace',
  },
  statusBadge: {
    fontSize: 10,
    padding: '1px 6px',
    borderRadius: 8,
    fontWeight: 500,
  },
  progressBar: {
    height: 3,
    background: '#333',
    borderRadius: 2,
    marginBottom: 4,
    position: 'relative' as const,
  },
  progressFill: {
    height: '100%',
    background: 'linear-gradient(90deg, #4CAF50, #8BC34A)',
    borderRadius: 2,
    transition: 'width 0.3s ease',
  },
  progressText: {
    position: 'absolute' as const,
    right: 0,
    top: -14,
    fontSize: 9,
    color: '#8BC34A',
  },
  taskFooter: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  taskTime: {
    fontSize: 10,
    color: '#666',
  },
  priorityBadge: {
    fontSize: 10,
    padding: '1px 4px',
    background: '#333',
    borderRadius: 3,
    color: '#999',
  },
  estimatedTime: {
    fontSize: 10,
    color: '#666',
  },
  actionButtons: {
    display: 'flex',
    gap: 4,
  },
  cancelBtn: {
    fontSize: 10,
    padding: '2px 6px',
    border: '1px solid #ef4444',
    borderRadius: 3,
    background: 'transparent',
    color: '#ef4444',
    cursor: 'pointer',
  },
  pauseBtn: {
    fontSize: 10,
    padding: '2px 6px',
    border: '1px solid #f59e0b',
    borderRadius: 3,
    background: 'transparent',
    color: '#f59e0b',
    cursor: 'pointer',
  },
};
