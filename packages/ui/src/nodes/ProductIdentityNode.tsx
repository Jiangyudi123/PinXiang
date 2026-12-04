import React, { memo, useMemo } from 'react';
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';
import ModelNodeResult from './ModelNodeResult';
import { useNodeUpdate } from '../context/NodeUpdateContext';
import { getProviderOptions, getModelOptions } from './model-options';

/** n6 产品身份 = 看图反推（VLM）功能：按功能过滤 Provider */
export const N6_PROVIDER_OPTIONS = getProviderOptions('vlm');

const inputStyle: React.CSSProperties = {
  flex: 1, minWidth: 0, border: '1px solid #30363d', borderRadius: 3,
  padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
};

const labelStyle: React.CSSProperties = {
  width: 64, flexShrink: 0, color: '#8b949e', fontSize: 9,
  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
};

/** n6 VLM 模型下拉：由 model-options.ts 按 provider 联动（多模态看图） */
const MODEL_OPTIONS = (provider: string) => getModelOptions(provider);

/** 5 类特征字段中文标签 */
const FIELD_LABELS: Record<string, string> = {
  color: '主色',
  shape: '形态',
  material: '材质',
  ratio: '比例',
  logo: 'Logo',
};

/**
 * 产品特征向量化节点 UI（与 PromptExpandNode 同一套视觉风格）
 *
 * 功能：
 *   1. VLM Provider / Model 双下拉（不默认，选多模态模型）
 *   2. 手动身份锚点 textarea（最高优先级，填写后绕过 VLM）
 *   3. 启用 VLM 提取 开关（关=直接走 fallback/手动）
 *   4. 执行后回填：5 类结构化特征卡片 + 自然语言锚点 + source 来源标签
 */
const ProductIdentityNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const { updateNodeParams } = useNodeUpdate();

  const providerId = String(params.providerId ?? '');
  const modelId = String(params.modelId ?? '');
  const manualIdentity = String(params.manual_identity ?? '');
  const useVlm = params.use_vlm !== 'false' && params.use_vlm !== false;

  const handleProviderChange = (value: string) => {
    updateNodeParams(props.id, { providerId: value, modelId: '' });
  };

  const handleModelChange = (value: string) => {
    updateNodeParams(props.id, { modelId: value });
  };

  /** 执行后回填：结构化 5 类特征 + source（selfResult.value） */
  const identity: Record<string, string> = useMemo(() => {
    const sr = node?.selfResult;
    const v = sr?.value;
    if (v && typeof v === 'object') return v as Record<string, string>;
    return {};
  }, [node?.selfResult]);

  const source: string = String(identity.source ?? '');

  const sourceLabel =
    source === 'vlm' ? 'VLM 提取' :
    source === 'manual' ? '手动锚点' :
    source === 'fallback' ? '一期锚点兜底' :
    source === 'none' ? '无（未识别）' : '';

  const hasFields = ['color', 'shape', 'material', 'ratio', 'logo'].some(k => identity[k]);

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node}
        isSelect={props.selected}
        className={nodeStyles.imageModelNode}
        excludeParams={['manual_identity', 'use_vlm', 'providerId', 'modelId']}
      >
        {/* VLM Provider / Model 双下拉 */}
        <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
          <span style={labelStyle}>VLM 识别</span>
          <select
            style={inputStyle}
            value={providerId}
            onChange={(e) => handleProviderChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {N6_PROVIDER_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.value === '' ? '（不选=跳过 VLM，走手动锚点/上游兜底）' : o.label}</option>
            ))}
          </select>
        </div>
        <div style={{ marginTop: 3, display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
          <span style={labelStyle}>VLM 模型</span>
          <select
            style={inputStyle}
            value={modelId}
            onChange={(e) => handleModelChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            disabled={!providerId}
          >
            {MODEL_OPTIONS(providerId).map(o => (
              <option key={o.value} value={o.value}>{o.value === '' ? '（不选=跳过，用手动锚点）' : o.label}</option>
            ))}
          </select>
          {/* 挑刺 1.2：选了 Provider 没选模型 → 提示会跳过 VLM */}
          {providerId && !modelId && (
            <span style={{ fontSize: 8, color: '#d29922', whiteSpace: 'nowrap' }}>⚠ 没选模型，会跳过 VLM</span>
          )}
        </div>

        {/* 启用 VLM 提取 开关 */}
        <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
          <span style={labelStyle}>VLM 提取</span>
          <input
            type="checkbox"
            checked={useVlm}
            onChange={(e) => updateNodeParams(props.id, { use_vlm: e.target.checked ? 'true' : 'false' })}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{ cursor: 'pointer' }}
          />
          <span style={{ fontSize: 9, color: '#8b949e' }}>关=直接走手动/fallback</span>
        </div>

        {/* 手动身份锚点（最高优先级） */}
        <div style={{ marginTop: 4, display: 'flex', gap: 4, alignItems: 'flex-start' }}>
          <label style={{ ...labelStyle, width: 74 }}>手动锚点</label>
          <textarea
            style={{ ...inputStyle, resize: 'vertical', minHeight: 24, maxHeight: 48 }}
            value={manualIdentity}
            placeholder="完全确定产品特征时填写（空=用 VLM 提取/一期锚点兜底）"
            onChange={(e) => updateNodeParams(props.id, { manual_identity: e.target.value })}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          />
        </div>

        {!providerId && !modelId && !manualIdentity ? (
          <div style={{ marginTop: 3, fontSize: 9, color: '#8b949e' }}>
            ℹ 未选 VLM 且无手动锚点时，结果来自上游兜底锚点（一期 prompt_expand）
          </div>
        ) : null}

        {/* 执行后回填：5 类结构化特征 */}
        {hasFields ? (
          <div style={{ marginTop: 5 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 3 }}>
              <span style={{ ...labelStyle, display: 'inline-block' }}>结构化特征</span>
              {sourceLabel && (
                <span style={{
                  fontSize: 8, padding: '0 4px', borderRadius: 3,
                  background: source === 'vlm' ? '#1f6feb22' : source === 'manual' ? '#2ea04322' : '#8b949e22',
                  border: `1px solid ${source === 'vlm' ? '#1f6feb' : source === 'manual' ? '#2ea043' : '#30363d'}`,
                  color: source === 'vlm' ? '#58a6ff' : source === 'manual' ? '#3fb950' : '#8b949e',
                }}>
                  {sourceLabel}
                </span>
              )}
            </div>
            {(['color', 'shape', 'material', 'ratio', 'logo'] as const).map(k => {
              const v = identity[k];
              if (!v || v === '未识别') return null;
              return (
                <div key={k} style={{ display: 'flex', gap: 4, marginBottom: 2, fontSize: 10 }}>
                  <span style={{ ...labelStyle, width: 40, color: '#8b949e' }}>{FIELD_LABELS[k]}</span>
                  <span style={{ flex: 1, color: '#e6edf3', wordBreak: 'break-all' }}>{v}</span>
                </div>
              );
            })}
            <div style={{ marginTop: 3, fontSize: 9, color: '#8b949e', border: '1px dashed #30363d', background: '#161b22', borderRadius: 3, padding: '3px 5px' }}>
              📌 锚点（供 prompt_expand/batch_image 前置）：{Object.entries(identity)
                .filter(([k, v]) => k !== 'source' && v && v !== '未识别')
                .map(([, v]) => v).join('，')}
            </div>
          </div>
        ) : (
          <div style={{ marginTop: 4, fontSize: 9, color: '#8b949e' }}>
            ℹ 运行后这里展示 VLM 提取的 5 类特征（颜色/形态/材质/比例/Logo）
          </div>
        )}

        {/* 节点自身结果预览 */}
        <ModelNodeResult selfResult={node?.selfResult ?? null} execution={node?.execution ?? null} />
      </NodeBase>
    </div>
  );
});

ProductIdentityNode.displayName = 'ProductIdentityNode';

export default ProductIdentityNode;
