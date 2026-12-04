/**
 * 注意：这个工具栏组件当前【没有被界面渲染】（历史遗留）。
 * 界面上真正的顶栏在 app/AppView.tsx 里。改文案请去那边，别改这个文件里白忙。
 */
import { memo, useState } from 'react';
import { useTheme } from '../hooks/useTheme';
import styles from './WorkflowToolbar.module.css';

interface WorkflowToolbarProps {
  onQueue?: () => void;
  onRun?: () => void;
  onStop?: () => void;
  onSave?: () => void;
  onLoad?: () => void;
  onExport?: () => void;
  onTheme?: () => void;
  onShortcuts?: () => void;
  /** 从分享链接/token 运行工作流：传入 payload，画布侧触发 /run 带 overrides */
  onRunFromShare?: (payload: { workflowId: string; overrides: Record<string, Record<string, unknown>>; summary?: Record<string, unknown> }) => void;
  isRunning?: boolean;
  workflowName?: string;
  onWorkflowNameChange?: (name: string) => void;
}

const WorkflowToolbar = memo(({
  onQueue,
  onRun,
  onStop,
  onSave,
  onLoad,
  onExport,
  onTheme,
  onShortcuts,
  onRunFromShare,
  isRunning = false,
  workflowName = '未命名工作流',
  onWorkflowNameChange
}: WorkflowToolbarProps) => {
  const { theme, toggleTheme, isDark } = useTheme();
  const [shareInput, setShareInput] = useState('');
  const [shareMsg, setShareMsg] = useState('');
  const [cacheMsg, setCacheMsg] = useState('');

  const handleShareRun = async () => {
    if (!shareInput.trim() || !onRunFromShare) return;
    setShareMsg('正在取分享数据…');
    try {
      const raw = shareInput.trim();
      // 兼容：粘完整链接 http://127.0.0.1:4000/share/xxxx 或裸 token xxxx
      const apiBase = location.port === '5173' ? 'http://127.0.0.1:4000' : location.origin;
      const tokenPart = raw.includes('/share/') ? raw.split('/share/').pop()! : raw;
      const resp = await fetch(`${apiBase}/api/share/${encodeURIComponent(tokenPart)}`);
      if (!resp.ok) {
        const j = await resp.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${resp.status}`);
      }
      const payload = await resp.json();
      setShareMsg('');
      setShareInput('');
      onRunFromShare({ workflowId: payload.workflowId, overrides: payload.overrides, summary: payload.summary });
    } catch (e: any) {
      setShareMsg(`❌ ${e.message}`);
    }
  };

  // 8-3：清卖点缓存（5173 顶栏「🗑 清缓存」按钮）
  // 调 4000 的 DELETE /api/sellpoint-cache，清完 8b 模式开启（不写新缓存）
  const handleClearCache = async () => {
    if (!confirm('确定清空全部卖点识别缓存？清完后下次喂料每次全重新 VLM 识别（8b 模式，不写新缓存）。')) return;
    setCacheMsg('清缓存中…');
    try {
      const apiBase = location.port === '5173' ? 'http://127.0.0.1:4000' : location.origin;
      const resp = await fetch(`${apiBase}/api/sellpoint-cache`, { method: 'DELETE' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const j = await resp.json();
      setCacheMsg(`✅ 已清 ${j.cleared} 条，8b 模式开启`);
      setTimeout(() => setCacheMsg(''), 4000);
    } catch (e: any) {
      setCacheMsg(`❌ ${e.message}`);
      setTimeout(() => setCacheMsg(''), 4000);
    }
  };

  return (
    <div className={styles.toolbar}>
      {/* Logo */}
      <div className={styles.brand}>
        <span className={styles.logo}>🛍️</span>
        <span className={styles.title}>品相</span>
      </div>

      <div className={styles.separator} />

      {/* 工作流名称 */}
      <input
        type="text"
        className={styles.workflowName}
        value={workflowName}
        onChange={(e) => onWorkflowNameChange?.(e.target.value)}
        placeholder="工作流名称"
      />

      {/* 工作流操作 */}
      <div className={styles.group}>
        <button 
          className={styles.btn} 
          onClick={onSave}
          title="保存 (Ctrl+S)"
        >
          💾 保存
        </button>
        <button 
          className={styles.btn} 
          onClick={onExport}
          title="导出工作流"
        >
          📤 导出
        </button>
        <button 
          className={styles.btn} 
          onClick={onLoad}
          title="导入工作流"
        >
          📥 导入
        </button>
      </div>

      {/* 居中运行控制区 */}
      <div className={styles.runControls}>
        <button 
          className={`${styles.btn} ${styles.queueBtn}`}
          onClick={onQueue}
          title="把这次生成加入队列，不占用当前操作"
        >
          📋 队列
        </button>
        
        <button 
          className={`${styles.btn} ${styles.runBtn} ${isRunning ? styles.running : ''}`}
          onClick={isRunning ? onStop : onRun}
          title={isRunning ? '停止 (Esc)' : '运行 (Ctrl+Enter)'}
        >
          {isRunning ? '■ 停止' : '▶ 运行'}
        </button>
      </div>

      {/* 从分享链接运行（方案 C：卖家喂料入口） */}
      {onRunFromShare && (
        <div className={styles.group}>
          <input
            type="text"
            className={styles.workflowName}
            style={{ width: 220, fontSize: 12 }}
            placeholder="🔗 粘贴商品链接或分享码，回车开跑…"
            value={shareInput}
            onChange={(e) => { setShareInput(e.target.value); if (shareMsg) setShareMsg(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') handleShareRun(); }}
          />
          <button className={styles.btn} onClick={handleShareRun} title="粘贴商品链接或分享码，自动取图并开始生成">
            🚀 粘链接运行
          </button>
          <button className={styles.btn} onClick={handleClearCache} title="清空买点识别的缓存（下次会重新识别，会慢一点）">
            🗑 清缓存
          </button>
          {shareMsg && <span style={{ fontSize: 12, color: shareMsg.startsWith('❌') ? '#ef4444' : '#94a3b8', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shareMsg}</span>}
          {cacheMsg && <span style={{ fontSize: 12, color: cacheMsg.startsWith('❌') ? '#ef4444' : '#4ade80', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cacheMsg}</span>}
        </div>
      )}

      {/* 辅助功能 */}
      <div className={styles.group}>
        <button className={styles.btn} onClick={onTheme} title="主题商店 (Ctrl+M)">
          🎨 主题
        </button>
        <button 
          className={styles.btn} 
          onClick={toggleTheme}
          title={isDark ? '切换为浅色模式' : '切换为深色模式'}
        >
          {isDark ? '☀️' : '🌙'}
        </button>
        <button className={styles.btn} onClick={onShortcuts} title="快捷键 (输入 /)">
          ⌨️
        </button>
      </div>
    </div>
  );
});

WorkflowToolbar.displayName = 'WorkflowToolbar';

export default WorkflowToolbar;
