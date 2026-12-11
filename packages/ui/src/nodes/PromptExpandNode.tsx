import React, { memo, useMemo } from 'react';
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';
import ModelNodeResult from './ModelNodeResult';
import { useNodeUpdate } from '../context/NodeUpdateContext';
import { getProviderOptions, getModelOptions } from './model-options';

/** n4 提示词扩写 = 文本 LLM 功能：按功能过滤 Provider（不出图、不列纯图像模型） */
export const N4_PROVIDER_OPTIONS = getProviderOptions('text_llm');
/** n4 模型下拉：随选中的 provider 联动 */
export function n4ModelOptions(providerId: string) { return getModelOptions(providerId); }

const inputStyle: React.CSSProperties = {
  flex: 1, minWidth: 0, border: '1px solid #30363d', borderRadius: 3,
  padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
};

const labelStyle: React.CSSProperties = {
  width: 64, flexShrink: 0, color: '#8b949e', fontSize: 9,
  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
};

/** P4.1 站点语言选项（跨境 10 家，与 platformSheet.ts 同步）；value 格式 "平台Key|站点" */
// 站点选项动态生成（修：原来写死 15 条，与 platformSheet.ts 不同步——
// 卖家在卖点分层切到别的平台后，这里的下拉不会联动；现改为全平台遍历，与规格表保持单一来源）
const PLATFORM_LANGUAGE_SITES: Array<{ value: string; label: string }> = (() => {
  const out: Array<{ value: string; label: string }> = [
    { value: '', label: '（不选=用上游平台默认语言；切平台后自动联动）' },
  ];
  const PLATFORMS: Array<{ key: string; sites: Array<{ site: string; lang: string; langName: string }> }> = [
    { key: '亚马逊', sites: [{ site: '美站', lang: 'en', langName: '英文' }, { site: '日站', lang: 'ja', langName: '日文' }, { site: '德站', lang: 'de', langName: '德文' }, { site: '法站', lang: 'fr', langName: '法文' }] },
    { key: '速卖通', sites: [{ site: '全', lang: 'en', langName: '英文' }, { site: '俄罗斯', lang: 'ru', langName: '俄文' }] },
    { key: 'Shopee', sites: [{ site: '东南亚', lang: 'id', langName: '印尼文' }, { site: '新加坡', lang: 'en', langName: '英文' }] },
    { key: 'Temu', sites: [{ site: '全', lang: 'en', langName: '英文' }] },
    { key: 'Lazada', sites: [{ site: '泰', lang: 'th', langName: '泰文' }, { site: '新', lang: 'en', langName: '英文' }] },
    { key: 'TikTok Shop', sites: [{ site: '美区', lang: 'en', langName: '英文' }, { site: '日区', lang: 'ja', langName: '日文' }, { site: '东南亚区', lang: 'id', langName: '印尼文' }] },
    { key: 'eBay', sites: [{ site: '全', lang: 'en', langName: '英文' }] },
    { key: 'Ozon', sites: [{ site: '全', lang: 'ru', langName: '俄文' }] },
    { key: '美客多', sites: [{ site: '墨西哥', lang: 'es', langName: '西文' }, { site: '巴西', lang: 'pt', langName: '葡文' }] },
    { key: 'Daraz', sites: [{ site: '全', lang: 'en', langName: '英文' }] },
  ];
  for (const p of PLATFORMS) {
    for (const s of p.sites) {
      out.push({ value: `${p.key}|${s.site}`, label: `${p.key}·${s.site} → ${s.langName} (${s.lang})` });
    }
  }
  return out;
})();
const SITE_OPTIONS = PLATFORM_LANGUAGE_SITES;

/** 模型选项：由 model-options.ts 按 provider 联动（n4 = text_llm 功能） */
const MODEL_OPTIONS = (provider: string) => getModelOptions(provider);

/**
 * 提示词生成（卖点扩写）节点 UI（与 SellPointTierNode / PromptAllocNode 同一套视觉风格）
 *
 * 功能：
 *   1. LLM Provider / Model 下拉（不默认 agnes，13 家任选）
 *   2. 产品身份锚点 textarea（手动补充产品外观描述，锁死 N 张图产品统一）
 *   3. 风格/场景提示（可选全局基调）
 *   4. 执行后展示 LLM 生成的【产品身份】+ N 条扩写提示词
 */
const PromptExpandNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const { updateNodeParams } = useNodeUpdate();

  const productIdentity = String(params.product_identity ?? '');
  const styleHint = String(params.style_hint ?? '');
  const providerId = String(params.providerId ?? '');
  const modelId = String(params.modelId ?? '');
  const siteLanguage = String(params.site_language ?? '');

  /** P4.1 站点语言下拉 label 提示（选完后显示目标语言码）
   *  依赖 params.site_language：加载工作流时必须是最新值（见 useWorkflowLibrary 按 id 重新 GET）。
   *  兼容服务端手填的写法差异（如「亚马逊|美站」「亚马逊|美站 → 英文」「亚马逊|美站(美站)」）：
   *  精确匹配失败时按「平台|站点」宽松匹配，避免下拉显示原始 key 而不是「亚马逊·美站 → 英文 (en)」。 */
  const siteLanguageLabel = useMemo(() => {
    if (!siteLanguage) return '';
    const exact = SITE_OPTIONS.find(o => o.value === siteLanguage);
    if (exact) return exact.label;
    const norm = (s: string) => s.replace(/[·・、,，/]/g, '|').replace(/\s+/g, '');
    const key = norm(siteLanguage).split('|').slice(0, 2).join('|');
    const loose = SITE_OPTIONS.find(o => norm(o.value) === key);
    return loose?.label ?? siteLanguage;
  }, [siteLanguage]);

  const handleProviderChange = (value: string) => {
    updateNodeParams(props.id, { providerId: value, modelId: '' });
  };

  const handleModelChange = (value: string) => {
    updateNodeParams(props.id, { modelId: value });
  };

  const handleSiteLanguageChange = (value: string) => {
    updateNodeParams(props.id, { site_language: value });
  };

  /** 执行后回填：P4.1 目标语言（selfResult.metadata.targetLanguage） */
  const targetLanguage: string = useMemo(() => {
    const sr = node?.selfResult;
    return String(sr?.metadata?.targetLanguage ?? '');
  }, [node?.selfResult]);

  /** 执行后回填：LLM 生成的产品身份 + 扩写结果（selfResult.metadata） */
  const genIdentity: string = useMemo(() => {
    const sr = node?.selfResult;
    return String(sr?.metadata?.identity ?? '');
  }, [node?.selfResult]);

  /** 执行后回填：N 条扩写提示词（prompts 输出） */
  const prompts: Array<{ index: number; sellpoint: string; prompt: string }> = useMemo(() => {
    const sr = node?.selfResult;
    const v = sr?.value ?? (typeof sr === 'object' ? sr?.prompts?.value : null);
    const arr = v?.perSellpoint ?? v?.metadata?.perSellpoint;
    return Array.isArray(arr) ? arr : [];
  }, [node?.selfResult]);

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node}
        isSelect={props.selected}
        className={nodeStyles.imageModelNode}
        excludeParams={['product_identity', 'style_hint', 'providerId', 'modelId', 'site_language']}
      >
        {/* LLM Provider / Model 下拉（不默认 agnes） */}
        <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
          <span style={{ width: 64, flexShrink: 0, color: '#8b949e', fontSize: 9, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            LLM Provider
          </span>
          <select
            style={inputStyle}
            value={providerId}
            onChange={(e) => handleProviderChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {N4_PROVIDER_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        <div style={{ marginTop: 3, display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
          <span style={{ width: 64, flexShrink: 0, color: '#8b949e', fontSize: 9, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            LLM 模型
          </span>
          <select
            style={inputStyle}
            value={modelId}
            onChange={(e) => handleModelChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            disabled={!providerId}
          >
            {MODEL_OPTIONS(providerId).map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        {!providerId && !modelId ? (
          <div style={{ marginTop: 3, fontSize: 9, color: '#8b949e' }}>
            ℹ 未选 Provider/模型时运行会报"未选择 LLM"，不静默回退 agnes
          </div>
        ) : null}

        {/* 产品身份锚点（手动补充，锁死产品外观） */}
        <div style={{ marginTop: 4, display: 'flex', gap: 4, alignItems: 'flex-start' }}>
          <label style={{ ...labelStyle, width: 74 }}>产品身份</label>
          <textarea
            style={{ ...inputStyle, resize: 'vertical', minHeight: 24, maxHeight: 48 }}
            value={productIdentity}
            placeholder="如：米白色折叠露营灯，圆筒形，顶部旋钮（空=由 LLM 从产品图生成）"
            onChange={(e) => updateNodeParams(props.id, { product_identity: e.target.value })}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          />
            <div style={{ fontSize: 9, marginTop: 2, color: productIdentity.trim() ? '#3fb950' : '#d29922' }}>
              {productIdentity.trim()
                ? '● 当前：手填身份（会锁死全部 N 张图的外观，换产品记得改）'
                : '● 当前：空 → 运行时由 AI 看图自动识别（猜错会污染全部 N 张图）'}
            </div>
        </div>

        {/* P4：产品身份为空 → 黄条提醒（默认会走 AI 自动识别，猜错会污染全部 N 张图） */}
        {productIdentity.trim() === '' ? (
          <div
            style={{
              marginTop: 3,
              padding: '3px 6px',
              fontSize: 9,
              lineHeight: '13px',
              color: '#d29922',
              background: 'rgba(210,153,34,0.10)',
              border: '1px solid rgba(210,153,34,0.45)',
              borderRadius: 3,
            }}
          >
            ⚠ 未填产品身份，将自动识别，可能不准 → 建议先识别并核对
          </div>
        ) : null}

        {/* 风格/场景提示 */}
        <div style={{ marginTop: 4, display: 'flex', gap: 4, alignItems: 'flex-start' }}>
          <label style={{ ...labelStyle, width: 74 }}>风格场景</label>
          <input
            style={{ ...inputStyle }}
            value={styleHint}
            placeholder="如：北欧极简，室内桌面场景，柔和自然光"
            onChange={(e) => updateNodeParams(props.id, { style_hint: e.target.value })}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          />
        </div>

        {/* P4.1 站点语言下拉（跨境 10 家，选完自动带目标语言） */}
        <div style={{ marginTop: 4, display: 'flex', gap: 4, alignItems: 'flex-start' }}>
          <label style={{ ...labelStyle, width: 74, color: '#d29922' }}>P4 站点语言</label>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <select
              style={inputStyle}
              value={siteLanguage}
              onChange={(e) => handleSiteLanguageChange(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {SITE_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            {siteLanguage ? (
              <div style={{ fontSize: 9, color: targetLanguage ? '#d29922' : '#8b949e' }}>
                {targetLanguage ? `已选定目标语言：${targetLanguage}（${siteLanguageLabel.split('→')[0]?.trim()}）` : `已选 ${siteLanguageLabel}，运行后自动带语言`}
              </div>
            ) : null}
          </div>
        </div>

        {/* LLM 生成的产品身份（执行后回填） */}
        {genIdentity ? (
          <div style={{ marginTop: 4 }}>
            <div style={{ ...labelStyle, display: 'inline-block', marginBottom: 2 }}>
              LLM 产品身份
            </div>
            <div
              style={{
                ...inputStyle,
                border: '1px dashed #30363d',
                background: '#161b22',
                color: '#e6edf3',
                fontSize: 10,
                lineHeight: '14px',
                padding: '4px 6px',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              {genIdentity}
            </div>
          </div>
        ) : null}

        {/* N 条扩写提示词（执行后逐条展示） */}
        {prompts.length > 0 ? (
          <div style={{ marginTop: 4, fontSize: 10 }}>
            <div style={{ ...labelStyle, display: 'inline-block', marginBottom: 3 }}>
              扩写提示词（{prompts.length} 条，对应 N 张图）
            </div>
            {prompts.map(p => (
              <div key={p.index} style={{ display: 'flex', gap: 4, alignItems: 'flex-start', marginBottom: 3 }}>
                <span style={{ ...labelStyle, width: 40 }}>#{p.index + 1}</span>
                <div
                  style={{
                    ...inputStyle,
                    border: '1px dashed #30363d',
                    background: '#161b22',
                    fontSize: 10,
                    lineHeight: '13px',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                    maxHeight: 56,
                    overflowY: 'auto',
                  }}
                >
                  <span style={{ color: '#8b949e' }}>[卖点:{p.sellpoint}]</span>
                  {p.prompt}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ marginTop: 4, fontSize: 9, color: '#8b949e' }}>
            ℹ 承接 卖点分层 的 N 条卖点，LLM 一次批量扩写成 N 条完整提示词
            （产品身份锚点共享 → N 张图产品不漂移）。运行后这里逐条展示。
          </div>
        )}

        {/* 节点自身结果预览 */}
        <ModelNodeResult selfResult={node?.selfResult ?? null} execution={node?.execution ?? null} />
      </NodeBase>
    </div>
  );
});

PromptExpandNode.displayName = 'PromptExpandNode';

export default PromptExpandNode;
