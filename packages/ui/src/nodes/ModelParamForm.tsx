import React, { memo } from 'react';
import type { ParamSchema } from 'pinxiang-core';

/**
 * 通用模型参数表单 — 根据 ModelDefinition.paramSchema 动态渲染
 * 用于图像/视频模型节点内嵌参数（比例、数量、清晰度、帧率、时长等）
 *
 * 参数变更直接写回节点 params（随工作流序列化），执行时透传给 API
 */

interface ModelParamFormProps {
  schema: ParamSchema[];
  params: Record<string, unknown>;
  onParamChange: (key: string, value: string | number | boolean) => void;
}

const ModelParamForm: React.FC<ModelParamFormProps> = memo(({ schema, params, onParamChange }) => {
  if (!schema || schema.length === 0) return null;

  return (
    <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: 3 }}>
      {schema.map((p) => {
        const value = params?.[p.key] ?? p.default;

        if (p.type === 'select' && p.options) {
          return (
            <div key={p.key} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
              <span style={{
                width: 48, flexShrink: 0, color: '#8b949e', fontSize: 9,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {p.label}
              </span>
              <select
                style={{
                  flex: 1, minWidth: 0, border: '1px solid #30363d', borderRadius: 3,
                  padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
                }}
                value={String(value ?? p.default)}
                onChange={(e) => {
                  e.stopPropagation();
                  onParamChange(p.key, e.target.value);
                }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
              >
                {p.options.map((o) => (
                  <option key={String(o.value)} value={String(o.value)}>{o.label}</option>
                ))}
              </select>
            </div>
          );
        }

        if (p.type === 'number' || p.type === 'range') {
          return (
            <div key={p.key} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
              <span style={{ width: 48, flexShrink: 0, color: '#8b949e', fontSize: 9, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.label}</span>
              <input
                type="number"
                style={{
                  flex: 1, minWidth: 0, border: '1px solid #30363d', borderRadius: 3,
                  padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
                }}
                value={Number(value ?? p.default)}
                min={p.min}
                max={p.max}
                step={p.step}
                onChange={(e) => {
                  e.stopPropagation();
                  let v = Number(e.target.value);
                  if (Number.isNaN(v)) v = p.min ?? 0;
                  if (p.min !== undefined) v = Math.max(p.min, v);
                  if (p.max !== undefined) v = Math.min(p.max, v);
                  onParamChange(p.key, v);
                }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
              />
            </div>
          );
        }

        if (p.type === 'boolean') {
          return (
            <div key={p.key} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
              <span style={{ width: 48, flexShrink: 0, color: '#8b949e', fontSize: 9 }}>{p.label}</span>
              <input
                type="checkbox"
                style={{ width: 12, height: 12, cursor: 'pointer' }}
                checked={Boolean(value ?? p.default)}
                onChange={(e) => {
                  e.stopPropagation();
                  onParamChange(p.key, e.target.checked);
                }}
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          );
        }

        // string（如负向提示词）
        return (
          <div key={p.key} style={{ fontSize: 10 }}>
            <div style={{ color: '#8b949e', fontSize: 9, marginBottom: 1 }}>{p.label}</div>
            <input
              type="text"
              style={{
                width: '100%', boxSizing: 'border-box', border: '1px solid #30363d', borderRadius: 3,
                padding: '2px 4px', background: '#0d0d0d', color: '#e6edf3', fontSize: 10, outline: 'none',
              }}
              value={String(value ?? p.default ?? '')}
              placeholder={p.description || ''}
              onChange={(e) => {
                e.stopPropagation();
                onParamChange(p.key, e.target.value);
              }}
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        );
      })}
    </div>
  );
});

ModelParamForm.displayName = 'ModelParamForm';
export default ModelParamForm;
