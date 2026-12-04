import React, { useState, useRef, useEffect } from 'react';
import { THEME } from '../theme/index.ts';

interface Shortcut {
  key: string;
  label: string;
  description: string;
  category?: string;
}

export interface ShortcutsPanelProps {
  onClose: () => void;
}

const SHORTCUTS: Shortcut[] = [
  // 工作流操作
  { key: 'Ctrl+N', label: '新建', description: '新建工作流', category: '工作流' },
  { key: 'Ctrl+S', label: '保存', description: '保存当前工作流', category: '工作流' },
  { key: 'Ctrl+O', label: '打开', description: '打开工作流文件', category: '工作流' },
  { key: 'Ctrl+Shift+S', label: '导出', description: '导出为 JSON/PNG', category: '工作流' },
  
  // 编辑操作
  { key: 'Ctrl+Z', label: '撤销', description: '撤销上一步操作', category: '编辑' },
  { key: 'Ctrl+Y', label: '重做', description: '重做被撤销的操作', category: '编辑' },
  { key: 'Ctrl+C', label: '复制', description: '复制选中的节点', category: '编辑' },
  { key: 'Ctrl+V', label: '粘贴', description: '粘贴剪贴板内容', category: '编辑' },
  { key: 'Delete', label: '删除', description: '删除选中的节点/连线', category: '编辑' },
  { key: 'Ctrl+A', label: '全选', description: '全选画布上的节点', category: '编辑' },
  
  // 画布操作
  { key: 'F', label: '适应', description: '适应视图到内容', category: '画布' },
  { key: '+', label: '放大', description: '放大画布', category: '画布' },
  { key: '-', label: '缩小', description: '缩小画布', category: '画布' },
  { key: '0', label: '重置', description: '重置缩放到 100%', category: '画布' },
  { key: 'G', label: '网格', description: '切换网格显示', category: '画布' },
  { key: 'Space', label: '暂停', description: '暂停/继续执行', category: '画布' },
  
  // 选择操作
  { key: 'Click', label: '选择', description: '选择单个节点', category: '选择' },
  { key: 'Shift+Click', label: '多选', description: '添加到选中', category: '选择' },
  { key: 'Box Select', label: '框选', description: '拖拽框选多个节点', category: '选择' },
  { key: 'Esc', label: '取消', description: '取消选中', category: '选择' },
];

export function ShortcutsPanel({ onClose }: ShortcutsPanelProps) {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const categories = [...new Set(SHORTCUTS.map(s => s.category))];
  
  const filteredShortcuts = SHORTCUTS.filter(s => {
    const matchSearch = !search || 
      s.label.toLowerCase().includes(search.toLowerCase()) ||
      s.description.toLowerCase().includes(search.toLowerCase()) ||
      s.key.toLowerCase().includes(search.toLowerCase());
    const matchCategory = !activeCategory || s.category === activeCategory;
    return matchSearch && matchCategory;
  });

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === overlayRef.current) {
      onClose();
    }
  };

  return (
    <div style={styles.overlay} ref={overlayRef} onClick={handleOverlayClick}>
      <div style={styles.container}>
        <div style={styles.header}>
          <div style={styles.headerLeft}>
            <span style={styles.title}>⌨️ 快捷键</span>
            <span style={styles.count}>{SHORTCUTS.length} 个快捷键</span>
          </div>
          <button style={styles.closeBtn} onClick={onClose}>×</button>
        </div>

        {/* Search */}
        <div style={styles.searchBox}>
          <input
            type="text"
            placeholder="搜索快捷键..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={styles.searchInput}
          />
        </div>

        {/* Category Filter */}
        <div style={styles.categoryBar}>
          <button
            style={{ ...styles.categoryBtn, ...(activeCategory === null ? styles.categoryBtnActive : {}) }}
            onClick={() => setActiveCategory(null)}
          >
            全部
          </button>
          {categories.map(cat => (
            <button
              key={cat}
              style={{ ...styles.categoryBtn, ...(activeCategory === cat ? styles.categoryBtnActive : {}) }}
              onClick={() => setActiveCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Shortcuts List */}
        <div style={styles.list}>
          {filteredShortcuts.length === 0 ? (
            <div style={styles.empty}>未找到匹配的快捷键</div>
          ) : (
            filteredShortcuts.map((shortcut, index) => (
              <div key={index} style={styles.item}>
                <div style={styles.itemLeft}>
                  <span style={styles.itemKey}>{shortcut.key}</span>
                  <span style={styles.itemLabel}>{shortcut.label}</span>
                </div>
                <span style={styles.itemDesc}>{shortcut.description}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: 'fixed' as const,
    inset: 0,
    background: 'rgba(0,0,0,0.7)',
    backdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  container: {
    background: '#1e1e1e',
    border: '1px solid #444',
    borderRadius: 12,
    width: '90%',
    maxWidth: 600,
    maxHeight: '80vh',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column' as const,
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 20px',
    borderBottom: '1px solid #333',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: 600,
    color: '#DDD',
  },
  count: {
    fontSize: 12,
    color: '#666',
    background: '#2a2a2a',
    padding: '2px 8px',
    borderRadius: 10,
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#888',
    fontSize: 24,
    cursor: 'pointer',
    padding: '0 4px',
  },
  searchBox: {
    padding: '12px 20px',
    borderBottom: '1px solid #333',
  },
  searchInput: {
    width: '100%',
    background: '#2a2a2a',
    border: '1px solid #444',
    borderRadius: 8,
    padding: '8px 12px',
    color: '#DDD',
    fontSize: 14,
    outline: 'none',
  },
  categoryBar: {
    display: 'flex',
    gap: 8,
    padding: '12px 20px',
    borderBottom: '1px solid #333',
    flexWrap: 'wrap' as const,
  },
  categoryBtn: {
    fontSize: 12,
    padding: '4px 12px',
    borderRadius: 16,
    border: '1px solid #444',
    background: 'transparent',
    color: '#888',
    cursor: 'pointer',
    transition: 'all 0.15s',
  },
  categoryBtnActive: {
    background: THEME.color.accent + '22',
    borderColor: THEME.color.accent,
    color: THEME.color.accent,
  },
  list: {
    flex: 1,
    overflow: 'auto',
    padding: '8px 0',
  },
  empty: {
    padding: 40,
    textAlign: 'center' as const,
    color: '#666',
    fontSize: 14,
  },
  item: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 20px',
    borderBottom: '1px solid #2a2a2a',
    transition: 'background 0.15s',
  },
  itemLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
  },
  itemKey: {
    fontFamily: 'monospace',
    fontSize: 12,
    background: '#2a2a2a',
    border: '1px solid #444',
    borderRadius: 4,
    padding: '2px 8px',
    color: THEME.color.accent,
    minWidth: 60,
    textAlign: 'center' as const,
  },
  itemLabel: {
    fontSize: 14,
    fontWeight: 500,
    color: '#DDD',
    minWidth: 80,
  },
  itemDesc: {
    fontSize: 12,
    color: '#888',
  },
};
