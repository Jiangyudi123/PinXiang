import React, { memo, useState } from 'react';
import { EmojiIcon } from "../components/Icon.tsx";
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';
import ModelPicker from './ModelPicker';
import ModelNodeResult from './ModelNodeResult';
import { useNodeUpdate } from '../context/NodeUpdateContext';
import { getProviderOptions, getModelOptions } from './model-options';

/** n7 批量出图 = 图像生成（image_gen）功能：按功能过滤 Provider */
const N7_PROVIDER_OPTIONS = getProviderOptions('image_gen');

/**
 * 电商主图·批量主图节点（C3）UI
 * 风格与 ImageModelNode 一致：NodeBase 卡片 + Provider/Model 双下拉 + 参数表单 + 结果预览
 * 特点：
 *   - Provider/Model 默认空（"不默认"，执行时未选择直接报错，与后端一致）
 *   - 常用参数直接显示（N / 尺寸 / 并发 / 体积上限）
 *   - 高级参数（N上限 / 白底归一化 / 参考图污染阈值 / VLM 置信度）折叠收起
 */

/** n7 模型下拉：由 model-options.ts 按 provider + feature 联动（出图专用生图模型表） */
const MODEL_OPTIONS = (provider: string) => getModelOptions(provider, 'image_gen');

const SIZE_OPTIONS = [
  { value: '800x800', label: '800x800' },
  { value: '1024x1024', label: '1024x1024' },
  { value: '1200x628', label: '1200x628' },
  { value: '750x1000', label: '750x1000' },
];

const numberInputStyle: React.CSSProperties = {
  flex: 1, minWidth: 0, border: '1px solid #30363d', borderRadius: 3,
  padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
};

const labelStyle: React.CSSProperties = {
  width: 56, flexShrink: 0, color: '#8b949e', fontSize: 9,
  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
};


const BatchImageNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const { updateNodeParams } = useNodeUpdate();
  const provider = params?.providerId ?? '';
  const modelId = params?.modelId ?? '';
  const [consOpen, setConsOpen] = useState(true);

  const handleProviderChange = (newProvider: string) => {
    updateNodeParams(props.id, { providerId: newProvider });
  };

  const handleModelChange = (newModelId: string) => {
    updateNodeParams(props.id, { modelId: newModelId });
  };

  const handleSizeChange = (value: string) => {
    updateNodeParams(props.id, { size: value });
  };

  const handleToggle = (key: string, checked: boolean) => {
    updateNodeParams(props.id, { [key]: String(checked) });
  };

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node as any}
        isSelect={props.selected}
        className={nodeStyles.imageModelNode}
        excludeParams={Object.keys(params)}
      >
        {/* Provider / Model 双下拉 */}
        <ModelPicker
          providerOptions={N7_PROVIDER_OPTIONS}
          modelOptions={MODEL_OPTIONS(provider)}
          provider={provider}
          model={modelId}
          onProviderChange={handleProviderChange}
          onModelChange={handleModelChange}
        />

        {/* 常用参数（傻瓜化：出图数/并发/体积/白底 全自动，只剩尺寸可手改） */}
        <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ fontSize: 9, color: '#8b949e' }}>
            出图数 / 并发 / 体积 / 白底：全自动（跟随在卖点分层节点选择的目标平台规格）
            {(() => {
              const upPlatform = String(node?.upPlatform ?? '');
              const upN = Number(node?.upTieredN ?? 0);
              if (!upPlatform) return '';
              return <span style={{ color: '#58a6ff', marginLeft: 4 }}>自动跟 {upPlatform}{upN > 0 ? `（${upN}）` : ''}</span>;
            })()}
          </div>

          {/* 尺寸：留空=自动跟上游平台规格表（Ozon 900x1200 / 亚马逊 1000x1000…），手填才覆盖 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
            <span style={labelStyle}>尺寸</span>
            <select
              style={{ ...numberInputStyle, flex: 1 }}
              value={params.size ?? ''}
              onChange={(e) => handleSizeChange(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <option value="">自动（跟上游平台规格）</option>
              {SIZE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          {/* P1.2 一致性校验（唯一保留的质检开关，默认开，不勾=关） */}
          <div style={{ marginTop: 6, borderTop: '1px dashed #d2992255' }}>
            <div
              onClick={(e) => { e.stopPropagation(); setConsOpen(!consOpen); }}
              style={{ cursor: 'pointer', userSelect: 'none', fontSize: 9, color: '#d29922', display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}
            >
              <span><EmojiIcon name="✅" size={12} /> 一致性质检（勾上=出图后 AI 逐张查产品漂移，跑偏自动重出；不勾=跳过）</span>
              <span>{consOpen ? '▲' : '▼'}</span>
            </div>
            {consOpen && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, paddingTop: 2 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 3, color: '#8b949e', fontSize: 9, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    style={{ width: 12, height: 12, accentColor: '#d29922' }}
                    checked={params.consistencyCheck !== false && String(params.consistencyCheck) !== 'false'}
                    onChange={(e) => handleToggle('consistencyCheck', e.target.checked)}
                    onClick={(e) => e.stopPropagation()}
                  />
                  开启一致性质检（默认开）
                </label>

                <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
                  <span style={labelStyle}>校验 Provider</span>
                  <select
                    style={{ ...numberInputStyle, flex: 1 }}
                    value={params.consistencyProviderId ?? ''}
                    onChange={(e) => updateNodeParams(props.id, { consistencyProviderId: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <option value="">自动（跟出图 Provider）</option>
                    <option value="agnes">Agnes AI</option>
                    <option value="qwen_image">Qwen VL</option>
                    <option value="gemini">Gemini</option>
                    <option value="zhipu">智谱 GLM</option>
                    <option value="localmock">Local Mock</option>
                  </select>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
                  <span style={labelStyle}>校验模型</span>
                  <select
                    style={{ ...numberInputStyle, flex: 1 }}
                    value={params.consistencyModelId ?? 'agnes-3.0-flash'}
                    onChange={(e) => updateNodeParams(props.id, { consistencyModelId: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <option value="">（不选=跳过 AI 质检）</option>
                    <option value="agnes-3.0-flash">agnes-3.0-flash（多模态，推荐）</option>
                    <option value="qwen-vl-max-latest">qwen-vl-max-latest</option>
                    <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                    <option value="glm-4v-plus-0111">glm-4v-plus-0111</option>
                  </select>
                  {/* 挑刺 1.3：选了 Provider 没选模型 → 会跳过质检 */}
                  {String(params.consistencyProviderId ?? '') !== '' && String(params.consistencyModelId ?? '') === '' && (
                    <span style={{ fontSize: 8, color: '#d29922', whiteSpace: 'nowrap' }}>⚠ 没选模型，会跳过质检</span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 提示（与后端报错口径一致） */}
          {!provider && !modelId && (
            <div style={{ fontSize: 9, color: '#d29922' }}>
              ⚠ 未选择 Provider/模型，执行时将报错（不默认 agnes）
            </div>
          )}
        </div>

        {/* C1：出图进行中实时显示「已出 X/N」（消费 App 注入的 execution.progress 0-100 + 上游冒出的 images 数） */}
        {node?.execution?.status === 'running' && (
          <div style={{ marginTop: 4, margin: '4px 8px', padding: '4px 8px', background: 'rgba(88,166,255,0.08)', border: '1px solid rgba(88,166,255,0.3)', borderRadius: 6 }}>
            {(() => {
              const total = Number(node?.selfResult?.value?.total) || Number(node?.selfResult?.value?.images?.length) || 0;
              // 已完成数 = 上游实时冒出的非 pending 图（node:progress 写进 selfResult）
              const images: any[] = Array.isArray(node?.selfResult?.value?.images) ? node.selfResult.value.images : [];
              const done = images.filter((im) => im.status === 'ok' || im.status === 'failed').length
                || Math.round(((node?.execution?.progress ?? 0) / 100) * total);
              const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : (node?.execution?.progress ?? 0);
              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 12, height: 12, border: '2px solid #30363d', borderTop: '2px solid #58a6ff', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                  <span style={{ fontSize: 10, color: '#58a6ff', fontWeight: 600 }}>
                    {total > 0 ? `已出 ${done}/${total}` : '出图中…'}
                  </span>
                  <span style={{ fontSize: 9, color: '#8b949e' }}>{pct}%</span>
                </div>
              );
            })()}
            <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
          </div>
        )}

        {/* 节点自身结果预览 */}
        <ModelNodeResult selfResult={node?.selfResult ?? null} execution={node?.execution ?? null} />
      </NodeBase>
    </div>
  );
});

BatchImageNode.displayName = 'BatchImageNode';

export default BatchImageNode;
