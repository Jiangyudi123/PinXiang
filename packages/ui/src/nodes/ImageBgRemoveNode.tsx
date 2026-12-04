import React, { memo } from 'react';
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';
import ModelPicker from './ModelPicker';
import ModelNodeResult from './ModelNodeResult';
import { useNodeUpdate } from '../context/NodeUpdateContext';
import { getModelOptions } from './model-options';

/**
 * 电商主图·图像抠主体节点（C4）UI
 * 风格与 ImageModelNode 一致：NodeBase 卡片 + Provider/Model 双下拉 + 参数表单 + 结果预览
 * 特点：
 *   - Provider/Model 默认空（"不默认"，执行时未选择直接报错，与后端一致）
 *   - 参数：尺寸下拉 + 去水印/拆宫格两个开关
 *   - Model 下拉随 Provider 动态联动（抠图/生图共用 image_gen 模型表，与 BatchImageNode 一致）
 */

const IMAGE_PROVIDER_OPTIONS = [
  { value: '', label: '（请选择，不默认）' },
  { value: 'agnes', label: 'Agnes' },
  { value: 'openai', label: 'GPT Image' },
  { value: 'qwen_image', label: 'Qwen 图像' },
  { value: 'flux', label: 'FLUX' },
  { value: 'seedream', label: '火山方舟 Seedream' },
  { value: 'localmock', label: 'Local Mock' },
];

// Model 下拉按当前 provider 动态取（抠图/生图共用 image_gen 出图模型表）
const getModelOptionsForProvider = (provider: string) => getModelOptions(provider, 'image_gen');

const SIZE_OPTIONS = [
  { value: '1024x1024', label: '1024x1024' },
  { value: '800x800', label: '800x800' },
];

const switchStyle: React.CSSProperties = {
  width: 14, height: 14, cursor: 'pointer', accentColor: '#58a6ff',
};

const ImageBgRemoveNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const { updateNodeParams } = useNodeUpdate();
  const provider = params?.providerId ?? '';
  const modelId = params?.modelId ?? '';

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
    // updateNodeParams 只收 Record<string,string>，boolean 以字符串传递，后端按 param 定义解析
    updateNodeParams(props.id, { [key]: String(checked) });
  };

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node as any}
        isSelect={props.selected}
        className={nodeStyles.imageModelNode}
        // 参数由本组件渲染，NodeBase 不再重复渲染
        excludeParams={Object.keys(params)}
      >
        {/* Provider / Model 双下拉（与 ImageModelNode 同款 ModelPicker） */}
        <ModelPicker
          providerOptions={IMAGE_PROVIDER_OPTIONS}
          modelOptions={getModelOptionsForProvider(provider)}
          provider={provider}
          model={modelId}
          onProviderChange={handleProviderChange}
          onModelChange={handleModelChange}
        />

        {/* 参数区 */}
        <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
            <span style={{ width: 48, flexShrink: 0, color: '#8b949e', fontSize: 9 }}>尺寸</span>
            <select
              style={{
                flex: 1, minWidth: 0, border: '1px solid #30363d', borderRadius: 3,
                padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
              }}
              value={params.size ?? '1024x1024'}
              onChange={(e) => handleSizeChange(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {SIZE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 9 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 3, color: '#8b949e' }}>
              <input
                type="checkbox"
                style={switchStyle}
                checked={String(params.removeWatermark ?? true) !== 'false'}
                onChange={(e) => handleToggle('removeWatermark', e.target.checked)}
                onClick={(e) => e.stopPropagation()}
              />
              去原平台水印
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 3, color: '#8b949e' }}>
              <input
                type="checkbox"
                style={switchStyle}
                checked={String(params.removeGrid ?? true) !== 'false'}
                onChange={(e) => handleToggle('removeGrid', e.target.checked)}
                onClick={(e) => e.stopPropagation()}
              />
              拆分多宫格
            </label>
          </div>

          {/* 提示（与后端报错口径一致） */}
          {!provider && !modelId && (
            <div style={{ fontSize: 9, color: '#d29922' }}>
              ⚠ 未选择 Provider/模型，执行时将报错（不默认 agnes）
            </div>
          )}
        </div>

        {/* 节点自身结果预览 */}
        <ModelNodeResult selfResult={node?.selfResult ?? null} execution={node?.execution ?? null} />
      </NodeBase>
    </div>
  );
});

ImageBgRemoveNode.displayName = 'ImageBgRemoveNode';

export default ImageBgRemoveNode;
