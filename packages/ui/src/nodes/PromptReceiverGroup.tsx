import React, { memo, useState } from 'react';
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';
import ModelNodeResult from './ModelNodeResult';
import { useNodeUpdate } from '../context/NodeUpdateContext';

const inputStyle = {
  flex: 1, minWidth: 0, border: '1px solid #30363d', borderRadius: 3,
  padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
} as React.CSSProperties;
const labelStyle = {
  width: 64, flexShrink: 0, color: '#8b949e', fontSize: 9,
  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
} as React.CSSProperties;

/** 解析 params.edits（JSON map { "0": "改后的提示词" }） */
const parseEdits = (raw: string): Record<string, string> => {
  if (!raw) return {};
  try {
    const o = JSON.parse(raw);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
};

/**
 * 提示词承接·多槽位 UI（方案 B：1 节点 = N 槽位，替代 N 个承接节点）
 *
 * 交互：
 *   - 顶部统计：槽位 N · 已改 M · 透传 N-M
 *   - 槽位列表（滚动）：#i + 预览 + 点行展开编辑 textarea（就地改哪条哪条）
 *   - 编辑存 params.edits（JSON），恢复透传=删该槽位 key
 *   - 平台前缀可选（同单槽位承接节点）
 *   - 底部 ModelNodeResult 显示执行后 N 条最终提示词
 *   - 傻瓜化：槽位数不填=自动跟上游平台 N（sellpoint_tier 选 Ozon=15 / 亚马逊=9 …），
 *     填了才用手填值；不再让卖家自己数字
 */
const PromptReceiverGroup: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const { updateNodeParams } = useNodeUpdate();

  // 上游平台（App.tsx 注入 upPlatform，同 batch_image 机制）：从上游 sellpoint_tier/prompt_alloc 结果取 N
  const upPlatform: string = String(node?.upPlatform ?? '');
  const upTieredN: number = Number(node?.upTieredN ?? 0); // App 注入：上游 tiered.N（= 平台 nMax）
  const rawSlotCount = String(params.slot_count ?? '').trim();
  // 手填优先；不填=跟上游平台 N；再没有=执行后 selfResult 条数；兜底 15
  const executedCount: number = (() => {
    const v = node?.selfResult?.value;
    return Number(v?.count ?? (Array.isArray(v?.slots) ? v.slots.length : 0)) || 0;
  })();
  const slotCount: number =
    (rawSlotCount !== '' && Number.isFinite(Number(rawSlotCount))) ? Math.max(1, Number(rawSlotCount))
    : upTieredN > 0 ? upTieredN
    : executedCount > 0 ? executedCount
    : 15;
  const edits = parseEdits(String(params.edits ?? ''));
  const editedCount = Object.keys(edits).filter((k) => edits[k] !== '').length;
  const prependPlatform = Boolean(params.prepend_platform);
  const platformPrefix = String(params.platform_prefix ?? '');

  const [openSlot, setOpenSlot] = useState<number | null>(null);

  /** 设某槽位编辑（空串=恢复透传） */
  const setEdit = (i: number, text: string) => {
    const o = { ...edits };
    if (text === '') delete o[i];
    else o[String(i)] = text;
    updateNodeParams(props.id, { edits: JSON.stringify(o) });
  };

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node}
        isSelect={props.selected}
        className={nodeStyles.imageModelNode}
        excludeParams={['slot_count', 'edits', 'prepend_platform', 'platform_prefix']}
      >
        {/* 统计 + 槽位数 + 重置 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4, fontSize: 9, color: '#8b949e' }}>
          <span>
            槽位 <span style={{ color: '#e6edf3' }}>{slotCount}</span> · 已改{' '}
            <span style={{ color: editedCount > 0 ? '#58a6ff' : '#484f58' }}>{editedCount}</span> · 透传 {slotCount - editedCount}
          </span>
          {editedCount > 0 && (
            <button
              onClick={(e) => { e.stopPropagation(); updateNodeParams(props.id, { edits: '' }); }}
              style={{ border: '1px solid #30363d', background: '#21262d', color: '#8b949e', borderRadius: 3, padding: '0 6px', fontSize: 9, cursor: 'pointer' }}
            >
              重置全部
            </button>
          )}
        </div>

        {/* 槽位列表（滚动，每行 = 1 条提示词） */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 200, overflowY: 'auto' }}>
          {Array.from({ length: slotCount }, (_, i) => i).map((i) => {
            const editedText = edits[String(i)];
            const isEdited = editedText !== undefined && editedText !== '';
            const isOpen = openSlot === i;
            // 预览：已改=改后文本；未改=上游占位
            const preview = isEdited ? editedText! : `透传 · 上游第 ${i + 1} 条（执行后可见）`;
            return (
              <React.Fragment key={i}>
                <div
                  onClick={(e) => { e.stopPropagation(); setOpenSlot(isOpen ? null : i); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, padding: '2px 6px',
                    background: isEdited ? 'rgba(56,139,253,0.10)' : '#161b22',
                    border: `1px solid ${isEdited ? '#58a6ff' : '#30363d'}`,
                    borderRadius: 4, cursor: 'pointer', fontSize: 10,
                  }}
                >
                  <span style={{ color: '#8b949e', width: 22, flexShrink: 0 }}>{String(i + 1).padStart(2, '0')}</span>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: isEdited ? '#e6edf3' : '#6e7681' }}>
                    {preview}
                  </span>
                  {isEdited && <span style={{ fontSize: 8, color: '#58a6ff', flexShrink: 0 }}>✎已改</span>}
                  <span style={{ color: '#484f58', fontSize: 9, flexShrink: 0 }}>{isOpen ? '▲' : '▼'}</span>
                </div>
                {isOpen && (
                  <div style={{ padding: '2px 4px' }}>
                    <textarea
                      value={isEdited ? editedText! : ''}
                      onChange={(e) => setEdit(i, e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      rows={3}
                      placeholder={`槽位 ${i + 1}：留空=透传上游第 ${i + 1} 条；填字=覆盖这条`}
                      style={{ width: '100%', border: '1px solid #30363d', background: '#0d1117', color: '#e6edf3', borderRadius: 4, padding: 4, fontSize: 10, outline: 'none', resize: 'vertical', fontFamily: 'inherit', lineHeight: '14px' }}
                    />
                    {isEdited && (
                      <button
                        onClick={(e) => { e.stopPropagation(); setEdit(i, ''); }}
                        style={{ marginTop: 2, border: '1px solid #30363d', background: '#21262d', color: '#8b949e', borderRadius: 3, padding: '1px 6px', fontSize: 9, cursor: 'pointer' }}
                      >
                        恢复透传
                      </button>
                    )}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* 槽位数（手填优先；不填=自动跟上游平台 N，App.tsx 注入 upTieredN） */}
        <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={labelStyle}>槽位数</span>
          <input
            type="number" min={1} max={50}
            value={rawSlotCount !== '' ? rawSlotCount : ''}
            placeholder={upTieredN > 0 ? `自动 ${upTieredN}` : (executedCount > 0 ? `自动 ${executedCount}` : '自动 15')}
            title="不填=自动跟上游平台 N（sellpoint_tier 选 Ozon=15/亚马逊=9…）；填了以填的为准"
            onChange={(e) => updateNodeParams(props.id, { slot_count: e.target.value })}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{ ...inputStyle, width: 56 }}
          />
          {rawSlotCount === '' && upPlatform && (
            <span style={{ fontSize: 9, color: '#58a6ff', whiteSpace: 'nowrap' }}>
              自动跟{upPlatform ? ` ${upPlatform}` : '上游平台'}{upTieredN > 0 ? `（${upTieredN}）` : ''}
            </span>
          )}
        </div>

        {/* 平台前缀（可选，同单槽位承接） */}
        <div style={{ marginTop: 4, display: 'flex', gap: 4, alignItems: 'center' }}>
          <label style={{ ...labelStyle, width: 74, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              type="checkbox"
              checked={prependPlatform}
              onChange={(e) => updateNodeParams(props.id, { prepend_platform: String(e.target.checked) })}
              onClick={(e) => e.stopPropagation()}
              style={{ width: 11, height: 11 }}
            />
            加平台前缀
          </label>
          {prependPlatform && (
            <input
              style={{ ...inputStyle, flex: 0.6 }}
              value={platformPrefix}
              placeholder="如：京东"
              onChange={(e) => updateNodeParams(props.id, { platform_prefix: e.target.value })}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            />
          )}
        </div>

        {/* 执行后 N 条最终提示词预览 */}
        <ModelNodeResult selfResult={node?.selfResult ?? null} execution={node?.execution ?? null} />
      </NodeBase>
    </div>
  );
});

PromptReceiverGroup.displayName = 'PromptReceiverGroup';

export default PromptReceiverGroup;
