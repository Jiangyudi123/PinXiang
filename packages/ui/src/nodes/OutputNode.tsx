/**
 * ComfyUI 风格输出节点
 *
 * 除端口外，还内联展示最近一次执行产出的结果：
 * - 图片：data.preview 数组 → 多图横排 <img> 预览
 * - 视频：data.preview 数组 → 多视频 <video controls> 预览
 * - 视频生成中：data.pending === true → 显示"等待生成"动画
 * - 无结果：占位提示「暂无结果，运行工作流后显示」
 * - 上游节点执行出错：红色错误提示
 *
 * data.preview 由 App.tsx 在渲染时注入（基于 GET /api/executions/:id 的
 * nodeResults 与画布连线计算），本组件保持无副作用。
 */

import React, { memo } from 'react';
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';
// 这里只当类型占位用，真实结构由节点自己的 data 决定
type BaseWorkflowNode = any;

export interface OutputPreviewData {
  kind: 'image' | 'video';
  url: string;
  meta?: Record<string, unknown>;
  /** 模型回显：provider 实际调用的模型 */
  echo?: { modelId: string; modelEchoed?: string; echoSource?: string; mock?: boolean } | null;
}

interface OutputNodeData extends BaseWorkflowNode {
  /** 上游所有生成节点的结果（按连线顺序） */
  preview?: OutputPreviewData[] | null;
  /** 上游是否有节点正在执行（视频轮询期间为 true） */
  pending?: boolean;
  error?: string | null;
}

const OutputNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as OutputNodeData;
  const previewList: OutputPreviewData[] = Array.isArray(node.preview) ? node.preview : (node.preview ? [node.preview as unknown as OutputPreviewData] : []);
  const isPending = node.pending === true;
  const error = node.error;

  // 模型回显标签
  const renderModelEcho = (echo?: { modelId: string; modelEchoed?: string; echoSource?: string; mock?: boolean } | null) => {
    if (!echo) return null;
    const isResponse = echo.echoSource === 'response';
    const isMock = Boolean(echo.mock);
    const color = isResponse ? '#3fb950' : isMock ? '#8b949e' : '#58a6ff';
    const text = isMock
      ? `模拟模式 · ${echo.modelEchoed}`
      : isResponse
        ? `实际调用 ${echo.modelEchoed} ✓`
        : `调用 ${echo.modelEchoed || echo.modelId}`;
    return (
      <div
        style={{
          margin: '4px 8px 2px',
          padding: '2px 8px',
          background: 'rgba(22, 27, 34, 0.9)',
          border: `1px solid ${color}33`,
          borderRadius: 4,
          color,
          fontSize: 10,
          lineHeight: 1.3,
          display: 'inline-block',
        }}
        title={
          isResponse
            ? '该模型 ID 来自 provider API 响应（可信回显）'
            : isMock
              ? '当前为模拟模式，未真实调用外部 API'
              : 'provider 响应未回传模型字段，展示请求时使用的模型 ID'
        }
      >
        {text}
      </div>
    );
  };

  // 下载按钮
  const renderDownload = (url: string, kind: 'image' | 'video') => (
    <a
      href={url}
      download
      target="_blank"
      rel="noreferrer"
      title="下载"
      style={{
        position: 'absolute',
        top: 4,
        right: 4,
        width: 24,
        height: 24,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(13, 17, 23, 0.85)',
        border: '1px solid #30363d',
        borderRadius: 4,
        color: '#8b949e',
        fontSize: 12,
        cursor: 'pointer',
        textDecoration: 'none',
        zIndex: 2,
      }}
      onMouseEnter={e => {
        (e.currentTarget as HTMLAnchorElement).style.color = '#58a6ff';
        (e.currentTarget as HTMLAnchorElement).style.borderColor = '#58a6ff';
      }}
      onMouseLeave={e => {
        (e.currentTarget as HTMLAnchorElement).style.color = '#8b949e';
        (e.currentTarget as HTMLAnchorElement).style.borderColor = '#30363d';
      }}
    >
      ⬇
    </a>
  );

  const renderPending = () => (
    <div
      style={{
        margin: '6px 8px',
        padding: '12px 8px',
        background: '#161b22',
        border: '1px solid #30363d',
        borderRadius: 6,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 6,
      }}
    >
      {/* 旋转 spinner */}
      <div
        style={{
          width: 24,
          height: 24,
          border: '2px solid #30363d',
          borderTop: '2px solid #58a6ff',
          borderRadius: '50%',
          animation: 'spin 1s linear infinite',
        }}
      />
      <span style={{ color: '#58a6ff', fontSize: 11 }}>生成中，请稍候…</span>
      <span style={{ color: '#484f58', fontSize: 10 }}>视频生成通常需要 30秒～3分钟</span>
      {/* spinner keyframes 注入（仅首次渲染时） */}
      <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
    </div>
  );

  const renderPreviewList = () => {
    if (error) {
      return (
        <div
          style={{
            margin: '6px 8px',
            padding: '6px 8px',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.5)',
            borderRadius: 6,
            color: '#f85149',
            fontSize: 11,
            lineHeight: 1.5,
            maxHeight: 60,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          执行出错：{error}
        </div>
      );
    }

    if (previewList.length === 0) {
      if (isPending) return renderPending();
      return (
        <div
          style={{
            margin: '6px 8px',
            padding: '10px 8px',
            background: '#161b22',
            border: '1px dashed #30363d',
            borderRadius: 6,
            color: '#484f58',
            fontSize: 11,
            fontStyle: 'italic',
            textAlign: 'center',
          }}
        >
          暂无结果，运行工作流后显示
        </div>
      );
    }

    const single = previewList.length === 1;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {previewList.map((preview, i) => {
          const frame: React.CSSProperties = {
            position: 'relative',
            margin: '2px 8px',
            background: '#0d1117',
            border: '1px solid #30363d',
            borderRadius: 6,
            overflow: 'hidden',
          };

          if (preview.kind === 'video') {
            return (
              <div key={i} style={frame}>
                {renderDownload(preview.url, 'video')}
                {previewList.length > 1 && (
                  <span style={{ position: 'absolute', top: 4, left: 4, fontSize: 9, color: '#8b949e', background: 'rgba(13,17,23,0.8)', padding: '1px 5px', borderRadius: 3, zIndex: 2 }}>
                    #{i + 1}
                  </span>
                )}
                <video
                  src={preview.url}
                  controls
                  muted
                  loop
                  playsInline
                  style={{ display: 'block', width: '100%', maxWidth: single ? 320 : 150, maxHeight: 200, background: '#0d1117' }}
                  title="生成结果视频"
                />
                {renderModelEcho(preview.echo)}
              </div>
            );
          }

          return (
            <div key={i} style={frame}>
              {renderDownload(preview.url, 'image')}
              {previewList.length > 1 && (
                <span style={{ position: 'absolute', top: 4, left: 4, fontSize: 9, color: '#8b949e', background: 'rgba(13,17,23,0.8)', padding: '1px 5px', borderRadius: 3, zIndex: 2 }}>
                  #{i + 1}
                </span>
              )}
              <img
                src={preview.url}
                alt="生成结果图片"
                title="生成结果图片"
                style={{ display: 'block', width: '100%', maxWidth: single ? 320 : 150, maxHeight: 200, objectFit: 'contain', background: '#0d1117' }}
              />
              {renderModelEcho(preview.echo)}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <NodeBase
      node={node}
      isSelect={props.selected}
      className={nodeStyles.outputNode}
    >
      {renderPreviewList()}
    </NodeBase>
  );
});

OutputNode.displayName = 'OutputNode';

export default OutputNode;
