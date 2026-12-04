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
 * 提示词承接节点 UI（与 PromptAllocNode / SellPointTierNode 同一套视觉风格）
 *
 * 功能定位（纯承接，不生成不拆分）：
 *   1. 承接可视化：执行后把上游传来的单条提示词原样显示在"承接提示词"区
 *   2. 可编辑：下方"编辑提示词（留空=透传上游）"文本框手动改细节，
 *      改动存 params.edit_prompt，重新执行即下发编辑版；留空则透传上游原文
 *   3. 平台前缀：可选勾选，给最终提示词自动拼平台前缀
 */
const PromptReceiverNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const { updateNodeParams } = useNodeUpdate();

  const editPrompt = String(params.edit_prompt ?? '');
  const prependPlatform = Boolean(params.prepend_platform);
  const platformPrefix = String(params.platform_prefix ?? '');

  /** 从 selfResult 解析承接原文（执行后回填） */
  const inherited: string = useMemo(() => {
    const sr = node?.selfResult;
    const v = sr?.value ?? (typeof sr === 'object' ? sr?.prompt?.value : null);
    return String(sr?.metadata?.inherited ?? '');
  }, [node?.selfResult]);

  /** 显示"承接提示词"区：执行过=上游原文，未执行=占位提示 */
  const shownInherited = inherited || '';

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node}
        isSelect={props.selected}
        className={nodeStyles.imageModelNode}
        excludeParams={['edit_prompt', 'prepend_platform', 'platform_prefix']}
      >
        {/* 承接可视化：上游传来的单条提示词（只读展示） */}
        <div style={{ fontSize: 10 }}>
          <div style={{ ...labelStyle, display: 'inline-block', marginBottom: 3 }}>
            承接提示词{editPrompt ? ' ✎已编辑' : ''}
          </div>
          {shownInherited ? (
            <div
              style={{
                ...inputStyle,
                border: '1px dashed #30363d',
                background: '#161b22',
                color: editPrompt ? '#8b949e' : '#e6edf3',
                fontSize: 10,
                lineHeight: '14px',
                padding: '4px 6px',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
                maxHeight: 72,
                overflowY: 'auto',
                opacity: editPrompt ? 0.7 : 1,
              }}
            >
              {shownInherited}
            </div>
          ) : (
            <div style={{ fontSize: 9, color: '#6e7681', lineHeight: '13px' }}>
              ℹ 从 提示词分配/模板节点 连线进来，运行后会显示承接到的单条提示词（1节点=1条=1张图）
            </div>
          )}
        </div>

        {/* 编辑区：手动改提示词细节 */}
        <div style={{ marginTop: 4, display: 'flex', gap: 4, alignItems: 'flex-start' }}>
          <label style={{ ...labelStyle }}>改词</label>
          <textarea
            style={{ ...inputStyle, resize: 'vertical', minHeight: 24, maxHeight: 60 }}
            value={editPrompt}
            placeholder="生成效果不好时手动改这里（留空=照上面的原文出图）"
            onChange={(e) => updateNodeParams(props.id, { edit_prompt: e.target.value })}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          />
        </div>

        {/* 平台前缀（可选） */}
        <div style={{ marginTop: 4, display: 'flex', gap: 4, alignItems: 'center' }}>
          <label style={{ ...labelStyle, width: 74, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              type="checkbox"
              checked={prependPlatform}
              onChange={(e) => updateNodeParams(props.id, { prepend_platform: String(e.target.checked) })}
              onClick={(e) => e.stopPropagation()}
              style={{ width: 11, height: 11 }}
            />
            图上写卖点字（加平台前缀）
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

        {/* 节点自身结果预览 */}
        <ModelNodeResult selfResult={node?.selfResult ?? null} execution={node?.execution ?? null} />
      </NodeBase>
    </div>
  );
});

PromptReceiverNode.displayName = 'PromptReceiverNode';

export default PromptReceiverNode;
