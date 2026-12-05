import React, { memo, useState, useRef, useEffect } from 'react';
import { EmojiIcon } from "../components/Icon.tsx";
import { NodeProps } from 'reactflow';
import NodeBase from './NodeBase';
import ModelPicker from './ModelPicker';
import ProviderConfigInput from '../components/ProviderConfigInput';
import { PROMPT_SOURCE_OPTIONS, PROMPT_PROVIDER_OPTIONS, PROMPT_MODEL_OPTIONS, PROMPT_VISION_MODELS, PROVIDER_BASE_URLS } from './prompt-models';
import { useNodeUpdate } from '../context/NodeUpdateContext';
import { saveNodeCredentials, loadNodeCredentials } from '../context/NodeCredentials';

type PromptMode = 'manual' | 'llm_generate' | 'image_reverse';

interface ModelOption {
  value: string;
  label: string;
}

// 自定义下拉组件（与 ModelPicker 同款）
const CustomDropdown: React.FC<{
  options: ModelOption[];
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
}> = ({ options, value, onChange, label, placeholder }) => {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const selected = options.find(o => o.value === value);

  // 点击外部关闭
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // 滚轮拦截
  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    const handleNative = (e: WheelEvent) => {
      e.stopPropagation();
    };
    el.addEventListener('wheel', handleNative, { capture: true, passive: true });
    return () => el.removeEventListener('wheel', handleNative, { capture: true } as any);
  }, []);

  return (
    <div ref={ref} style={{ position: 'relative', flex: 1, minWidth: 0 }}>
      <label style={{ fontSize: '9px', color: '#8b949e', display: 'block', marginBottom: '2px' }}>{label}</label>
      <div
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        style={{
          width: '100%',
          background: '#0d1117',
          border: isOpen ? '1px solid #58a6ff' : '1px solid #30363d',
          borderRadius: '4px',
          padding: '4px 8px',
          color: selected ? '#e6edf3' : '#484f58',
          fontSize: '10px',
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          overflow: 'hidden',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selected?.label || placeholder || '未选择'}
        </span>
        <span style={{ fontSize: '8px', color: '#8b949e', flexShrink: 0, marginLeft: 4 }}>{isOpen ? '▲' : '▼'}</span>
      </div>

      {isOpen && (
        <div
          data-select-scroll
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            zIndex: 99999,
            background: '#161b22',
            border: '1px solid #30363d',
            borderRadius: '4px',
            marginTop: '2px',
            maxHeight: '180px',
            overflowY: 'auto',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          }}
        >
          {options.length === 0 ? (
            <div style={{ padding: '4px 8px', fontSize: '10px', color: '#484f58', fontStyle: 'italic' }}>
              暂无模型
            </div>
          ) : (
            options.map((option) => (
              <div
                key={option.value}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(option.value);
                  setIsOpen(false);
                }}
                style={{
                  padding: '4px 8px',
                  fontSize: '10px',
                  color: option.value === value ? '#58a6ff' : '#e6edf3',
                  background: option.value === value ? 'rgba(88,166,255,0.1)' : 'transparent',
                  cursor: 'pointer',
                }}
                onMouseEnter={(e) => {
                  if ((e.currentTarget as HTMLDivElement).dataset.selected !== 'true') {
                    (e.currentTarget as HTMLDivElement).style.background = 'rgba(48,54,61,0.8)';
                  }
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLDivElement).style.background =
                    option.value === value ? 'rgba(88,166,255,0.1)' : 'transparent';
                }}
                data-selected={option.value === value ? 'true' : undefined}
              >
                {option.label}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

// 可折叠的 ProviderConfigInput 包装（默认收起，点击标题展开）
const ProviderConfigCollapsible: React.FC<{
  providerApiKey: string;
  providerBaseUrl: string;
  defaultBaseUrl: string;
  providerId: string;
  onConfigChange: (config: { apiKey: string; baseUrl: string }) => void;
}> = ({ providerApiKey, providerBaseUrl, defaultBaseUrl, providerId, onConfigChange }) => {
  const [expanded, setExpanded] = useState(!!providerApiKey);

  return (
    <div style={{ marginTop: '4px' }}>
      <div
        onClick={(e) => {
          e.stopPropagation();
          setExpanded(!expanded);
        }}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          cursor: 'pointer',
          padding: '2px 0',
          userSelect: 'none',
        }}
      >
        <span style={{ fontSize: '9px', color: '#8b949e' }}>
          {providerApiKey ? <><EmojiIcon name="🔑" size={10} /> API 已配置</> : <><EmojiIcon name="🔑" size={10} /> API 配置</>}
        </span>
        <span style={{ fontSize: '8px', color: '#484f58' }}>{expanded ? '▲' : '▼'}</span>
      </div>
      {expanded && (
        <div style={{ marginTop: '2px' }}>
          <ProviderConfigInput
            apiKey={providerApiKey}
            baseUrl={providerBaseUrl}
            defaultBaseUrl={defaultBaseUrl}
            providerLabel={providerId}
            onChange={onConfigChange}
          />
        </div>
      )}
    </div>
  );
};

const PromptNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const { updateNodeParams } = useNodeUpdate();

  const params = node?.params || {};
  const mode: PromptMode = params.mode || 'manual';
  const manualPrompt = params.manualPrompt || '';
  const providerId = params.providerId || 'deepseek';
  const isVisionMode = mode === 'image_reverse';
  // 根据模式选择对应的模型列表
  const currentModelOptions = isVisionMode 
    ? (PROMPT_VISION_MODELS[providerId] || []) 
    : (PROMPT_MODEL_OPTIONS[providerId] || []);
  const modelId = params.modelId || currentModelOptions[0]?.value || '';
  const systemPrompt = params.systemPrompt || '';
  const styleKeywords = params.styleKeywords || '';
  // 节点级 API Key / BaseURL 配置（优先 params，回退 localStorage）
  const providerApiKey = params.providerApiKey || '';
  const providerBaseUrl = params.providerBaseUrl || '';
  const defaultBaseUrl = PROVIDER_BASE_URLS[providerId] || '';

  const setParam = (key: string, value: string) => {
    updateNodeParams(props.id, { [key]: value });
  };

  const handleProviderChange = (newProvider: string) => {
    // 切换到新 Provider 时，同时更新 providerId 和 modelId（一次调用避免状态竞争）
    const newModels = isVisionMode 
      ? (PROMPT_VISION_MODELS[newProvider] || []) 
      : (PROMPT_MODEL_OPTIONS[newProvider] || []);
    const updates: Record<string, string> = { providerId: newProvider };
    if (newModels[0]) {
      updates.modelId = newModels[0].value;
    }
    // 自动填充该 Provider 的默认 BaseURL（若用户未手动设置过）
    if (!providerBaseUrl) {
      updates.providerBaseUrl = PROVIDER_BASE_URLS[newProvider] || '';
    }
    updateNodeParams(props.id, updates);
  };

  const handleProviderConfigChange = (config: { apiKey: string; baseUrl: string }) => {
    updateNodeParams(props.id, {
      providerApiKey: config.apiKey,
      providerBaseUrl: config.baseUrl,
    });
    // 持久化到 localStorage（刷新浏览器后自动恢复）
    saveNodeCredentials(props.id, config.apiKey, config.baseUrl);
  };

  // 初始化时从 localStorage 恢复 API Key / BaseURL（刷新后自动填充）
  // 仅在 params 中尚无值时恢复，避免覆盖用户已编辑的内容
  const restoreDoneRef = useRef(false);
  useEffect(() => {
    if (restoreDoneRef.current) return;
    restoreDoneRef.current = true;
    if (providerApiKey || providerBaseUrl) return; // params 里已有值，无需恢复
    const stored = loadNodeCredentials(props.id);
    if (stored && (stored.apiKey || stored.baseUrl)) {
      updateNodeParams(props.id, {
        providerApiKey: stored.apiKey || '',
        providerBaseUrl: stored.baseUrl || '',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // 只执行一次（挂载时）

  const isManual = mode === 'manual';
  // 根据当前模式获取正确的模型选项
  const activeModelOptions = isVisionMode 
    ? (PROMPT_VISION_MODELS[providerId] || []) 
    : (PROMPT_MODEL_OPTIONS[providerId] || []);

  return (
    <div style={{ padding: '4px' }} className="react-flow__node-select">
      <NodeBase
        node={node as any}
        isSelect={props.selected}
        excludeParams={['mode', 'manualPrompt', 'providerId', 'modelId', 'systemPrompt', 'styleKeywords']}
        children={
          <>
            {/* 模式选择 */}
            <div style={{ marginTop: '4px' }}>
              <label style={{ fontSize: '9px', color: '#8b949e', display: 'block', marginBottom: '2px' }}>模式</label>
              <select
                value={mode}
                onChange={(e) => setParam('mode', e.target.value)}
                style={{
                  width: '100%',
                  background: '#0d1117',
                  border: '1px solid #30363d',
                  borderRadius: '4px',
                  padding: '4px 8px',
                  color: '#e6edf3',
                  fontSize: '10px',
                  outline: 'none',
                }}
              >
                {PROMPT_SOURCE_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            {isManual ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
                <label style={{ fontSize: '9px', color: '#8b949e', width: '36px', flexShrink: 0 }}>文本</label>
                <textarea
                  style={{
                    flex: 1,
                    background: '#0d1117',
                    border: '1px solid #30363d',
                    borderRadius: '4px',
                    padding: '4px 8px',
                    color: '#e6edf3',
                    fontSize: '10px',
                    outline: 'none',
                    resize: 'vertical',
                    minHeight: '24px',
                    fontFamily: 'inherit',
                  }}
                  rows={2}
                  placeholder="手动输入提示词"
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setParam('manualPrompt', e.target.value)}
                />
              </div>
            ) : (
              <>
                {/* Provider/Model 选择器（使用 ModelPicker 组件，与图像/视频节点一致） */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '4px' }}>
                  <ModelPicker
                    providerOptions={PROMPT_PROVIDER_OPTIONS}
                    modelOptions={activeModelOptions}
                    provider={providerId}
                    model={modelId}
                    onProviderChange={handleProviderChange}
                    onModelChange={(v) => setParam('modelId', v)}
                  />
                </div>

                {/* 根据模式显示不同输入 */}
                {mode === 'llm_generate' ? (
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '4px', marginTop: '4px' }}>
                    <label style={{ fontSize: '9px', color: '#8b949e', width: '36px', flexShrink: 0, marginTop: '4px' }}>需求</label>
                    <textarea
                      style={{
                        flex: 1,
                        background: '#0d1117',
                        border: '1px solid #30363d',
                        borderRadius: '4px',
                        padding: '4px 8px',
                        color: '#e6edf3',
                        fontSize: '10px',
                        outline: 'none',
                        resize: 'vertical',
                        minHeight: '48px',
                        fontFamily: 'inherit',
                      }}
                      rows={2}
                      placeholder="描述你想要的画面/主题"
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setParam('manualPrompt', e.target.value)}
                    />
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
                    <label style={{ fontSize: '9px', color: '#8b949e', width: '36px', flexShrink: 0 }}>风格</label>
                    <input
                      style={{
                        flex: 1,
                        background: '#0d1117',
                        border: '1px solid #30363d',
                        borderRadius: '4px',
                        padding: '4px 8px',
                        color: '#e6edf3',
                        fontSize: '10px',
                        outline: 'none',
                        cursor: 'text',
                      }}
                      placeholder="photorealistic, high quality"
                      value={styleKeywords}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setParam('styleKeywords', e.target.value)}
                    />
                  </div>
                )}

                <div style={{ fontSize: '8px', color: '#6e7681', lineHeight: '12px', marginTop: '4px' }}>
                  {mode === 'image_reverse'
                    ? '连接参考图输入，大模型反推提示词'
                    : '大模型根据需求自动生成提示词'}
                </div>

                {/* API Key / Base URL 配置（可折叠，默认收起保持紧凑） */}
                <ProviderConfigCollapsible
                  providerApiKey={providerApiKey}
                  providerBaseUrl={providerBaseUrl}
                  defaultBaseUrl={defaultBaseUrl}
                  providerId={providerId}
                  onConfigChange={handleProviderConfigChange}
                />
              </>
            )}
          </>
        }
      />
    </div>
  );
});

PromptNode.displayName = 'PromptNode';

export default PromptNode;
