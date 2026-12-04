import React, { useState, useRef, useEffect } from 'react';

/**
 * 节点内置模型选择器：Provider + Model 两个下拉，统一渲染在节点卡片内部。
 * 支持点击外部关闭、hover 高亮。
 * 滚轮拦截策略：
 *   - 原生 wheel listener 统一 passive: true，绝不 preventDefault（避免控制台警告）
 *   - 画布平移/缩放由 ReactFlow 在 react-flow__pane 上处理，节点内部事件
 *     通过 stopPropagation 阻止冒泡到 pane，即可让画布不受节点内滚轮影响
 */

interface ModelOption {
  value: string;
  label: string;
}

interface ModelPickerProps {
  providerOptions: ModelOption[];
  modelOptions: ModelOption[];
  provider: string;
  model: string;
  onProviderChange: (provider: string) => void;
  onModelChange: (model: string) => void;
}

// 单个下拉
const Dropdown: React.FC<{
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

  // 滚轮拦截：原生 capture + passive:true，只 stopPropagation 让 ReactFlow pane 收不到
  // 绝不 preventDefault，避免 "Unable to preventDefault inside passive event listener"
  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    const handleNative = (e: WheelEvent) => {
      // 让事件无法冒泡到 ReactFlow 的 react-flow__pane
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

export const ModelPicker: React.FC<ModelPickerProps> = ({
  providerOptions,
  modelOptions,
  provider,
  model,
  onProviderChange,
  onModelChange,
}) => {
  return (
    <div style={{ display: 'flex', gap: '4px', marginTop: '6px' }}>
      <Dropdown
        options={providerOptions}
        value={provider}
        onChange={onProviderChange}
        label="Provider"
        placeholder="选择 Provider"
      />
      <Dropdown
        options={modelOptions}
        value={model}
        onChange={onModelChange}
        label="Model"
        placeholder="选择模型"
      />
    </div>
  );
};

export default ModelPicker;
