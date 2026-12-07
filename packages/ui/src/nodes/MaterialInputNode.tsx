/**
 * ComfyUI 风格输入节点 - 支持粘贴图片
 * 保留独立虚线框设计；在两侧渲染标准 Handle 以支持连线
 */

import React, { memo, useRef, useState, useEffect } from 'react';
import { NodeProps, useReactFlow, Handle, Position } from 'reactflow';
// 这里只当类型占位用，真实结构由节点自己的 data 决定
type BaseWorkflowNode = any;

interface MaterialInputData extends BaseWorkflowNode {
  imageData?: string;
  imageWidth?: number;
  imageHeight?: number;
}

// 端口颜色（与 NodeBase 保持一致）
const PORT_COLORS: Record<string, string> = {
  TEXT: '#58a6ff',
  IMAGE: '#3fb950',
  VIDEO: '#f778ba',
  MODEL_CONFIG: '#bc8cff',
  PROMPT: '#d29922',
  PARAMS: '#8b949e',
  TASK_ID: '#f0883e',
  RESULT: '#e6edf3',
};

const InputHandle: React.FC<{ nodeId: string; portId: string }> = ({ nodeId, portId }) => (
  <Handle
    type="target"
    position={Position.Left}
    id={`${nodeId}-in-${portId}`}
    data-port-id={portId}
    data-id={`${nodeId}-in-${portId}`}
    style={{
      left: -16,
      top: '50%',
      width: 12,
      height: 12,
      borderRadius: '50%',
      background: PORT_COLORS.TEXT,
      borderColor: '#0d1117',
      border: '2px solid #0d1117',
      boxShadow: `0 0 6px ${PORT_COLORS.TEXT}88`,
      zIndex: 30,
    }}
    title={`素材 URL (TEXT)`}
  />
);

const OutputHandle: React.FC<{ nodeId: string; portId: string; color?: string }> =
  ({ nodeId, portId, color }) => (
    <Handle
      type="source"
      position={Position.Right}
      id={`${nodeId}-out-${portId}`}
      data-port-id={portId}
      data-id={`${nodeId}-out-${portId}`}
      style={{
        right: -16,
        top: '50%',
        width: 12,
        height: 12,
        borderRadius: '50%',
        background: color || PORT_COLORS.RESULT,
        borderColor: '#0d1117',
        border: '2px solid #0d1117',
        boxShadow: `0 0 6px ${(color || PORT_COLORS.RESULT)}88`,
        zIndex: 30,
      }}
      title={`素材数据 (RESULT)`}
    />
  );

const MaterialInputNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as MaterialInputData;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [imageData, setImageData] = useState<string | undefined>(node.imageData);
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const { setNodes } = useReactFlow();

  // 同步 imageData
  useEffect(() => {
    if (node.imageData !== imageData) {
      setImageData(node.imageData);
    }
  }, [node.imageData]);

  // 加载图片并获取尺寸
  useEffect(() => {
    if (imageData) {
      const img = new Image();
      img.onload = () => {
        setImageSize({ width: img.naturalWidth, height: img.naturalHeight });
      };
      img.src = imageData;
    } else {
      setImageSize(null);
    }
  }, [imageData]);

  // 处理粘贴
  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        e.preventDefault();
        const file = items[i].getAsFile();
        if (file) {
          readImageAsDataUrl(file).then((dataUrl) => {
            setImageData(dataUrl);
            setNodes((nds) =>
              nds.map((n) =>
                n.id === props.id
                  // 同步 params.materialUrl：画布预览（imageData）= 执行参数（materialUrl），
                  // 保证"贴哪张就执行哪张"，不再残留旧 asset URL
                  ? { ...n, data: { ...n.data, imageData: dataUrl, params: { ...(n.data as any).params, materialUrl: dataUrl } } }
                  : n
              )
            );
          }).catch(() => { /* 读失败就忽略，用户可以重选 */ });
        }
        break;
      }
    }
  };

  // 处理文件选择
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      readImageAsDataUrl(file).then((dataUrl) => {
        setImageData(dataUrl);
        setNodes((nds) =>
          nds.map((n) =>
            n.id === props.id
              ? { ...n, data: { ...n.data, imageData: dataUrl, params: { ...(n.data as any).params, materialUrl: dataUrl } } }
              : n
          )
        );
      }).catch(() => { /* 读失败就忽略 */ });
    }
  };

  // 清除图片
  const handleClear = () => {
    setImageData(undefined);
    setNodes((nds) =>
      nds.map((n) =>
        n.id === props.id
          ? { ...n, data: { ...n.data, imageData: undefined, params: { ...(n.data as any).params, materialUrl: undefined } } }
          : n
      )
    );
  };

  // 点击空白区域触发文件选择
  const handleClick = () => {
    if (!imageData) {
      fileInputRef.current?.click();
    }
  };

  const borderColor = props.selected ? '#58a6ff' : '#30363d';
  const borderWidth = props.selected ? 2 : 1;

  // 如果没有图片，显示占位符
  if (!imageData) {
    return (
      <div
        className="react-flow__node"
        ref={containerRef}
        style={{
          width: 220,
          minHeight: 120,
          border: `${borderWidth}px dashed ${borderColor}`,
          borderRadius: 8,
          background: '#1a1a1a',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          transition: 'border-color 0.2s',
          position: 'relative',
          padding: '8px',
        }}
        onClick={handleClick}
        onPaste={handlePaste}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLDivElement).style.borderColor = '#58a6ff';
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLDivElement).style.borderColor = borderColor;
        }}
      >
        <div style={{ fontSize: 32, marginBottom: 8 }}>🖼️</div>
        <div style={{ fontSize: 12, color: '#8b949e' }}>点击或粘贴图片</div>
        <div style={{ fontSize: 10, color: '#484f58', marginTop: 4 }}>支持 PNG, JPG, GIF</div>

        {/* 输入句柄 */}
        <InputHandle nodeId={props.id} portId="url" />

        {/* 输出句柄：单点承接下游 */}
        <OutputHandle nodeId={props.id} portId="material" />

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
      </div>
    );
  }

  // 有图片时显示图片
  return (
    <div
      className="react-flow__node"
      ref={containerRef}
      style={{
        width: imageSize ? Math.max(220, imageSize.width + 20) : 220,
        minHeight: imageSize ? Math.max(120, imageSize.height + 60) : 120,
        border: `${borderWidth}px solid ${borderColor}`,
        borderRadius: 6,
        background: '#1a1a1a',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* 输入句柄 */}
      <InputHandle nodeId={props.id} portId="url" />

      {/* 图片预览区 */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 8,
          overflow: 'hidden',
          cursor: 'pointer',
        }}
        onClick={handleClick}
        onPaste={handlePaste}
      >
        <img
          src={imageData}
          alt="素材"
          style={{
            maxWidth: '100%',
            maxHeight: 300,
            objectFit: 'contain',
            borderRadius: 4,
          }}
        />
      </div>

      {/* 底部信息栏 */}
      <div
        style={{
          padding: '4px 8px',
          background: '#252525',
          borderBottom: '1px solid #2a2a2a',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 10,
          color: '#8b949e',
        }}
      >
        <span>
          {imageSize ? `${imageSize.width} × ${imageSize.height}` : ''}
        </span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleClear();
            }}
            style={{
              background: 'transparent',
              border: '1px solid #30363d',
              borderRadius: 3,
              padding: '1px 6px',
              color: '#8b949e',
              cursor: 'pointer',
              fontSize: 9,
            }}
          >
            清除
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            style={{
              background: 'transparent',
              border: '1px solid #30363d',
              borderRadius: 3,
              padding: '1px 6px',
              color: '#8b949e',
              cursor: 'pointer',
              fontSize: 9,
            }}
          >
            更换
          </button>
        </div>
      </div>

      {/* 输出句柄：单点承接下游 */}
      <OutputHandle nodeId={props.id} portId="material" />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />
    </div>
  );
});

MaterialInputNode.displayName = 'MaterialInputNode';


/**
 * 本地图片读成 dataURL 前先压一道。
 * 原因：素材会以 base64 直接写进工作流参数，原图动辄 2-10MB，
 * 既撑大数据库也容易撞服务端请求体上限。压到长边 1600、JPEG 0.85 后
 * 电商主图通常只有 200-400KB，肉眼几乎看不出差别。
 * 视频/非图片原样读出。
 */
const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.85;

function readRawDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function readImageAsDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) return readRawDataUrl(file);
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("图片解码失败"));
      el.src = objectUrl;
    });
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    // 不超大且本身不肥，就不重编码，避免无谓的画质损失
    if (scale === 1 && file.size <= 400 * 1024) return await readRawDataUrl(file);

    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return readRawDataUrl(file);
    ctx.drawImage(img, 0, 0, w, h);
    // PNG 可能带透明通道，保持 PNG；其余走 JPEG 换体积
    const outType = file.type === "image/png" ? "image/png" : "image/jpeg";
    return canvas.toDataURL(outType, outType === "image/jpeg" ? JPEG_QUALITY : undefined);
  } catch {
    return readRawDataUrl(file);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default MaterialInputNode;
