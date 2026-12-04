import React, { memo, useMemo } from 'react';
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';
import ModelNodeResult from './ModelNodeResult';
import { useNodeUpdate } from '../context/NodeUpdateContext';

const inputStyle: React.CSSProperties = {
  flex: 1, minWidth: 0, border: '1px solid #30363d', borderRadius: 3,
  padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
};

const labelStyle: React.CSSProperties = {
  width: 64, flexShrink: 0, color: '#8b949e', fontSize: 9,
  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
};

/**
 * 提示词分配节点 UI（与 SellPointTierNode / BatchImageNode 同一套视觉风格）
 *
 * 展示 N 个槽位提示词（来自执行结果 selfResult），每个槽位一个可编辑输入框；
 * 用户不满意某张图的提示词时直接改对应槽位，改动存进 params.overrides
 * （JSON 数组，第 i 项覆盖第 i 槽位），重新执行时生效。
 */
const PromptAllocNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const { updateNodeParams } = useNodeUpdate();

  const overrides = String(params.overrides ?? '');

  /** 从 selfResult（执行后回填）解析槽位列表；未执行时为空 */
  const slots: Array<{ idx: number; default: string; final: string; overridden: boolean; kind?: string; whiteBg?: boolean }> = useMemo(() => {
    const selfResult = node?.selfResult;
    const v = selfResult?.value ?? (typeof selfResult === 'object' ? selfResult?.slots?.value : null);
    const arr = v?.slots;
    return Array.isArray(arr) ? arr : [];
  }, [node?.selfResult]);

  /** 当前每条槽位的显示值：已执行 = final（含覆盖），未执行 = 默认占位 */
  const displayValues: string[] = slots.map(s => s.final);

  /** 用户改某槽位 → 全量重写 overrides 数组（空白 = 用默认） */
  const handleSlotChange = (idx: number, value: string) => {
    const arr = displayValues.map(s => s);
    arr[idx] = value;
    updateNodeParams(props.id, { overrides: JSON.stringify(arr) });
  };

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node}
        isSelect={props.selected}
        className={nodeStyles.imageModelNode}
        excludeParams={Object.keys(params)}
      >
        {/* 槽位列表（有执行结果后逐条显示，可单条调整） */}
        {slots.length > 0 ? (
          <div style={{ fontSize: 10 }}>
            <div style={{ ...labelStyle, display: 'inline-block', marginBottom: 3 }}>
              槽位提示词（{slots.length} 条，⬜=白底图槽位，改单张只改对应条）
            </div>
            {slots.map(s => (
              <div key={s.idx} style={{ display: 'flex', gap: 4, alignItems: 'flex-start', marginBottom: 3 }}>
                <span style={{ ...labelStyle, width: 58 }}>
                  #{s.idx + 1}
                  {s.whiteBg ? ' ⬜白底' : ''}
                  {s.overridden ? ' ✎已改' : ''}
                </span>
                <textarea
                  style={{ ...inputStyle, resize: 'vertical', minHeight: 24, maxHeight: 72 }}
                  value={s.final}
                  placeholder={s.default}
                  onChange={(e) => handleSlotChange(s.idx, e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                />
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 9, color: '#8b949e', marginBottom: 3 }}>
            ℹ 先运行 卖点分层→提示词分配，这里会展开 N 条单条提示词（1卖点=1条=1张图）。
            白底图按平台规格表落槽位（平台不要求白底则无 ⬜ 槽位），可逐条调整
            {(() => {
              const upPlatform = String(node?.upPlatform ?? '');
              const upN = Number(node?.upTieredN ?? 0);
              if (!upPlatform) return '';
              return <span style={{ color: '#58a6ff' }}>（当前跟 {upPlatform}{upN > 0 ? ` 规格表 N=${upN}` : ''}）</span>;
            })()}
          </div>
        )}

        {/* 节点自身结果预览 */}
        <ModelNodeResult selfResult={node?.selfResult ?? null} execution={node?.execution ?? null} />
      </NodeBase>
    </div>
  );
});

PromptAllocNode.displayName = 'PromptAllocNode';

export default PromptAllocNode;
