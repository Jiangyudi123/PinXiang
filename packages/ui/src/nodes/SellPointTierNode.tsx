import React, { memo } from 'react';
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';
import ModelNodeResult from './ModelNodeResult';
import { useNodeUpdate } from '../context/NodeUpdateContext';
import { getProviderOptions, getModelOptions } from './model-options';

/** n5 卖点分层 = 看图识别（VLM）功能：按功能过滤 Provider */
export const N5_PROVIDER_OPTIONS = getProviderOptions('vlm');

/** 平台下拉选项（与核心层 platformSheet.ts 一致，但 label 改为傻瓜化文案） */
const PLATFORM_OPTIONS: Array<{ value: string; label: string; nMax: number }> = [
  { value: '亚马逊', label: '亚马逊', nMax: 9 },
  { value: '速卖通', label: '速卖通', nMax: 6 },
  { value: 'Shopee', label: 'Shopee', nMax: 9 },
  { value: 'Temu', label: 'Temu', nMax: 10 },
  { value: 'Lazada', label: 'Lazada', nMax: 8 },
  { value: 'TikTok Shop', label: 'TikTok Shop', nMax: 9 },
  { value: 'eBay', label: 'eBay', nMax: 24 },
  { value: 'Ozon', label: 'Ozon', nMax: 15 },
  { value: '美客多', label: '美客多', nMax: 10 },
  { value: 'Daraz', label: 'Daraz', nMax: 8 },
];

/** n5 模型选项：由 model-options.ts 按 provider 联动（VLM 看图） */
const MODEL_OPTIONS = (provider: string) => getModelOptions(provider);

const inputStyle: React.CSSProperties = {
  flex: 1, minWidth: 0, border: '1px solid #30363d', borderRadius: 3,
  padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
};

const labelStyle: React.CSSProperties = {
  width: 64, flexShrink: 0, color: '#8b949e', fontSize: 9,
  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
};

const SellPointTierNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const { updateNodeParams } = useNodeUpdate();

  const platform = params.platform ?? '';
  const providerId = params.providerId ?? '';
  const modelId = params.modelId ?? '';
  const manualSellpoints = params.manualSellpoints ?? '';

  const spec = PLATFORM_OPTIONS.find(p => p.value === platform) ?? null;

  const handlePlatformChange = (value: string) => {
    updateNodeParams(props.id, { platform: value });
  };

  const handleProviderChange = (value: string) => {
    updateNodeParams(props.id, { providerId: value, modelId: '' });
  };

  const handleModelChange = (value: string) => {
    updateNodeParams(props.id, { modelId: value });
  };

  const handleManualSellpoints = (value: string) => {
    updateNodeParams(props.id, { manualSellpoints: value });
  };

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node}
        isSelect={props.selected}
        className={nodeStyles.imageModelNode}
        excludeParams={Object.keys(params)}
      >
        {/* 平台选择 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, marginBottom: 3 }}>
          <span style={labelStyle}>目标平台</span>
          <select
            style={inputStyle}
            value={platform}
            onChange={(e) => handlePlatformChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <option value="">（请选择平台）</option>
            {PLATFORM_OPTIONS.map(p => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
          {!platform && (
            <span style={{ fontSize: 9, color: '#d29922' }}>⚠ 请先选平台</span>
          )}
        </div>

        {/* 提示（识别张数自动跟平台，不让卖家填） */}
        <div style={{ fontSize: 9, color: '#484f58', marginBottom: 3 }}>
          识别张数：自动跟平台（{spec ? `${spec.label} 最多 ${spec.nMax} 张` : '选平台后自动带出'}）
        </div>

        {/* VLM Provider 下拉（不默认 agnes） */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, marginBottom: 3 }}>
          <span style={labelStyle}>识别模型</span>
          <select
            style={inputStyle}
            value={providerId}
            onChange={(e) => handleProviderChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {N5_PROVIDER_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.value === '' ? '（不选=跳过 AI 识别，用下方手动卖点兜底）' : o.label}</option>
            ))}
          </select>
        </div>

        {/* VLM 模型下拉 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, marginBottom: 3 }}>
          <span style={labelStyle}>模型</span>
          <select
            style={inputStyle}
            value={modelId}
            onChange={(e) => handleModelChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            disabled={!providerId}
          >
            {MODEL_OPTIONS(providerId).map(o => (
              <option key={o.value} value={o.value}>{o.value === '' ? '（不选=跳过，用手动卖点）' : o.label}</option>
            ))}
          </select>
          {/* 挑刺 1.1：三处下拉加"不选=跳过"说明，卖家不再犯嘀咕 */}
          {providerId && !modelId && (
            <span style={{ fontSize: 8, color: '#d29922' }}>⚠ 选了 Provider 没选模型，执行时会跳过 AI 识别（用下方手动卖点兜底）</span>
          )}
        </div>

        {/* 提示 */}
        {!providerId && !modelId && (
          <div style={{ fontSize: 9, color: '#8b949e', marginBottom: 3 }}>
            ℹ 不选模型则跳过 AI 识别，改用下方手动卖点兜底
          </div>
        )}

        {/* 手动卖点输入 */}
        <div style={{ fontSize: 10, marginBottom: 3 }}>
          <span style={{ ...labelStyle, display: 'inline-block' }}>自己写卖点</span>
          <textarea
            style={{ ...inputStyle, resize: 'vertical', minHeight: 36, maxHeight: 80 }}
            value={manualSellpoints}
            onChange={(e) => handleManualSellpoints(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            placeholder={'懒得选模型就自己写卖点，逗号/分号/换行分隔'}
          />
        </div>

        {/* 节点自身结果预览 */}
        <ModelNodeResult selfResult={node?.selfResult ?? null} execution={node?.execution ?? null} />
      </NodeBase>
    </div>
  );
});

SellPointTierNode.displayName = 'SellPointTierNode';

export default SellPointTierNode;
