import React, { useState } from 'react';
import { THEME } from '../theme/index.ts';
import type { Node, Edge } from 'reactflow';

export interface WorkflowVersion {
  id: string;
  name: string;
  timestamp: number;
  nodeCount: number;
  edgeCount: number;
  note?: string;
  nodes: Node[];
  edges: Edge[];
}

interface Props {
  versions: WorkflowVersion[];
  currentVersionId?: string;
  onRestore: (version: WorkflowVersion) => void;
  onDelete: (versionId: string) => void;
  onClose: () => void;
}

export function VersionHistoryPanel({ versions, currentVersionId, onRestore, onDelete, onClose }: Props) {
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [showNoteInput, setShowNoteInput] = useState(false);

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
    return date.toLocaleDateString('zh-CN');
  };

  const handleSaveNote = () => {
    if (!selectedVersion || !noteInput.trim()) return;
    // Note saving would be implemented with backend
    console.log('Save note:', selectedVersion, noteInput);
    setShowNoteInput(false);
    setNoteInput('');
  };

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <span style={styles.title}>📦 版本历史</span>
          <span style={styles.badge}>{versions.length} 个版本</span>
        </div>
        <button style={styles.closeBtn} onClick={onClose}>×</button>
      </div>

      {/* Action Buttons */}
      <div style={styles.actionBar}>
        <button 
          style={styles.saveBtn}
          onClick={() => setShowNoteInput(!showNoteInput)}
        >
          💾 保存当前版本
        </button>
        {versions.length > 0 && (
          <button 
            style={styles.clearBtn}
            onClick={() => {
              if (confirm('确定要清空所有历史版本吗？')) {
                versions.forEach(v => onDelete(v.id));
              }
            }}
          >
            🗑 清空历史
          </button>
        )}
      </div>

      {/* Note Input */}
      {showNoteInput && (
        <div style={styles.noteInput}>
          <textarea
            placeholder="添加版本备注..."
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            style={styles.textarea as React.CSSProperties}
            rows={2}
          />
          <div style={styles.noteActions}>
            <button style={styles.confirmBtn} onClick={handleSaveNote}>保存</button>
            <button style={styles.cancelBtn} onClick={() => setShowNoteInput(false)}>取消</button>
          </div>
        </div>
      )}

      {/* Version List */}
      <div style={styles.list}>
        {versions.length === 0 ? (
          <div style={styles.empty}>
            <div style={styles.emptyIcon}>📭</div>
            <div style={styles.emptyText}>暂无版本历史</div>
            <div style={styles.emptyHint}>保存当前工作流作为第一个版本</div>
          </div>
        ) : (
          versions.map((version) => (
            <div
              key={version.id}
              style={{
                ...styles.versionItem,
                ...(version.id === currentVersionId ? styles.versionItemActive : {}),
                ...(selectedVersion === version.id ? styles.versionItemSelected : {}),
              }}
              onClick={() => setSelectedVersion(selectedVersion === version.id ? null : version.id)}
            >
              <div style={styles.versionHeader}>
                <div style={styles.versionInfo}>
                  <span style={styles.versionName}>
                    {version.name || `版本 ${formatTime(version.timestamp)}`}
                  </span>
                  <span style={styles.versionMeta}>
                    {version.nodeCount} 节点 · {version.edgeCount} 连线
                  </span>
                </div>
                <span style={styles.versionTime}>{formatTime(version.timestamp)}</span>
              </div>
              
              {version.note && (
                <div style={styles.versionNote}>{version.note}</div>
              )}

              {/* Version Actions */}
              <div style={styles.versionActions}>
                <button
                  style={styles.restoreBtn}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRestore(version);
                  }}
                >
                  ↩ 恢复
                </button>
                <button
                  style={styles.deleteBtn}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(version.id);
                  }}
                >
                  🗑
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      <div style={styles.footer}>
        <span style={styles.footerText}>点击版本查看详情，恢复将覆盖当前工作流</span>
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
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '12px 16px',
    borderBottom: '1px solid #333',
    background: '#252525',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 14,
    fontWeight: 600,
    color: '#DDD',
  },
  badge: {
    fontSize: 11,
    padding: '2px 8px',
    borderRadius: 10,
    background: THEME.color.accent + '22',
    color: THEME.color.accent,
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#888',
    fontSize: 20,
    cursor: 'pointer',
    padding: '0 4px',
  },
  actionBar: {
    display: 'flex',
    gap: 8,
    padding: '10px 16px',
    borderBottom: '1px solid #333',
  },
  saveBtn: {
    flex: 1,
    fontSize: 12,
    padding: '6px 12px',
    border: '1px solid ' + THEME.color.accent,
    borderRadius: 6,
    background: THEME.color.accent + '15',
    color: THEME.color.accent,
    cursor: 'pointer',
    transition: 'all 0.15s',
  },
  clearBtn: {
    fontSize: 12,
    padding: '6px 12px',
    border: '1px solid #f44336',
    borderRadius: 6,
    background: 'transparent',
    color: '#f44336',
    cursor: 'pointer',
  },
  noteInput: {
    padding: '10px 16px',
    borderBottom: '1px solid #333',
    background: '#252525',
  },
  textarea: {
    width: '100%',
    background: '#1a1a1a',
    border: '1px solid #444',
    borderRadius: 4,
    padding: '6px 8px',
    color: '#DDD',
    fontSize: 12,
    resize: 'none',
    outline: 'none',
    boxSizing: 'border-box' as const,
  },
  noteActions: {
    display: 'flex',
    gap: 8,
    marginTop: 8,
  },
  confirmBtn: {
    fontSize: 11,
    padding: '4px 12px',
    border: 'none',
    borderRadius: 4,
    background: THEME.color.success,
    color: '#fff',
    cursor: 'pointer',
  },
  cancelBtn: {
    fontSize: 11,
    padding: '4px 12px',
    border: '1px solid #444',
    borderRadius: 4,
    background: 'transparent',
    color: '#888',
    cursor: 'pointer',
  },
  list: {
    flex: 1,
    overflow: 'auto',
    padding: '8px 0',
  },
  empty: {
    padding: 40,
    textAlign: 'center' as const,
  },
  emptyIcon: {
    fontSize: 36,
    opacity: 0.5,
    marginBottom: 12,
  },
  emptyText: {
    fontSize: 14,
    color: '#888',
    marginBottom: 4,
  },
  emptyHint: {
    fontSize: 12,
    color: '#666',
  },
  versionItem: {
    padding: '10px 16px',
    borderBottom: '1px solid #2a2a2a',
    cursor: 'pointer',
    transition: 'background 0.15s',
  },
  versionItemActive: {
    background: THEME.color.accent + '10',
    borderLeft: '3px solid ' + THEME.color.accent,
  },
  versionItemSelected: {
    background: '#2a2a2a',
  },
  versionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  versionInfo: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 2,
  },
  versionName: {
    fontSize: 13,
    fontWeight: 500,
    color: '#DDD',
  },
  versionMeta: {
    fontSize: 11,
    color: '#666',
  },
  versionTime: {
    fontSize: 11,
    color: '#888',
  },
  versionNote: {
    fontSize: 11,
    color: '#999',
    marginTop: 4,
    fontStyle: 'italic',
  },
  versionActions: {
    display: 'flex',
    gap: 8,
    marginTop: 8,
  },
  restoreBtn: {
    fontSize: 11,
    padding: '3px 10px',
    border: '1px solid ' + THEME.color.success,
    borderRadius: 4,
    background: 'transparent',
    color: THEME.color.success,
    cursor: 'pointer',
  },
  deleteBtn: {
    fontSize: 11,
    padding: '3px 8px',
    border: '1px solid #f44336',
    borderRadius: 4,
    background: 'transparent',
    color: '#f44336',
    cursor: 'pointer',
  },
  footer: {
    padding: '8px 16px',
    borderTop: '1px solid #333',
    background: '#252525',
  },
  footerText: {
    fontSize: 10,
    color: '#666',
    textAlign: 'center' as const,
  },
};

// 协作成员（App / CollaborationPanel 都会用到，统一在这里定义并导出）
export type Collaborator = {
  id: string;
  name: string;
  color?: string;
  online?: boolean;
  lastSeen?: number;
  [key: string]: any;
};
