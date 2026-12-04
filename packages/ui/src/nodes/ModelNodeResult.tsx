/**
 * 生成节点（image_model / video_model）自身结果预览 + 模型回显标签
 * data.selfResult / data.execution 由 App.tsx 注入。
 */
import React from 'react';

function ModelNodeResult({ selfResult, execution }: { selfResult: any; execution?: any }) {
  if (!selfResult?.value?.url) {
    if (execution?.status === 'running') {
      return (
        <div style={{ marginTop: 4, margin: '4px 8px', padding: '6px 8px', background: '#161b22', border: '1px solid #30363d', borderRadius: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 12, height: 12, border: '2px solid #30363d', borderTop: '2px solid #58a6ff', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
            <span style={{ fontSize: 10, color: '#58a6ff' }}>生成中…</span>
          </div>
          <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
        </div>
      );
    }
    if (execution?.status === 'error') {
      return (
        <div style={{ marginTop: 4, margin: '4px 8px', padding: '6px 8px', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', borderRadius: 6, fontSize: 10, color: '#f85149' }}>
          执行失败
        </div>
      );
    }
    return null;
  }

  const meta = selfResult.metadata || {};
  const url: string = selfResult.value.url;
  const isVideo = /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url);
  const echo: { modelId: string; modelEchoed?: string; echoSource?: string; mock?: boolean } | null =
    meta.modelEchoed
      ? { modelId: String(meta.modelId || ''), modelEchoed: String(meta.modelEchoed), echoSource: String(meta.echoSource || ''), mock: Boolean(meta.mock) }
      : null;

  const color = echo?.mock ? '#8b949e' : echo?.echoSource === 'response' ? '#3fb950' : '#58a6ff';
  const text = echo
    ? echo.mock
      ? `模拟模式 · ${echo.modelEchoed}`
      : echo.echoSource === 'response'
        ? `实际调用 ${echo.modelEchoed} ✓`
        : `调用 ${echo.modelEchoed || echo.modelId}`
    : null;

  return (
    <div style={{ position: 'relative', marginTop: 4, margin: '4px 8px' }}>
      <a
        href={url}
        download
        target="_blank"
        rel="noreferrer"
        title="下载"
        style={{
          position: 'absolute', top: 2, right: 2, width: 20, height: 20, display: 'flex',
          alignItems: 'center', justifyContent: 'center', background: 'rgba(13,17,23,0.85)',
          border: '1px solid #30363d', borderRadius: 4, color: '#8b949e', fontSize: 10,
          cursor: 'pointer', zIndex: 2, textDecoration: 'none',
        }}
      >
        ⬇
      </a>
      {isVideo ? (
        <video src={url} controls muted playsInline style={{ display: 'block', width: '100%', maxWidth: 200, maxHeight: 120, background: '#0d1117', borderRadius: 4 }} />
      ) : (
        <img src={url} alt="生成结果" style={{ display: 'block', width: '100%', maxWidth: 200, maxHeight: 120, objectFit: 'contain', background: '#0d1117', borderRadius: 4 }} />
      )}
      {text && (
        <div
          style={{ marginTop: 3, fontSize: 9, color, lineHeight: 1.3 }}
          title={echo?.echoSource === 'response' ? '该模型 ID 来自 provider API 响应（可信回显）' : 'provider 未回传模型字段，展示请求时使用的模型 ID'}
        >
          {text}
        </div>
      )}
    </div>
  );
}

export default ModelNodeResult;
