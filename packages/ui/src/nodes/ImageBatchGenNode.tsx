import React, { memo, useState } from 'react';
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';
import ModelPicker from './ModelPicker';
import { useNodeUpdate } from '../context/NodeUpdateContext';

/**
 * 图像批量生成节点 UI（方案 B · 图像批量生成）
 * 风格与 BatchImageNode / ImageModelNode 一致：NodeBase 卡片 + Provider/Model 双下拉 + 常用参数 + 结果集预览
 * 特点：
 *   - Provider/Model 只配 1 次（15 条提示词共用），不默认 agnes
 *   - 模型下拉只列"支持批量并发出图"的模型（与后端白名单一致）
 *   - 结果集预览：执行后显示 N 张缩略图网格（点哪张放大看哪张，⬇ 保存）
 */

const BULK_PROVIDER_OPTIONS = [
  { value: '', label: '（请选择，不默认）' },
  { value: 'openai', label: 'GPT Image' },
  { value: 'agnes', label: 'Agnes' },
  { value: 'qwen_image', label: 'Qwen 图像' },
  { value: 'flux', label: 'FLUX' },
  { value: 'localmock', label: 'Local Mock' },
];

// 只列"支持批量并发出图"的模型（与后端 ImageBatchGenNode.params.options 白名单一致）
const BULK_MODEL_OPTIONS = [
  { value: '', label: '（请选择模型）' },
  { value: 'gpt-image-2.5-flare', label: 'gpt-image-2.5-flare' },
  { value: 'agnes-image-2.1-flash', label: 'agnes-image-2.1-flash' },
  { value: 'qwen-image-3.0-pro', label: 'qwen-image-3.0-pro' },
  { value: 'flux2-max', label: 'flux2-max' },
];

// 跨境 10 家平台规格（三期 T3：国内 9 家全删，与后端 platformSheet.ts 一致）：
// 平台不在本节点选（上游 sellpoint_tier 已选），这里只按上游传来的平台 key 读规格。
const PLATFORM_SPEC: Record<string, { nMax: number; requireWhiteBg: boolean; whiteBgSlot: number | null }> = {
  亚马逊: { nMax: 9, requireWhiteBg: true, whiteBgSlot: 0 },
  速卖通: { nMax: 6, requireWhiteBg: true, whiteBgSlot: 0 },
  Shopee: { nMax: 9, requireWhiteBg: true, whiteBgSlot: 0 },
  Temu: { nMax: 10, requireWhiteBg: true, whiteBgSlot: 0 },
  Lazada: { nMax: 8, requireWhiteBg: false, whiteBgSlot: null },
  'TikTok Shop': { nMax: 9, requireWhiteBg: true, whiteBgSlot: 0 },
  eBay: { nMax: 24, requireWhiteBg: true, whiteBgSlot: 0 },
  Ozon: { nMax: 15, requireWhiteBg: true, whiteBgSlot: 0 },
  美客多: { nMax: 10, requireWhiteBg: true, whiteBgSlot: 0 },
  Daraz: { nMax: 8, requireWhiteBg: true, whiteBgSlot: 0 },
};

// 兼容旧代码引用（如果有组件用了 PLATFORM_OPTIONS）
const PLATFORM_OPTIONS = Object.entries(PLATFORM_SPEC).map(([value, s]) => ({
  value,
  label: `${value} (N=${s.nMax}${s.requireWhiteBg ? ' · 白底' : ''})`,
  ...s,
}));

const numberInputStyle: React.CSSProperties = {
  flex: 1, minWidth: 0, border: '1px solid #30363d', borderRadius: 3,
  padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
};
const labelStyle: React.CSSProperties = {
  width: 56, flexShrink: 0, color: '#8b949e', fontSize: 9,
  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
};

const ImageBatchGenNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const { updateNodeParams } = useNodeUpdate();
  const provider = params?.providerId ?? '';
  const modelId = params?.modelId ?? '';
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const handleNumber = (key: string, raw: string, fallback: number) => {
    let v = Number(raw);
    if (Number.isNaN(v)) v = fallback;
    updateNodeParams(props.id, { [key]: String(v) });
  };
  const handleToggle = (key: string, checked: boolean) => {
    updateNodeParams(props.id, { [key]: String(checked) });
  };

  // 结果集预览：执行后 selfResult.value.images = [{slot,prompt,url,status}]
  const images: Array<{ slot: number; prompt: string; url: string; status: string }> = (() => {
    const v = node?.selfResult?.value;
    return Array.isArray(v?.images) ? v.images : [];
  })();

  // 上游平台：来自上游 sellpoint_tier/prompt_alloc 的连线结果（node.upPlatform），
  // 或本节点自身缓存的 platform 参数（首次执行后端回填）。不在本节点选平台。
  const upPlatform: string = String(node?.upPlatform ?? params.platform ?? '');
  const sp = upPlatform ? PLATFORM_SPEC[upPlatform] : null;
  // 出图数 N / 平台上限 / 白底：优先用户手动改过的值，否则按上游平台规格带出
  const n = params.n !== undefined && params.n !== '' ? Number(params.n) : (sp ? sp.nMax : 15);
  const nMax = params.nMax !== undefined && params.nMax !== '' ? Number(params.nMax) : (sp ? sp.nMax : 15);
  const whiteRgb = params.whiteRgb !== undefined ? params.whiteRgb === 'true' : (sp ? sp.requireWhiteBg : true);

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node as any}
        isSelect={props.selected}
        className={nodeStyles.imageModelNode}
        excludeParams={Object.keys(params)}
      >
        {/* Provider / Model 双下拉（只配 1 次，15 条提示词共用） */}
        <ModelPicker
          providerOptions={BULK_PROVIDER_OPTIONS}
          modelOptions={BULK_MODEL_OPTIONS}
          provider={provider}
          model={modelId}
          onProviderChange={(p) => updateNodeParams(props.id, { providerId: p })}
          onModelChange={(m) => updateNodeParams(props.id, { modelId: m })}
        />

        {/* 上游平台只读显示（平台在 sellpoint_tier 节点已选，这里不重复选） */}
        {upPlatform && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 9, color: '#8b949e', marginBottom: 4 }}>
            <span>上游平台</span>
            <span style={{
              color: '#58a6ff',
              background: 'rgba(56,139,253,0.12)',
              border: '1px solid #30363d',
              borderRadius: 3,
              padding: '1px 6px',
            }}>
              {upPlatform}
            </span>
            {sp && (
              <span style={{ color: '#484f58' }}>· 最多 {sp.nMax} 张{sp.requireWhiteBg ? ' · 需白底' : ' · 不强制白底'}</span>
            )}
          </div>
        )}

        {/* 常用参数 */}
        <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
            <span style={labelStyle}>出图数 N</span>
            <input
              type="number"
              style={numberInputStyle}
              min={1} max={50}
              value={n}
              onChange={(e) => handleNumber('n', e.target.value, 15)}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            />
            <span style={{ ...labelStyle, width: 44 }}>并发</span>
            <input
              type="number"
              style={{ ...numberInputStyle, flex: 0.6 }}
              min={0} max={50}
              title="0 = 与 N 相同（N 路全开）"
              value={params.concurrency ?? 0}
              onChange={(e) => handleNumber('concurrency', e.target.value, 0)}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
            <span style={labelStyle}>平台 N 上限</span>
            <input
              type="number"
              style={numberInputStyle}
              min={1} max={50}
              value={nMax}
              onChange={(e) => handleNumber('nMax', e.target.value, 15)}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            />
            <span style={{ ...labelStyle, width: 40 }}>体积上限</span>
            <input
              type="number"
              style={{ ...numberInputStyle, flex: 0.6 }}
              min={512} max={20480} step={512}
              title="单张体积上限 KB"
              value={params.maxFileSizeKB ?? 3072}
              onChange={(e) => handleNumber('maxFileSizeKB', e.target.value, 3072)}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
            <span style={labelStyle}>尺寸</span>
            <input
              type="text"
              style={{ ...numberInputStyle }}
              value={params.size ?? '1024x1024'}
              onChange={(e) => updateNodeParams(props.id, { size: e.target.value })}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 3, color: '#8b949e', fontSize: 9, cursor: 'pointer' }}>
            <input
              type="checkbox"
              style={{ width: 12, height: 12, accentColor: '#58a6ff' }}
              checked={whiteRgb}
              onChange={(e) => handleToggle('whiteRgb', e.target.checked)}
              onClick={(e) => e.stopPropagation()}
            />
            白底 RGB 归一化 (255,255,255)
          </label>

          {/* 未选择提示（与后端报错口径一致） */}
          {!provider && !modelId && (
            <div style={{ fontSize: 9, color: '#d29922' }}>
              ⚠ 未选择 Provider/模型，执行时将报错（不默认 agnes；只列支持批量并发的模型）
            </div>
          )}
        </div>

        {/* 结果集预览：执行后显示 N 张缩略图（点哪张放大看哪张，⬇ 单张保存） */}
        {images.length > 0 && (
          <div style={{ marginTop: 4, margin: '4px 8px', padding: 6, background: '#0d1117', border: '1px solid #30363d', borderRadius: 6 }}>
            <div style={{ fontSize: 9, color: '#8b949e', marginBottom: 4 }}>
              结果集（{images.length} 张，点图放大 · ⬇ 保存单张）
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 3 }}>
              {images.map((im) => (
                <a
                  key={im.slot}
                  href={im.url || undefined}
                  download={`主图_${String(im.slot + 1).padStart(2, '0')}`}
                  target="_blank"
                  rel="noreferrer"
                  title={`${im.slot + 1} · ${im.status === 'ok' ? im.prompt : '失败'}\n点开大图 / 右键另存`}
                  style={{
                    position: 'relative',
                    display: 'block',
                    background: im.status === 'ok' ? '#161b22' : 'rgba(239,68,68,0.15)',
                    border: `1px solid ${im.status === 'ok' ? '#30363d' : '#f85149'}`,
                    borderRadius: 4,
                    overflow: 'hidden',
                    aspectRatio: '1 / 1',
                    cursor: 'pointer',
                  }}
                >
                  {im.status === 'ok' && im.url ? (
                    <img
                      src={im.url}
                      alt={`主图 ${im.slot + 1}`}
                      style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
                      onClick={(e) => e.stopPropagation()}
                    />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: '#f85149' }}>✕</div>
                  )}
                  <span style={{ position: 'absolute', top: 1, left: 3, fontSize: 8, color: '#8b949e', background: 'rgba(13,17,23,0.7)', padding: '0 3px', borderRadius: 2 }}>
                    #{im.slot + 1}
                  </span>
                </a>
              ))}
            </div>
          </div>
        )}
      </NodeBase>
    </div>
  );
});

ImageBatchGenNode.displayName = 'ImageBatchGenNode';

export default ImageBatchGenNode;
export { PLATFORM_OPTIONS };
