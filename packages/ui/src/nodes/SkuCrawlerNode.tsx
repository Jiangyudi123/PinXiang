import React, { memo } from 'react';
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';
import ModelNodeResult from './ModelNodeResult';
import { useNodeUpdate } from '../context/NodeUpdateContext';
import { getProviderOptions, getModelOptions } from './model-options';

/** sku1 SKU 抓取 = 文本 LLM 功能：按功能过滤 Provider */
export const SKU_PROVIDER_OPTIONS = getProviderOptions('text_llm');

const inputStyle: React.CSSProperties = {
  flex: 1, minWidth: 0, border: '1px solid #30363d', borderRadius: 3,
  padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
};

const labelStyle: React.CSSProperties = {
  width: 72, flexShrink: 0, color: '#8b949e', fontSize: 9,
  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
};

/** SKU 抓取器模型下拉：由 model-options.ts 按 provider 联动（text_llm） */
const MODEL_OPTIONS = (provider: string) => getModelOptions(provider);

/**
 * SKU 抓取器节点 UI
 *
 * 功能：
 *   1. LLM Provider / Model 双下拉
 *   2. 变体层配置（逗号分隔）
 *   3. 手动 SKU 列表兜底（textarea）
 *   4. 执行后回填：SKU 数量 + 主推款 + 状态
 */
const SkuCrawlerNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const { updateNodeParams } = useNodeUpdate();

  const providerId = String(params.providerId ?? '');
  const modelId = String(params.modelId ?? 'agnes-3.0-flash');
  const variantLayers = String(params.variantLayers ?? '颜色,尺码');
  const manualSkus = String(params.manualSkus ?? '');
  const maxRetries = Number(params.maxRetries ?? 3) || 3;

  const handleProviderChange = (value: string) => {
    updateNodeParams(props.id, { providerId: value, modelId: '' });
  };

  const handleModelChange = (value: string) => {
    updateNodeParams(props.id, { modelId: value });
  };

  /** 从 selfResult 提取 SKU 摘要 */
  const skuSummary = React.useMemo(() => {
    const sr = node?.selfResult;
    if (!sr?.value || !Array.isArray(sr.value)) return null;
    const list = sr.value as any[];
    const main = list.find((s: any) => s.isMain);
    const hasImage = list.filter((s: any) => s.image).length;
    return {
      total: list.length,
      hasImage,
      mainName: main?.name ?? null,
      status: sr?.metadata?.status ?? '',
    };
  }, [node?.selfResult]);

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node}
        isSelect={props.selected}
        className={nodeStyles.imageModelNode}
        excludeParams={['providerId', 'modelId', 'variantLayers', 'maxRetries', 'manualSkus']}
      >
        {/* LLM Provider */}
        <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
          <span style={labelStyle}>LLM Provider</span>
          <select
            style={inputStyle}
            value={providerId}
            onChange={(e) => handleProviderChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {SKU_PROVIDER_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {/* LLM Model */}
        <div style={{ marginTop: 3, display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
          <span style={labelStyle}>LLM 模型</span>
          <select
            style={inputStyle}
            value={modelId}
            onChange={(e) => handleModelChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {MODEL_OPTIONS(providerId).map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {/* 变体层配置 */}
        <div style={{ marginTop: 3, display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
          <span style={labelStyle}>变体层</span>
          <input
            style={inputStyle}
            value={variantLayers}
            placeholder="如：颜色,尺码"
            onChange={(e) => updateNodeParams(props.id, { variantLayers: e.target.value })}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          />
        </div>

        {/* 最大重试次数 */}
        <div style={{ marginTop: 3, display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
          <span style={labelStyle}>重试次数</span>
          <input
            type="number"
            min={1} max={5}
            style={{ ...inputStyle, width: 48, flex: 'none' }}
            value={String(maxRetries)}
            onChange={(e) => updateNodeParams(props.id, { maxRetries: String(parseInt(e.target.value) || 3) })}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          />
        </div>

        {/* 手动 SKU 兜底 */}
        <div style={{ marginTop: 3, display: 'flex', gap: 4, alignItems: 'flex-start' }}>
          <label style={{ ...labelStyle, width: 72 }}>手动 SKU 兜底</label>
          <textarea
            style={{ ...inputStyle, resize: 'vertical', minHeight: 20, maxHeight: 40 }}
            value={manualSkus}
            placeholder="每行一个：name|image_url（空 url 表示缺图）"
            onChange={(e) => updateNodeParams(props.id, { manualSkus: e.target.value })}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          />
        </div>

        {/* 执行后摘要 */}
        {skuSummary ? (
          <div style={{ marginTop: 5, fontSize: 9, color: '#8b949e' }}>
            ✅ 抓取 {skuSummary.total} 个 SKU（{skuSummary.hasImage} 张有图）
            {skuSummary.mainName && ` · 主推: ${skuSummary.mainName}`}
          </div>
        ) : (
          <div style={{ marginTop: 4, fontSize: 9, color: '#8b949e' }}>
            ℹ 填入商品链接 + 选择平台后运行
          </div>
        )}

        {/* 节点自身结果预览 */}
        <ModelNodeResult selfResult={node?.selfResult ?? null} execution={node?.execution ?? null} />
      </NodeBase>
    </div>
  );
});

SkuCrawlerNode.displayName = 'SkuCrawlerNode';

export default SkuCrawlerNode;
