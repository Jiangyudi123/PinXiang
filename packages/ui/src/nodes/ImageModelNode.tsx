import React, { memo, useEffect, useState } from 'react';
import { EmojiIcon } from "../components/Icon.tsx";
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';
import ModelPicker from './ModelPicker';
import ModelParamForm from './ModelParamForm';
import ProviderConfigInput from '../components/ProviderConfigInput';
// 这里只当类型占位用，真实结构由节点自己的 data 决定
type BaseWorkflowNode = any;
import { useNodeUpdate } from '../context/NodeUpdateContext';
import { useProviderKeys } from '../context/ProviderKeyContext';
import { saveNodeCredentials, loadNodeCredentials } from '../context/NodeCredentials';

import {
  AGNES_MODELS,
  QWEN_IMAGE_MODELS,
  GPT_IMAGE_MODELS,
  FLUX_MODELS,
} from 'pinxiang-core';
import type { ModelDefinition } from 'pinxiang-core';

import { PROVIDER_BASE_URLS } from './prompt-models';
import ModelNodeResult from './ModelNodeResult';

// 图像 Provider 选项（从 core 模型注册表派生，保持模型名/ID 与后端一致）
// 只取图像类型模型，最新在前
const AGNES_IMAGES = AGNES_MODELS.filter(m => m.type === 'image');
const PROVIDER_MODELS: Record<string, Array<{ modelId: string; name: string; zhName?: string }>> = {
  agnes: AGNES_IMAGES,
  qwen_image: QWEN_IMAGE_MODELS,
  flux: FLUX_MODELS,
  openai: GPT_IMAGE_MODELS,
};

const IMAGE_PROVIDER_OPTIONS = [
  { value: 'agnes', label: 'Agnes' },
  { value: 'qwen_image', label: 'Qwen 图像' },
  { value: 'flux', label: 'FLUX' },
  { value: 'openai', label: 'GPT Image' },
];

// 各 Provider 对应的模型选项（label = 中文名 + 原英文名，括号内为原 modelId）
const IMAGE_MODEL_OPTIONS: Record<string, Array<{ value: string; label: string }>> = {
  agnes: (PROVIDER_MODELS.agnes || []).map(m => ({ value: m.modelId, label: m.zhName ? `${m.zhName} (${m.name})` : m.name })),
  qwen_image: (PROVIDER_MODELS.qwen_image || []).map(m => ({ value: m.modelId, label: m.zhName ? `${m.zhName} (${m.name})` : m.name })),
  flux: (PROVIDER_MODELS.flux || []).map(m => ({ value: m.modelId, label: m.zhName ? `${m.zhName} (${m.name})` : m.name })),
  openai: (PROVIDER_MODELS.openai || []).map(m => ({ value: m.modelId, label: m.zhName ? `${m.zhName} (${m.name})` : m.name })),
};

// 图像模型注册表（用于查 paramSchema 动态渲染参数表单）
const ALL_IMAGE_MODELS: ModelDefinition[] = [
  ...(AGNES_MODELS.filter(m => m.type === 'image')),
  ...QWEN_IMAGE_MODELS,
  ...FLUX_MODELS,
  ...GPT_IMAGE_MODELS,
];

// 根据当前选中模型查找 paramSchema
function getModelParamSchema(modelId: string) {
  const model = ALL_IMAGE_MODELS.find(m => m.modelId === modelId);
  return model?.paramSchema || [];
}

const ImageModelNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const provider = params?.providerId || 'agnes';
  const modelId = params?.modelId || 'agnes-image-2.1-flash';
  const selfResult: any = node?.selfResult ?? null;
  const execution: any = node?.execution ?? null;
  const { updateNodeParams } = useNodeUpdate();
  const { getProviderKey, setProviderKey } = useProviderKeys();

  const models = IMAGE_MODEL_OPTIONS[provider] || [];
  const providerKey = getProviderKey(provider);
  const defaultBaseUrl = PROVIDER_BASE_URLS[provider] || '';
  const apiKey = providerKey.apiKey;
  const baseUrl = providerKey.baseUrl || defaultBaseUrl;

  // 可折叠的 API 配置
  const [apiExpanded, setApiExpanded] = useState(!!apiKey);

  // 校验：当前 modelId 可能因 provider 切换或模型列表更新而失效，自动纠正为该 provider 下的首个模型
  useEffect(() => {
    if (models.length > 0 && !models.some(m => m.value === modelId)) {
      updateNodeParams(props.id, { modelId: models[0].value });
    }
  }, [provider, models.length, modelId, props.id, updateNodeParams]);

  const handleProviderChange = (newProvider: string) => {
    const firstModel = IMAGE_MODEL_OPTIONS[newProvider]?.[0];
    const updates: Record<string, string> = { providerId: newProvider };
    if (firstModel) {
      updates.modelId = firstModel.value;
    }
    // 自动填充该 Provider 的默认 BaseURL（若用户未手动设置过）
    if (!baseUrl) {
      updates.providerBaseUrl = PROVIDER_BASE_URLS[newProvider] || '';
    }
    updateNodeParams(props.id, updates);
  };

  const handleModelChange = (newModelId: string) => {
    updateNodeParams(props.id, { modelId: newModelId });
  };

  const handleProviderConfigChange = (config: { apiKey: string; baseUrl: string }) => {
    updateNodeParams(props.id, {
      providerApiKey: config.apiKey,
      providerBaseUrl: config.baseUrl,
    });
    // 持久化到 localStorage（刷新不丢失）
    saveNodeCredentials(props.id, config.apiKey, config.baseUrl);
    // 同时同步到全局 context（用于工作流执行）
    setProviderKey(provider, config.apiKey, config.baseUrl || defaultBaseUrl);
  };

  // 初始化时从 localStorage 恢复 API Key（刷新后自动填充）
  const restoreDoneRef = React.useRef(false);
  useEffect(() => {
    if (restoreDoneRef.current) return;
    restoreDoneRef.current = true;
    // 若 params 已有值则跳过（用户之前已填过）
    if (params.providerApiKey || params.providerBaseUrl) return;
    const stored = loadNodeCredentials(props.id);
    if (stored && (stored.apiKey || stored.baseUrl)) {
      // 写回节点 params，保证执行路径（序列化到后端）能读到
      updateNodeParams(props.id, {
        providerApiKey: stored.apiKey || '',
        providerBaseUrl: stored.baseUrl || '',
      });
      // 同时同步到全局 context（用于工作流执行）
      setProviderKey(provider, stored.apiKey || '', stored.baseUrl || defaultBaseUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // 只在组件挂载时执行一次

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node as BaseWorkflowNode}
        isSelect={props.selected}
        className={nodeStyles.imageModelNode}
        // 参数表单由 ModelParamForm（paramSchema）统一渲染，
        // NodeBase 不再渲染原生参数输入，避免重复的"比例/分辨率"下拉
        excludeParams={Object.keys(params)}
      >
        {/* Provider/Model 选择器内嵌在节点卡片内部（参数区域下方） */}
        <ModelPicker
          providerOptions={IMAGE_PROVIDER_OPTIONS}
          modelOptions={models}
          provider={provider}
          model={modelId}
          onProviderChange={handleProviderChange}
          onModelChange={handleModelChange}
        />

        {/* 动态参数表单：根据当前选中模型的 paramSchema 渲染 */}
        <ModelParamForm
          schema={getModelParamSchema(modelId)}
          params={params}
          onParamChange={(key, value) => updateNodeParams(props.id, { [key]: value } as any)}
        />

        {/* API Key / Base URL 配置（可折叠，默认收起保持紧凑） */}
        <div style={{ marginTop: '4px' }}>
          <div
            onClick={(e) => {
              e.stopPropagation();
              setApiExpanded(!apiExpanded);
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
              {apiKey ? <><EmojiIcon name="🔑" size={10} /> API 已配置</> : <><EmojiIcon name="🔑" size={10} /> API 配置</>}
            </span>
            <span style={{ fontSize: '8px', color: '#484f58' }}>{apiExpanded ? '▲' : '▼'}</span>
          </div>
          {apiExpanded && (
            <div style={{ marginTop: '2px' }}>
              <ProviderConfigInput
                apiKey={apiKey}
                baseUrl={baseUrl}
                defaultBaseUrl={defaultBaseUrl}
                providerLabel={provider}
                onChange={handleProviderConfigChange}
              />
            </div>
          )}
        </div>

        {/* 节点自身结果预览 + 模型回显 */}
        <ModelNodeResult selfResult={selfResult} execution={execution} />
      </NodeBase>
    </div>
  );
});

ImageModelNode.displayName = 'ImageModelNode';

export default ImageModelNode;
