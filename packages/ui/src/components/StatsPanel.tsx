import React, { useState } from 'react';
import { THEME } from '../theme/index.ts';
import type { ExecutionResult } from '../types.ts';

interface StatsPanelProps {
  executions: ExecutionResult[];
  totalExecutions?: number;
}

export function StatsPanel({ executions, totalExecutions = 0 }: StatsPanelProps) {
  const [timeRange, setTimeRange] = useState<'24h' | '7d' | '30d'>('24h');

  // 时间范围真的生效（原来这三个按钮只是摆设，点了不影响任何数字）
  const rangeHours = timeRange === '24h' ? 24 : timeRange === '7d' ? 24 * 7 : 24 * 30;
  const since = Date.now() - rangeHours * 3600 * 1000;
  const scoped = executions.filter((e) => Number((e as any).createdAt || (e as any).startedAt || 0) >= since);

  // 计算统计数据
  const successCount = scoped.filter(e => e.status === 'success').length;
  const errorCount = scoped.filter(e => e.status === 'error').length;
  const runningCount = scoped.filter(e => e.status === 'running').length;
  const successRate = scoped.length > 0 ? Math.round((successCount / scoped.length) * 100) : 0;

  // 计算平均耗时
  const totalDuration = scoped.reduce((sum, exec) => {
    if (exec.nodeIdStates) {
      const states = Object.values(exec.nodeIdStates);
      const completed = states.filter(s => s.completedAt && s.startTime);
      return sum + completed.reduce((s, stat) => s + (stat.completedAt! - stat.startTime!), 0);
    }
    return sum;
  }, 0);
  const avgDuration = scoped.length > 0 ? Math.round(totalDuration / scoped.length / 1000) : 0;

  // 最近执行记录
  const recentExecutions = scoped.slice(0, 5);

  // 错误类型分布
  const errorTypes = scoped
    .filter(e => e.status === 'error')
    .reduce((acc, exec) => {
      const error = exec.errorMessage || '未知错误';
      acc[error] = (acc[error] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

  return (
    <div style={styles.container}>
      {/* 时间范围选择 */}
      <div style={styles.timeRangeBar}>
        {(['24h', '7d', '30d'] as const).map(range => (
          <button
            key={range}
            style={{
              ...styles.timeRangeBtn,
              ...(timeRange === range ? styles.timeRangeBtnActive : {}),
            }}
            onClick={() => setTimeRange(range)}
          >
            {range === '24h' ? '24小时' : range === '7d' ? '7天' : '30天'}
          </button>
        ))}
      </div>

      {/* 统计卡片 */}
      <div style={styles.statsGrid}>
        <div style={{ ...styles.statCard, borderColor: THEME.color.success }}>
          <div style={styles.statValue}>{successCount}</div>
          <div style={styles.statLabel}>成功</div>
          <div style={{ ...styles.statChange, color: THEME.color.success }}>↑ {successRate}%</div>
        </div>
        <div style={{ ...styles.statCard, borderColor: THEME.color.error }}>
          <div style={styles.statValue}>{errorCount}</div>
          <div style={styles.statLabel}>失败</div>
          <div style={{ ...styles.statChange, color: THEME.color.error }}>↓ {(100 - successRate)}%</div>
        </div>
        <div style={{ ...styles.statCard, borderColor: THEME.color.primary }}>
          <div style={styles.statValue}>{runningCount}</div>
          <div style={styles.statLabel}>运行中</div>
          <div style={styles.statChange}>当前</div>
        </div>
        <div style={{ ...styles.statCard, borderColor: THEME.color.warning }}>
          <div style={styles.statValue}>{avgDuration}s</div>
          <div style={styles.statLabel}>平均耗时</div>
          <div style={styles.statChange}>每任务</div>
        </div>
      </div>

      {/* 最近执行记录 */}
      <div style={styles.section}>
        <div style={styles.sectionTitle}>最近执行</div>
        <div style={styles.executionList}>
          {recentExecutions.length === 0 ? (
            <div style={styles.empty}>暂无执行记录</div>
          ) : (
            recentExecutions.map((exec, idx) => (
              <div key={idx} style={styles.executionItem}>
                <span style={{
                  ...styles.statusDot,
                  background: exec.status === 'success' ? THEME.color.success :
                             exec.status === 'error' ? THEME.color.error :
                             THEME.color.warning,
                }} />
                <span style={styles.executionId}>{exec.id?.slice(0, 8) || 'N/A'}</span>
                <span style={styles.executionTime}>
                  {new Date(exec.createdAt || Date.now()).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                </span>
                <span style={{
                  ...styles.executionStatus,
                  color: exec.status === 'success' ? THEME.color.success :
                         exec.status === 'error' ? THEME.color.error :
                         THEME.color.warning,
                }}>
                  {exec.status === 'success' ? '成功' : exec.status === 'error' ? '失败' : '执行中'}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 错误分布 */}
      {Object.keys(errorTypes).length > 0 && (
        <div style={styles.section}>
          <div style={styles.sectionTitle}>错误分布</div>
          <div style={styles.errorList}>
            {Object.entries(errorTypes).map(([error, count]) => (
              <div key={error} style={styles.errorItem}>
                <span style={styles.errorText}>{error.slice(0, 40)}{error.length > 40 ? '...' : ''}</span>
                <span style={styles.errorCount}>{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    width: '100%',
    height: '100%',
    overflow: 'auto',
    background: '#1a1a1a',
    padding: '8px',
  },
  timeRangeBar: {
    display: 'flex',
    gap: 4,
    marginBottom: 12,
  },
  timeRangeBtn: {
    flex: 1,
    fontSize: 11,
    padding: '4px 8px',
    border: '1px solid #444',
    borderRadius: 4,
    background: 'transparent',
    color: '#888',
    cursor: 'pointer',
  },
  timeRangeBtnActive: {
    background: '#2a5a2a',
    borderColor: '#4CAF50',
    color: '#8FC78F',
  },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: 8,
    marginBottom: 16,
  },
  statCard: {
    background: '#252525',
    border: '1px solid',
    borderRadius: 6,
    padding: '8px',
    textAlign: 'center' as const,
  },
  statValue: {
    fontSize: 20,
    fontWeight: 600,
    color: '#DDD',
  },
  statLabel: {
    fontSize: 10,
    color: '#888',
    marginTop: 2,
  },
  statChange: {
    fontSize: 9,
    marginTop: 2,
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: 600,
    color: '#888',
    marginBottom: 8,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px',
  },
  executionList: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 4,
  },
  executionItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '6px 8px',
    background: '#252525',
    borderRadius: 4,
    fontSize: 11,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: '50%',
    flexShrink: 0,
  },
  executionId: {
    fontFamily: 'monospace',
    color: '#666',
    minWidth: 60,
  },
  executionTime: {
    color: '#888',
    flex: 1,
  },
  executionStatus: {
    fontWeight: 500,
  },
  empty: {
    padding: 16,
    textAlign: 'center' as const,
    color: '#666',
    fontSize: 12,
  },
  errorList: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 4,
  },
  errorItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '4px 8px',
    background: '#252525',
    borderRadius: 4,
    fontSize: 11,
  },
  errorText: {
    color: '#ef4444',
    flex: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  errorCount: {
    color: '#888',
    marginLeft: 8,
  },
};
