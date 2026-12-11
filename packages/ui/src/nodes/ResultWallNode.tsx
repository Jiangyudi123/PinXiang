import React, { memo, useState, useEffect } from 'react';
import { createPortal as createPortalRaw } from 'react-dom';
// React 的类型声明在弹层返回值上和本地版本有冲突，运行时没问题，这里绕一下
const createPortal = createPortalRaw as any;
import { NodeProps } from 'reactflow';
import NodeBase, { nodeStyles } from './NodeBase';

/**
 * 结果墙节点 UI（方案 B · 结果墙）
 * 替代 15 个独立输出节点：把上游"图像批量生成"的结果集排成 3×5 格子。
 *   - 按槽位排好（0..N-1），每张标注槽位号
 *   - 点哪张 → 弹窗放大看哪张
 *   - 想保存哪张 → 单张 ⬇ 下载
 *   - P3.1: 打包下载（zip 按平台顺序排好，文件名带槽位号）
 *   - 失败格红框 + ✕
 * 风格与现有 NodeBase 卡片一致（深色 + 圆角 + 1px 边框）
 */

interface WallImage {
  slot: number;
  prompt: string;
  url: string;
  status: string;
  name?: string;
  // 多 SKU 模式：该张图属于哪个 SKU（结果墙按 SKU 分区展示）
  skuName?: string;
  // P5: 本地缓存缩略图（结果墙小格子用，比原图加载快 10 倍以上）
  thumbUrl?: string;
  // P5: 原远程 URL（lightbox 放大用；有本地缓存时 url 已指向本地）
  originalUrl?: string;
  // P1.2 一致性校验标记
  drift?: boolean;
  consistency?: { confidence?: number; retried?: boolean; reason?: string; checked?: boolean };
  // P4.2 图上语言校验标记
  language?: { target?: string; detected?: string; match?: boolean; checked?: boolean; reason?: string };
  // 阶段 1·失败原因（大白话）：上游 BatchImageNode 透传的 error 字段，失败格直接显示
  error?: string;
}

/** 结果墙图片 URL 解析：
 *  - /generated/... 相对路径（api-server 本地缓存）→ 补 4000 端口前缀（5173 开发模式跨端口）
 *  - http(s):// 完整 URL（Agnes 云端 CDN）→ 直接用
 *  - data: URI → 直接用
 */
function resolveImageUrl(u: string): string {
  if (!u) return '';
  if (u.startsWith('/generated/')) {
    const base = ((import.meta.env as any).VITE_API_URL || window.location.origin.replace(/:\d+$/, ':4000')) as string;
    return `${base.replace(/\/$/, '')}${u}`;
  }
  return u;
}
/** 结果墙格子用的小图：有 thumbUrl 用缩略图，否则用 url */
function thumbOf(s: WallImage): string {
  return resolveImageUrl(s.thumbUrl || s.url || '');
}
/** lightbox 放大用原图：优先本地全尺寸，无本地缓存时退回云端原图 */
function fullOf(s: WallImage): string {
  return resolveImageUrl(s.url || s.thumbUrl || '');
}
/** 本地缩略图 404 时回退链：本地 thumb → 本地 full → 远程原图（保证预览永不消失） */
function fallbackChain(s: WallImage): string[] {
  // 已本地化：url=本地 /generated，originalUrl=远程 CDN 备份
  // 未本地化：url=远程 CDN，无 originalUrl
  const resolvedUrl = s.url ? resolveImageUrl(s.url) : '';
  const resolvedThumb = s.thumbUrl ? resolveImageUrl(s.thumbUrl) : '';
  const resolvedOrig = s.originalUrl ? resolveImageUrl(s.originalUrl) : '';
  const chain: string[] = [];
  // 1) 首选本地缩略图
  if (resolvedThumb && resolvedThumb !== resolvedUrl) chain.push(resolvedThumb);
  // 2) 本地/主 url
  if (resolvedUrl && !chain.includes(resolvedUrl)) chain.push(resolvedUrl);
  // 3) 远程原图兜底
  if (resolvedOrig && !chain.includes(resolvedOrig)) chain.push(resolvedOrig);
  return chain;
}

/** 阶段 1·失败报告：导出 CSV（商品链接/标题/状态/失败原因/耗时），卖家拿到就知道哪几个挂了、为什么挂 */
function downloadFailureReport(slots: WallImage[], platform: string) {
  const headers = ['槽位', 'SKU', '状态', '失败原因（大白话）', '提示词'];
  const rows = slots
    .filter(s => s.status === 'failed' || s.error)
    .map(s => [
      String(s.slot + 1),
      s.skuName || '',
      s.status === 'failed' ? '失败' : (s.url ? '成功' : '未出图'),
      s.error ? s.error.replace(/[",]/g, ' ') : '',
      (s.prompt || '').replace(/[",]/g, ' '),
    ]);
  if (rows.length === 0) {
    // 没有失败也导一份全量（含成功标记），方便卖家核对
    rows.push(['-', platform || '', '全部成功', '', '']);
  }
  const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${c}"`).join(','))].join('\n');
  // UTF-8 BOM 让 Excel 正确识别中文
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `失败报告_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** P3.1 打包下载 */
async function downloadZip(executionId: string, nodeId: string) {
  const apiUrl = ((import.meta.env as any).VITE_API_URL || window.location.origin.replace(/:\d+$/, ':4000')) as string;
  const resp = await fetch(`${apiUrl}/api/executions/${executionId}/zip?nodeId=${encodeURIComponent(nodeId)}`);
  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    throw new Error(errBody.slice(0, 200) || `HTTP ${resp.status}`);
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  a.download = `batch_${dateStr}_${nodeId}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** P3.2 单张重试：调 /retry-image 只重跑该 slot，其余保留旧图 */
async function retrySlot(executionId: string, batchNodeId: string, slot: number) {
  const apiUrl = ((import.meta.env as any).VITE_API_URL || window.location.origin) as string;
  const resp = await fetch(`${apiUrl}/api/executions/${executionId}/retry-image`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nodeId: batchNodeId, slots: [slot], reason: 'manual' }),
  });
  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    throw new Error(errBody.slice(0, 200) || `HTTP ${resp.status}`);
  }
  return resp.json();
}

/** P3 风控水印：给图片叠加半透明文字水印（纯客户端 Canvas，不调后端）
 *  - watermark 参数来自节点 params（用户在节点侧开启）
 *  - 下载时先经过 canvas 处理，再加 download 属性
 */
function applyWatermarkToUrl(url: string, watermark: string): Promise<string> {
  if (!watermark) return Promise.resolve(url);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        // 水印文字：右下角，半透明白色，字体大小按图片宽度自适应
        const fontSize = Math.max(16, Math.floor(img.naturalWidth / 20));
        ctx.font = `bold ${fontSize}px sans-serif`;
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        // 多层阴影增强可读性
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetX = 2;
        ctx.shadowOffsetY = 2;
        ctx.fillText(watermark, img.naturalWidth - 20, img.naturalHeight - 15);
        resolve(canvas.toDataURL('image/jpeg', 0.92));
      } catch (e) {
        // CORS 或跨域失败 → 退回到原始 URL
        console.warn('[ResultWallNode] watermark overlay failed, using original:', e);
        resolve(url);
      }
    };
    img.onerror = () => resolve(url); // 原图加载失败也退回
    img.src = url;
  });
}

const ResultWallNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as any;
  const params = node?.params || {};
  const [lightbox, setLightbox] = useState<number | null>(null); // 放大看哪张（slot）
  // ④ 修复：lightbox 加缩放比例 state（滚轮/按钮缩放，100%~400%）
  const [zoom, setZoom] = useState(1);
  const [zipStatus, setZipStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [zipError, setZipError] = useState('');
  // P3.2 单张重试状态：slot → 'idle' | 'loading' | 'error'
  const [retryingSlots, setRetryingSlots] = useState<Record<number, 'idle' | 'loading' | 'error'>>({});
  const [retryError, setRetryError] = useState<Record<number, string>>({});
  // P3 风控水印：是否叠加、水印文字
  const [applyWatermark, setApplyWatermark] = useState(Boolean(params.applyWatermark));
  const [watermarkText, setWatermarkText] = useState(String(params.watermarkText || 'AI生成'));

  const batchNodeId: string | undefined = node?.batchNodeId;
  const executionId: string | undefined = node?.lastExecutionId || node?.selfResult?.metadata?.executionId || node?.params?.executionId;
  // 失败就清空（用户要求）：当 App.tsx 本次执行失败时注入的 selfResult.metadata.executionFailed=true
  // 结果墙读到此标记 → rawSlots/upstreamMeta 全走清空路径，不残留任何旧图
  const execFailed: boolean = node?.selfResult?.metadata?.executionFailed === true;
  // ① 修复：结果墙"未质检"灰标——自拉上游 batch_image 的 metadata.consistencyCheck
  // 不能只靠 App 注入的 selfResult（注入时机/缓存会导致 metadata 缺失，灰标常驻误显）
  // 有 executionId + batchNodeId 时直接 GET /api/executions/:id 读 result.metadata
  const [upstreamMeta, setUpstreamMeta] = useState<{
    consistencyCheck?: boolean; langCheck?: boolean;
    qcWarning?: string; sizeWarning?: string; languageWarning?: string;
  } | null>(null);
  useEffect(() => {
    if (!executionId || !batchNodeId) return;
    // 失败就清空：本次执行失败时不拉旧 success 的 metadata，避免残留旧质检标记
    if (execFailed) { setUpstreamMeta({}); return; }
    let cancelled = false;
    const API_BASE = ((import.meta.env as any).VITE_API_URL || window.location.origin.replace(/:\d+$/, ':4000')) as string;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      // 失败就清空（用户要求）：只拉本次 executionId 自己的 metadata，
      // 不再回退拉"最近一次 success"（那会把上一次成功的质检标记拉出来，残留旧图）
      const tryFetch = async (eid: string) => {
        const r = await fetch(`${API_BASE}/api/executions/${encodeURIComponent(eid)}`, { signal: ctrl.signal });
        if (!r.ok) return null;
        const rec = await r.json();
        const meta = rec?.nodeResults?.[batchNodeId]?.result?.metadata;
        return meta ?? null;
      };
      (async () => {
        const meta = await tryFetch(executionId);
        if (!cancelled && meta) setUpstreamMeta(meta);
        // 拉不到也置一个空对象（避免"检测中…"常驻），灰标走 slots.some 兜底判定
        if (!cancelled && !meta) setUpstreamMeta({});
      })().catch(() => { if (!cancelled) setUpstreamMeta({}); });
    }, 0);
    return () => { cancelled = true; clearTimeout(t); ctrl.abort(); };
  }, [executionId, batchNodeId]);

  // ① 上游 batch_image 是否开启了一致性质检（灰标判定）
  const upstreamConsistencyOn: boolean =
    upstreamMeta?.consistencyCheck === true
    || node?.selfResult?.metadata?.consistencyCheck === true
    || (node?.selfResult?.value && Array.isArray(node?.selfResult?.value?.images) && node.selfResult.value.images.some((im: any) => im.consistency != null));

  // P3.2 单张重试：只重跑该 slot，返回新 images 后回填本节点 selfResult
  const onRetrySlot = async (slot: number) => {
    if (!executionId || !batchNodeId) {
      setRetryingSlots(prev => ({ ...prev, [slot]: 'error' }));
      setRetryError(prev => ({ ...prev, [slot]: '没有执行 ID / 上游节点，无法重试' }));
      return;
    }
    setRetryingSlots(prev => ({ ...prev, [slot]: 'loading' }));
    setRetryError(prev => ({ ...prev, [slot]: '' }));
    try {
      await retrySlot(executionId, batchNodeId, slot);
      setRetryingSlots(prev => ({ ...prev, [slot]: 'idle' }));
      // 重试成功后，触发 App 层重新拉取 execution 结果（通过全局事件或 selfResult 刷新）
      // 这里发一个 window 事件，App 监听后 fetch /api/executions/:id 刷新 executionResults
      window.dispatchEvent(new CustomEvent('execution-results-refresh', { detail: { executionId, nodeId: batchNodeId } }));
    } catch (e: any) {
      setRetryingSlots(prev => ({ ...prev, [slot]: 'error' }));
      setRetryError(prev => ({ ...prev, [slot]: e.message || '重试失败' }));
    }
  };

  // P3.1 打包下载
  const onZipDownload = async () => {
    if (!executionId) {
      setZipError('没有执行 ID，无法打包');
      setZipStatus('error');
      return;
    }
    const nodeId = batchNodeId || node?.selfResult?.metadata?.nodeId || 'n7';
    setZipStatus('loading');
    setZipError('');
    const API_BASE = ((import.meta.env as any).VITE_API_URL || window.location.origin.replace(/:\d+$/, ':4000')) as string;
    // ②修复：zip 端点实测 7 张远程图可超 3 分钟（agnes CDN 国内慢），120s 超时太紧必挂
    // → 600s（10 分钟）上限；同时加 loading 提示文案让用户知道在等
    const fetchWithTimeout = (url: string, ms: number) => new Promise<Response>((res, rej) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => { ctrl.abort(); rej(new Error('下载超时（10分钟），远程图 CDN 过慢，请刷新页面重试')); }, ms);
      fetch(url, { signal: ctrl.signal }).then((r) => { clearTimeout(timer); res(r); }).catch((e) => { clearTimeout(timer); rej(e); });
    });
    const tryDownload = async (eid: string) => {
      const r = await fetchWithTimeout(`${API_BASE}/api/executions/${encodeURIComponent(eid)}/zip?nodeId=${encodeURIComponent(nodeId)}`, 600000);
      if (!r.ok) {
        let msg = '';
        try { const j = await r.json(); msg = j?.error || j?.message || ''; } catch { /* ignore */ }
        throw new Error(msg || `HTTP ${r.status}`);
      }
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `batch_${nodeId}_${eid.slice(0, 8)}.zip`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
    };
    try {
      await tryDownload(executionId);
      setZipStatus('done');
      setTimeout(() => setZipStatus('idle'), 3000);
    } catch (e: any) {
      // P3.1 兜底：短 id / 旧 id 查不到 → 找该工作流最近的 success execution 再试一次
      // （结果墙显示的图是"最近一次运行"的，但 lastExecutionId 可能还指着旧的）
      try {
        const wf = node?.workflowId || node?.params?.workflowId || '';
        const lr = await fetchWithTimeout(wf ? `${API_BASE}/api/executions?workflowId=${encodeURIComponent(wf)}&limit=20` : `${API_BASE}/api/executions?limit=20`, 15000);
        const lj = lr.ok ? await lr.json() : [];
        const list: any[] = Array.isArray(lj) ? lj : (lj?.executions || []);
        const recent = (list.find((x: any) => x.status === 'success' && x.nodeResults && x.executionId !== executionId)) || null;
        if (recent?.executionId) {
          await tryDownload(recent.executionId);
          setZipStatus('done');
          setTimeout(() => setZipStatus('idle'), 3000);
          return;
        }
      } catch { /* 兜底也失败则显示原错误 */ }
      setZipError(e.message || '下载失败');
      setZipStatus('error');
    }
  };

  // 上游结果集：App.tsx 注入 selfResult（result_wall 结果：{slots:[{slot,prompt,url,status}] } 或 {grid}）
  // 失败就清空：execFailed=true 时直接返回空，不读任何旧图/旧缓存
  const rawSlots: WallImage[] = execFailed ? [] : (() => {
    const v = node?.selfResult?.value;
    if (!v) return [];
    if (Array.isArray(v.slots)) {
      return v.slots.map((s: any, i: number) => ({
        slot: typeof s.slot === 'number' ? s.slot : i,
        prompt: String(s.prompt ?? ''),
        url: String(s.url ?? ''),
        status: String(s.status ?? 'ok'),
        name: String(s.name ?? ''),
        skuName: s.skuName ? String(s.skuName) : undefined,
        thumbUrl: s.thumbUrl ? String(s.thumbUrl) : undefined,
        originalUrl: s.originalUrl ? String(s.originalUrl) : undefined,
        drift: s.drift,
        consistency: s.consistency,
        language: s.language,
        error: s.error ? String(s.error) : undefined,
      }));
    }
    if (Array.isArray(v.images)) {
      return v.images.map((im: any, i: number) => ({
        slot: typeof im.slot === 'number' ? im.slot : i,
        prompt: String(im.prompt ?? ''),
        url: String(im.url ?? ''),
        status: String(im.status ?? 'ok'),
        name: String(im.name ?? ''),
        skuName: im.skuName ? String(im.skuName) : undefined,
        thumbUrl: im.thumbUrl ? String(im.thumbUrl) : undefined,
        originalUrl: im.originalUrl ? String(im.originalUrl) : undefined,
        drift: im.drift,
        consistency: im.consistency,
        language: im.language,
        error: im.error ? String(im.error) : undefined,
      }));
    }
    return [];
  })();
  // 挑刺 4.3：按上游平台 N 补灰占位格（Ozon 15 槽只出了 5 张 → 其余 10 格显灰"未出图"）
  const platformN: number = Number(node?.upTieredN ?? node?.selfResult?.value?.total ?? 0);
  const slots: WallImage[] = (() => {
    if (platformN > rawSlots.length) {
      const padded = rawSlots.slice();
      for (let i = padded.length; i < platformN; i++) {
        padded.push({ slot: i, prompt: '', url: '', status: 'empty', name: '', drift: undefined, consistency: undefined, language: undefined });
      }
      return padded;
    }
    return rawSlots;
  })();

  // P3.2/P1.2/P4.2 单张重试按钮（失败格 或 漂移成功格 或 语言不达标成功格 或 语言未校验成功格 才有）
  const renderSlotCell = (s: WallImage) => {
    const ok = s.status === 'ok' && s.url;
    const pending = s.status === 'pending'; // P3.2 出图过程中还未冒出
    const empty = s.status === 'empty'; // 挑刺 4.3：平台 N 槽里还没出图的灰占位
    const drifted = s.drift === true; // P1.2 一致性校验漂移
    const langBad = s.language?.checked === true && s.language?.match === false; // P4.2 语言不达标（已校验且不符）
    const langUnchecked = s.language?.checked === false; // P4.2 校验未跑成（429/异常）
    const retryState = retryingSlots[s.slot] ?? 'idle';
    // 边框：漂移图黄边（P1.2）> 语言不达标紫边（P4.2）> 未校验灰蓝边 > 成功灰边；失败红边；生成中蓝边；未出图灰边
    const border = empty ? '#21262d' : pending ? '#58a6ff55' : (!ok && !pending) ? '#f85149' : drifted ? '#d29922' : langBad ? '#a371f7' : langUnchecked ? '#58a6ff88' : '#30363d';
    const bg = empty ? '#0d1117' : pending ? 'rgba(88,166,255,0.08)' : (!ok && !pending) ? 'rgba(239,68,68,0.15)' : drifted ? 'rgba(210,153,34,0.10)' : langBad ? 'rgba(163,113,247,0.10)' : langUnchecked ? 'rgba(88,166,255,0.06)' : '#161b22';
    const titleParts = [`${s.slot + 1} · ${empty ? '未出图' : s.status === 'failed' ? '失败' : s.status}`];
    if (s.skuName) titleParts.push(`SKU: ${s.skuName}`);
    if (s.prompt) titleParts.push(s.prompt);
    if (drifted) titleParts.push(`⚠ 产品漂移 conf=${s.consistency?.confidence ?? '?'}${s.consistency?.reason ? ' · ' + s.consistency.reason : ''}${s.consistency?.retried ? '（已自动补出）' : ''}`);
    if (langBad) titleParts.push(`⚠ 图上语言不达标 目标=${s.language?.target ?? '?'} 实际=${s.language?.detected ?? '?'}${s.language?.reason ? ' · ' + s.language.reason : ''}`);
    if (langUnchecked) titleParts.push(`⚠ 语言校验未跑成（429/异常）${s.language?.reason ? ' · ' + s.language.reason : ''}`);
    if (!ok && !pending) titleParts.push('点🔄单张重试（其余保留）');
    if (!ok && !pending && s.error) titleParts.push(`失败原因：${s.error}`);
    if (drifted && ok) titleParts.push('点🔄重出此漂移图');
    if (langBad && ok) titleParts.push('点🔄重出此语言不符图');
    return (
      <div
        key={s.slot}
        title={titleParts.join('\n')}
        onClick={(e) => {
          if (ok) { e.stopPropagation(); setLightbox(s.slot); }
        }}
        style={{
          position: 'relative',
          background: bg,
          border: `1px solid ${border}`,
          borderRadius: 4,
          overflow: 'hidden',
          aspectRatio: '1 / 1',
          cursor: ok ? 'zoom-in' : pending ? 'wait' : empty ? 'default' : 'default',
          outline: drifted ? '1px solid #d2992266' : 'none',
        }}
      >
        {ok ? (
          <img
            src={thumbOf(s)}
            alt={`主图 ${s.slot + 1}`}
            loading="lazy"
            decoding="async"
            onError={(e) => {
              const target = e.currentTarget;
              const chain = fallbackChain(s);
              const idx = chain.indexOf(target.src);
              const next = idx >= 0 && idx + 1 < chain.length ? chain[idx + 1] : '';
              if (next && next !== target.src) target.src = next;
              else {
                target.style.display = 'none';
                const holder = target.parentElement;
                if (holder && !holder.dataset.degraded) {
                  target.dataset.retry = '1';
                  holder.dataset.degraded = '1';
                  const ph = document.createElement('div');
                  ph.style.cssText = "width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:8px;color:#484f58;background:#0d1117;";
                  ph.textContent = 'CDN 已过期';
                  holder.appendChild(ph);
                  setTimeout(() => {
                    target.style.display = 'block';
                    if (ph.parentNode === holder) ph.remove();
                    delete holder.dataset.degraded;
                    target.src = chain[0] || '';
                  }, 30000);
                }
              }
            }}
            style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : pending ? (
          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ width: 14, height: 14, border: '2px solid #30363d', borderTop: '2px solid #58a6ff', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
          </div>
        ) : empty ? (
          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: '#484f58' }}>
            未出图
          </div>
        ) : (
          <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, padding: 2, boxSizing: 'border-box' }}>
            <span style={{ fontSize: 16, color: '#f85149', lineHeight: 1 }}>✕</span>
            {/* 阶段 1·失败原因大白话：上游透传的 error 字段直接显示在格子里 */}
            {s.error && (
              <span
                title={s.error}
                style={{ fontSize: 7, color: '#f85149cc', textAlign: 'center', lineHeight: 1.2, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' as any }}
              >
                {s.error}
              </span>
            )}
          </div>
        )}
        {drifted && ok && (
          <span style={{ position: 'absolute', bottom: 2, right: 3, fontSize: 8, color: '#1c1e21', background: '#d29922', padding: '0 3px', borderRadius: 2, fontWeight: 600 }} title={`产品漂移 conf=${s.consistency?.confidence ?? '?'}`}>
            ⚠
          </span>
        )}
        {langBad && ok && (
          <span style={{ position: 'absolute', bottom: 2, left: 3, fontSize: 8, color: '#fff', background: '#a371f7', padding: '0 3px', borderRadius: 2, fontWeight: 600 }} title={`图上语言 目标=${s.language?.target ?? '?'} 实际=${s.language?.detected ?? '?'}`}>
            🌐{s.language?.detected ?? '?'}
          </span>
        )}
        {langUnchecked && ok && (
          <span style={{ position: 'absolute', bottom: 2, left: 3, fontSize: 8, color: '#1c1e21', background: '#58a6ff', padding: '0 3px', borderRadius: 2, fontWeight: 600 }} title={`语言校验未跑成：${s.language?.reason ?? ''}`}>
            🌐？
          </span>
        )}
        <span style={{ position: 'absolute', top: 2, left: 3, fontSize: 8, color: pending ? '#58a6ff' : drifted ? '#d29922' : '#8b949e', background: 'rgba(13,17,23,0.75)', padding: '0 3px', borderRadius: 2 }}>
          #{s.slot + 1}
        </span>
        {(!ok && !pending || (drifted && ok) || (langBad && ok) || (langUnchecked && ok)) && (
          <button
            onClick={(e) => { e.stopPropagation(); onRetrySlot(s.slot); }}
            disabled={retryState === 'loading'}
            title={retryError[s.slot] ? `重试失败：${retryError[s.slot]}` : drifted ? '漂移图，单张重出（其余保留）' : langBad ? '语言不达标图，单张重出（其余保留）' : langUnchecked ? '语言校验未跑成，单张重出（其余保留）' : '只重跑这张，其余保留'}
            style={{
              position: 'absolute', top: 2, right: 3, width: 16, height: 16, display: 'flex',
              alignItems: 'center', justifyContent: 'center', background: 'rgba(13,17,23,0.85)',
              border: `1px solid ${drifted ? '#d2992255' : langBad ? '#a371f755' : langUnchecked ? '#58a6ff55' : '#f8514955'}`, borderRadius: 3, color: retryState === 'loading' ? '#58a6ff' : (drifted ? '#d29922' : langBad ? '#a371f7' : langUnchecked ? '#58a6ff' : '#f85149'),
              fontSize: 9, cursor: retryState === 'loading' ? 'wait' : 'pointer',
              textDecoration: 'none',
            }}
          >
            {retryState === 'loading' ? '…' : '🔄'}
          </button>
        )}
        {ok && !drifted && !langBad && !langUnchecked && (
          <a
            href="#"
            onClick={async (e) => {
              e.stopPropagation();
              e.preventDefault();
              const srcUrl = fullOf(s);
              const dlUrl = applyWatermark ? await applyWatermarkToUrl(srcUrl, watermarkText) : srcUrl;
              const a = document.createElement('a');
              a.href = dlUrl;
              a.download = `主图_${String(s.slot + 1).padStart(2, '0')}${s.skuName ? '_' + s.skuName : ''}${applyWatermark ? '_水印' : ''}`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
            }}
            title={applyWatermark ? `保存（叠加水印"${watermarkText}"）` : '保存这张'}
            style={{
              position: 'absolute', top: 2, right: 3, width: 16, height: 16, display: 'flex',
              alignItems: 'center', justifyContent: 'center', background: 'rgba(13,17,23,0.85)',
              border: '1px solid #30363d', borderRadius: 3, color: '#8b949e', fontSize: 9,
              textDecoration: 'none', cursor: 'pointer',
            }}
          >
            {applyWatermark ? '💧' : '⬇'}
          </a>
        )}
      </div>
    );
  };

  const okCount = slots.filter((s) => s.status === 'ok' && s.url).length;
  const emptyCount = slots.filter((s) => s.status === 'empty').length;
  const failedCount = slots.filter((s) => s.status === 'failed').length;
  // 多 SKU 模式：按 SKU 分组（skuName 非空时启用分区渲染；保留 slot 原序，只在 SKU 切换处插标题）
  const skuGroups: Array<{ skuName: string; images: WallImage[] }> = (() => {
    if (!slots.some((s) => s.skuName)) return [];
    const groups: Array<{ skuName: string; images: WallImage[] }> = [];
    for (const s of slots) {
      const g = s.skuName || '（未分配）';
      const last = groups[groups.length - 1];
      if (last && last.skuName === g) last.images.push(s);
      else groups.push({ skuName: g, images: [s] });
    }
    return groups;
  })();
  // B2：质检状态灰标——上游 batch_image 未开一致性校验时，结果墙显灰「未质检」提醒卖家可开启
  // 修复：上游 metadata.consistencyCheck=true（全检/抽检）时不再误显"未质检"——
  // 抽检模式天然大部分图无 consistency 字段（只有抽中张有），不能用"每张都有"判定
  const consistencyOn = slots.some((s) => s.consistency != null) || upstreamConsistencyOn;
  const langOn = slots.some((s) => s.language != null && s.language.checked !== undefined);
  // P1.2：漂移图计数（黄标）
  const driftCount = slots.filter((s) => s.drift === true).length;
  // P4.2：语言不达标图计数（蓝标，checked=true 且 match=false）
  const langMismatchCount = slots.filter((s) => s.language?.checked === true && s.language?.match === false).length;
  // P4.2：语言未校验图计数（灰标，checked=false，VLM 429/异常）
  const langUncheckedCount = slots.filter((s) => s.language?.checked === false).length;
  // ① 修复"假合格"：一致性 VLM 未真跑成（429/异常）的张数——consistency.checked===false
  // 旧逻辑这些张被静默吞成"合格"（driftCount=0 + 无黄边 → 卖家以为过了质检），
  // 现在显独立灰标"质检未跑成 N 张"，卖家一眼知道这批 VLM 没真校验
  const qcNotCheckedCount = slots.filter((s) => s.consistency?.checked === false).length;

  return (
    <div className="react-flow__node-select" style={{ padding: '4px' }}>
      <NodeBase
        node={node as any}
        isSelect={props.selected}
        className={nodeStyles.outputNode}
        excludeParams={Object.keys(params)}
      >
        {/* P3 风控水印控制栏 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 8px', borderBottom: '1px solid #30363d', fontSize: 10 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', color: '#8b949e' }}>
            <input
              type="checkbox"
              checked={applyWatermark}
              onChange={(e) => setApplyWatermark(e.target.checked)}
              style={{ cursor: 'pointer' }}
            />
            下载时叠加水印
          </label>
          {applyWatermark && (
            <input
              type="text"
              value={watermarkText}
              onChange={(e) => setWatermarkText(e.target.value)}
              placeholder="水印文字（默认 AI生成）"
              style={{ fontSize: 10, padding: '1px 4px', background: '#0d1117', border: '1px solid #30363d', borderRadius: 3, color: '#e6edf3', width: 140 }}
            />
          )}
        </div>
        {/* 运行告警条：质检整批未检 / 尺寸不符 / 语言未生效——都不再静默 */}
        {(() => {
          const warns = [
            upstreamMeta?.qcWarning ? { t: '质检', m: upstreamMeta.qcWarning, c: '#d29922' } : null,
            upstreamMeta?.languageWarning ? { t: '语言', m: upstreamMeta.languageWarning, c: '#d29922' } : null,
            upstreamMeta?.sizeWarning ? { t: '尺寸', m: upstreamMeta.sizeWarning, c: '#8b949e' } : null,
          ].filter(Boolean) as Array<{ t: string; m: string; c: string }>;
          if (warns.length === 0) return null;
          return (
            <div style={{ margin: '2px 8px 4px', display: 'flex', flexDirection: 'column', gap: 2 }}>
              {warns.map((w, i) => (
                <div key={i} style={{ fontSize: 9, color: w.c, lineHeight: 1.4 }}>
                  ⚠ {w.t}：{w.m}
                </div>
              ))}
            </div>
          );
        })()}
        {/* 3×5 格子（cols=5，默认 15 格 = 3 行 × 5 列） */}
        {slots.length > 0 ? (
          <div style={{ margin: '4px 8px' }}>
            <div style={{ fontSize: 9, color: '#8b949e', marginBottom: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                结果墙（{slots.length} 张 · 点图放大 · ⬇ 保存单张）
                {/* 挑刺 3.1/5.1：部分质检失败 → 黄标提醒（原来全绿看不出） */}
                {driftCount > 0 && (
                  <span
                    title={`${driftCount} 张产品漂移，点图上 🔄 单张重出（其余保留）`}
                    style={{ fontSize: 8, color: '#1c1e21', background: '#d29922', border: '1px solid rgba(210,153,34,0.5)', borderRadius: 2, padding: '0 3px', fontWeight: 600, whiteSpace: 'nowrap' }}
                  >
                    ⚠ {driftCount} 张质检未过
                  </span>
                )}
                {/* B2：未质检灰标——上游未开一致性/语言校验时显灰「未质检」，提醒卖家可开启质检
                    修复①a：upstreamMeta 未拉到（null）时先显示"质检检测中…"占位，避免首帧误显"未质检"；
                    拉取成功后 consistencyOn=true 时彻底消失，失败/真未开时才显示"未质检" */}
                {slots.length > 0 && !consistencyOn && driftCount === 0 && qcNotCheckedCount === 0 && (
                  upstreamMeta === null ? (
                    <span
                      title="正在拉取上游质检配置…"
                      style={{ fontSize: 8, color: '#6e7681', background: 'rgba(110,118,129,0.12)', border: '1px solid rgba(110,118,129,0.3)', borderRadius: 2, padding: '0 3px', fontWeight: 600, whiteSpace: 'nowrap' }}
                    >
                      检测中…
                    </span>
                  ) : (
                    <span
                      title="本批未开一致性质检（卖家可在图像批量生成节点开启 P1.2 一致性校验）"
                      style={{ fontSize: 8, color: '#6e7681', background: 'rgba(110,118,129,0.12)', border: '1px solid rgba(110,118,129,0.3)', borderRadius: 2, padding: '0 3px', fontWeight: 600, whiteSpace: 'nowrap' }}
                    >
                      未质检
                    </span>
                  )
                )}
                {/* ① 修复"假合格"：一致性 VLM 未真跑成（429/异常）的张数——显橙黄警示标，
                    旧逻辑这些张被静默吞成合格（driftCount=0 无边 → 卖家误以为过了质检），
                    现在一眼就知道这批 VLM 没真校验，需等限流恢复/配 key 后重跑 */}
                {qcNotCheckedCount > 0 && (
                  <span
                    title={`${qcNotCheckedCount} 张一致性质检 VLM 调用失败（如 agnès 429 限流），实际没过 VLM 校验，结果不可靠；等限流恢复或配置 API key 后重跑`}
                    style={{ fontSize: 8, color: '#d29922', background: 'rgba(210,153,34,0.12)', border: '1px solid rgba(210,153,34,0.4)', borderRadius: 2, padding: '0 3px', fontWeight: 600, whiteSpace: 'nowrap' }}
                  >
                    ⚠ 质检未跑成 {qcNotCheckedCount} 张（429/异常）
                  </span>
                )}
                {/* 挑刺 5.2：只有"已开语言校验但部分未跑成"时才显灰蓝标；完全没开语言校验就不显（避免歧义） */}
                {langUncheckedCount > 0 && (
                  <span
                    title={`${langUncheckedCount} 张语言校验未跑成（模型 429/异常），点图上 🌐？ 的 🔄 重出此图`}
                    style={{ fontSize: 8, color: '#1c1e21', background: '#58a6ff', border: '1px solid rgba(88,166,255,0.5)', borderRadius: 2, padding: '0 3px', fontWeight: 600, whiteSpace: 'nowrap' }}
                  >
                    🌐 {langUncheckedCount} 张未校验
                  </span>
                )}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {/* 挑刺 4.2："5 成"歧义 → 改成"成功 5/5"全量显示 */}
                <span style={{ color: failedCount > 0 ? '#f85149' : '#3fb950', whiteSpace: 'nowrap' }}>
                  成功 {okCount}/{slots.length}
                </span>
                {/* P3.1 打包下载按钮 */}
                {okCount > 0 && (
                  <button
                    onClick={onZipDownload}
                    disabled={zipStatus === 'loading'}
                    title="打包下载全部（按平台顺序 zip）"
                    style={{
                      fontSize: 9, padding: '1px 6px', border: '1px solid #58a6ff33', borderRadius: 3,
                      background: zipStatus === 'loading' ? 'rgba(88,166,255,0.15)' : 'rgba(88,166,255,0.08)',
                      color: zipStatus === 'error' ? '#f85149' : '#58a6ff',
                      cursor: zipStatus === 'loading' ? 'wait' : 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {zipStatus === 'loading' ? '打包中…' : zipStatus === 'done' ? '✅ 已下载' : zipStatus === 'error' ? '❌ 失败' : '📦 打包下载'}
                  </button>
                )}
                {/* P3 全量下载含水印 */}
                {okCount > 0 && applyWatermark && (
                  <button
                    onClick={async () => {
                      // 逐个下载带水印的图片
                      const apiBase = ((import.meta.env as any).VITE_API_URL || window.location.origin.replace(/:\d+$/, ':4000')) as string;
                      for (const s of slots.filter(x => x.status === 'ok' && x.url)) {
                        const srcUrl = fullOf(s);
                        const dlUrl = await applyWatermarkToUrl(srcUrl, watermarkText);
                        const a = document.createElement('a');
                        a.href = dlUrl;
                        a.download = `主图_${String(s.slot + 1).padStart(2, '0')}${s.skuName ? '_' + s.skuName : ''}_水印`;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        await new Promise(r => setTimeout(r, 300)); // 间隔避免浏览器限速
                      }
                    }}
                    title="逐个下载所有成功图片（叠加水印）"
                    style={{
                      fontSize: 9, padding: '1px 6px', border: '1px solid #58a6ff33', borderRadius: 3,
                      background: 'rgba(163,113,247,0.08)', color: '#a371f7', cursor: 'pointer', whiteSpace: 'nowrap',
                    }}
                  >
                    💧 全量水印下载
                  </button>
                )}
                {/* 阶段 1·失败报告按钮（有失败/有 error 时显示） */}
                {slots.some(s => s.status === 'failed' || s.error) && (
                  <button
                    onClick={() => downloadFailureReport(slots, String(node?.upPlatform ?? ''))}
                    title="导出失败报告 CSV（哪几个挂了、为什么挂）"
                    style={{
                      fontSize: 9, padding: '1px 6px', border: '1px solid #f8514933', borderRadius: 3,
                      background: 'rgba(248,81,73,0.08)', color: '#f85149', cursor: 'pointer', whiteSpace: 'nowrap',
                    }}
                  >
                    📋 失败报告
                  </button>
                )}
              </div>
            </div>
            {/* P3.1 zip 错误提示 */}
            {zipStatus === 'error' && zipError && (
              <div style={{ fontSize: 9, color: '#f85149', marginBottom: 4 }}>
                打包失败：{zipError}
              </div>
            )}
            {/* 挑刺 4.4：格子做大（min-width 60px，不再挤成 30px）；cols=5 不变 */}
            {/* 多 SKU 模式：按 SKU 分区渲染；单 SKU 模式：平铺 3×5 */}
            {skuGroups.length > 0 ? (
              skuGroups.map((group, gi) => (
                <div key={gi}>
                  <div style={{ fontSize: 8, color: '#8b949e', marginTop: gi === 0 ? 2 : 6, marginBottom: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ background: 'rgba(88,166,255,0.15)', border: '1px solid rgba(88,166,255,0.3)', borderRadius: 2, padding: '0 4px', color: '#58a6ff', fontWeight: 600 }}>
                      {group.skuName}
                    </span>
                    <span style={{ color: '#484f58' }}>{group.images.length} 张</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(60px, 1fr))', gap: 4 }}>
                    {group.images.map((s) => renderSlotCell(s))}
                  </div>
                </div>
              ))
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(60px, 1fr))', gap: 4 }}>
                {slots.map((s) => renderSlotCell(s))}
              </div>
            )}
            {/* P1.2 漂移汇总 */}
            {driftCount > 0 && (
              <div style={{ fontSize: 9, color: '#d29922', marginTop: 4 }}>
                ⚠ {driftCount} 张产品漂移（P1.2 一致性校验）· 点图上的 🔄 单张重出，其余保留
              </div>
            )}
            {/* P4.2 语言不达标汇总 */}
            {langMismatchCount > 0 && (
              <div style={{ fontSize: 9, color: '#a371f7', marginTop: 4 }}>
                🌐 {langMismatchCount} 张图上语言不达标（P4.2 语言校验）· 紫色角标标注，点 🔄 重出此图
              </div>
            )}
            {/* P4.2 语言未校验汇总（429/异常，灰蓝标） */}
            {langUncheckedCount > 0 && (
              <div style={{ fontSize: 9, color: '#58a6ff', marginTop: 4 }}>
                🌐？{langUncheckedCount} 张语言校验未跑成（429/异常，未判定语言）· 点 🔄 重出此图
              </div>
            )}
            {/* P3.2 重试错误提示 */}
            {Object.entries(retryError).filter(([, v]) => v).length > 0 && (
              <div style={{ fontSize: 9, color: '#f85149', marginTop: 4 }}>
                {Object.entries(retryError).filter(([, v]) => v).map(([slot, msg]) => `#${Number(slot) + 1}: ${msg}`).join(' · ')}
              </div>
            )}
          </div>
        ) : execFailed ? (
          <div style={{ margin: '4px 8px', padding: '10px 8px', background: 'rgba(248,81,73,0.06)', border: '1px dashed #f8514955', borderRadius: 6, color: '#f85149', fontSize: 10, textAlign: 'center' }}>
            ✕ 本次执行失败，结果已清空（不显示旧图）<br />
            <span style={{ fontSize: 9, color: '#8b949e' }}>修复失败原因后重新运行 · 失败详情见右侧「报错参考」</span>
          </div>
        ) : (
          <div style={{ margin: '4px 8px', padding: '10px 8px', background: '#161b22', border: '1px dashed #30363d', borderRadius: 6, color: '#484f58', fontSize: 10, textAlign: 'center' }}>
            暂无结果，运行「图像批量生成」后这里按 3×5 排好 15 张主图<br />
            <span style={{ fontSize: 9, color: '#484f58' }}>点哪张放大看哪张 · 想保存哪张存哪张</span>
          </div>
        )}

        {/* 放大看哪张（lightbox 弹窗，portal 到 body，脱离 ReactFlow 节点事件捕获）
            ④ 修复：加 ① 左右切换（◀/▶ 按钮 + 方向键）② 滚轮/按钮缩放（100%~400%）③ 点空白关闭 */}
        {lightbox !== null && slots[lightbox]?.url
          ? createPortal(
            (() => {
              const s = slots[lightbox];
              const curIdx = slots.findIndex((x) => x.slot === s.slot);
              const prevSlot = curIdx > 0 ? slots[curIdx - 1] : null;
              const nextSlot = curIdx >= 0 && curIdx < slots.length - 1 ? slots[curIdx + 1] : null;
              const onKey = (e: React.KeyboardEvent) => {
                e.stopPropagation();
                if (e.key === 'Escape') { setLightbox(null); setZoom(1); }
                if (e.key === 'ArrowLeft' && prevSlot) { setLightbox(prevSlot.slot); setZoom(1); }
                if (e.key === 'ArrowRight' && nextSlot) { setLightbox(nextSlot.slot); setZoom(1); }
                if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(4, z + 0.25));
                if (e.key === '-') setZoom((z) => Math.max(1, z - 0.25));
              };
              return (
                <div
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); setLightbox(null); setZoom(1); }}
                  onKeyDown={onKey}
                  tabIndex={0}
                  style={{
                    position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(0,0,0,0.85)',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8,
                    cursor: 'default', outline: 'none',
                  }}
                >
                  {/* ④ 缩放控制栏（图上方） */}
                  <div
                    style={{ position: 'absolute', top: 14, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 6, alignItems: 'center', background: 'rgba(22,27,34,0.9)', border: '1px solid #30363d', borderRadius: 6, padding: '4px 10px' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button onClick={() => setZoom((z) => Math.max(1, +(z - 0.25).toFixed(2)))} style={{ fontSize: 14, color: '#e6edf3', background: 'none', border: 'none', cursor: 'pointer' }} title="缩小（-）">−</button>
                    <span style={{ color: '#8b949e', fontSize: 10, minWidth: 38, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
                    <button onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))} style={{ fontSize: 14, color: '#e6edf3', background: 'none', border: 'none', cursor: 'pointer' }} title="放大（+）">+</button>
                    <button onClick={() => setZoom(1)} style={{ fontSize: 10, color: '#58a6ff', background: 'none', border: 'none', cursor: 'pointer' }} title="重置 100%">1:1</button>
                  </div>

                  {/* ④ 左切换按钮 */}
                  {prevSlot && (
                    <button
                      onClick={(e) => { e.stopPropagation(); setLightbox(prevSlot.slot); setZoom(1); }}
                      style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', fontSize: 28, color: 'rgba(255,255,255,0.7)', background: 'rgba(22,27,34,0.7)', border: '1px solid #30363d', borderRadius: '50%', width: 44, height: 44, cursor: 'pointer' }}
                      title={`上一张 #${prevSlot.slot + 1}（←）`}
                    >‹</button>
                  )}

                  {/* 图片（带缩放 transform） */}
                  <div
                    style={{ overflow: 'hidden', maxWidth: '80vw', maxHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    onClick={(e) => e.stopPropagation()}
                    onWheel={(e) => {
                      e.stopPropagation();
                      const delta = e.deltaY < 0 ? 0.25 : -0.25;
                      setZoom((z) => Math.max(1, Math.min(4, +(z + delta).toFixed(2))));
                    }}
                  >
                    <img
                      src={fullOf(s)}
                      alt={`主图 ${s.slot + 1} 放大`}
                      onError={(e) => {
                        const target = e.currentTarget;
                        const o = s.originalUrl ? resolveImageUrl(s.originalUrl) : '';
                        const chain = [resolveImageUrl(s.url || ''), resolveImageUrl(s.thumbUrl || '')].filter(Boolean).concat(o ? [o] : []);
                        const idx = chain.indexOf(target.src);
                        const next = idx >= 0 && idx + 1 < chain.length ? chain[idx + 1] : '';
                        if (next && next !== target.src) target.src = next;
                      }}
                      style={{
                        maxWidth: '80vw', maxHeight: '70vh', borderRadius: 8, border: '1px solid #30363d',
                        transform: `scale(${zoom})`, transition: 'transform 0.15s ease', cursor: 'default',
                      }}
                    />
                  </div>

                  {/* ④ 右切换按钮 */}
                  {nextSlot && (
                    <button
                      onClick={(e) => { e.stopPropagation(); setLightbox(nextSlot.slot); setZoom(1); }}
                      style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', fontSize: 28, color: 'rgba(255,255,255,0.7)', background: 'rgba(22,27,34,0.7)', border: '1px solid #30363d', borderRadius: '50%', width: 44, height: 44, cursor: 'pointer' }}
                      title={`下一张 #${nextSlot.slot + 1}（→）`}
                    >›</button>
                  )}

                  {/* ④ 修复：大图下方加"质检/语言/漂移"状态条——切张时直接告诉你这张什么状态 */}
                  {(() => {
                    const st: Array<{ key: string; txt: string; color: string }> = [];
                    if (s.drift === true) st.push({ key: 'd', txt: `⚠ 产品漂移 conf=${s.consistency?.confidence ?? '?'}`, color: '#d29922' });
                    if (s.language?.checked === true && s.language?.match === false) st.push({ key: 'l', txt: `🌐 图上语言 ${s.language?.detected}（目标 ${s.language?.target}）`, color: '#a371f7' });
                    if (s.language?.checked === false) st.push({ key: 'lu', txt: '🌐 语言校验未跑成（429/异常）', color: '#58a6ff' });
                    if (s.status === 'failed') st.push({ key: 'f', txt: '✕ 出图失败', color: '#f85149' });
                    if (st.length === 0) st.push({ key: 'ok', txt: '✓ 正常', color: '#3fb950' });
                    return (
                      <div style={{ display: 'flex', gap: 10, color: '#e6edf3', fontSize: 12, flexWrap: 'wrap', justifyContent: 'center' }} onClick={(e) => e.stopPropagation()}>
                        {st.map((it) => <span key={it.key} style={{ color: it.color, fontSize: 11, background: 'rgba(13,17,23,0.7)', padding: '1px 6px', borderRadius: 3, border: `1px solid ${it.color}44` }}>{it.txt}</span>)}
                      </div>
                    );
                  })()}

                  {/* 底部信息栏 */}
                  <div style={{ color: '#e6edf3', fontSize: 12, display: 'flex', gap: 12, alignItems: 'center', cursor: 'default' }} onClick={(e) => e.stopPropagation()}>
                    <span>主图 #{s.slot + 1} / {slots.length}</span>
                    {s.prompt && <span style={{ color: '#8b949e', fontSize: 10, maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.prompt}</span>}
                    <a href="#"
                      onClick={async (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        const srcUrl = fullOf(s);
                        const dlUrl = applyWatermark ? await applyWatermarkToUrl(srcUrl, watermarkText) : srcUrl;
                        const a = document.createElement('a');
                        a.href = dlUrl;
                        a.download = `主图_${String(s.slot + 1).padStart(2, '0')}${applyWatermark ? '_水印' : ''}`;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                      }}
                      title={applyWatermark ? `保存（叠加水印"${watermarkText}"）` : '保存这张'}
                      style={{ color: '#58a6ff', fontSize: 12, textDecoration: 'underline', cursor: 'pointer' }}
                    >保存这张</a>
                  </div>

                  {/* 关闭 */}
                  <button
                    onClick={(e) => { e.stopPropagation(); setLightbox(null); setZoom(1); }}
                    style={{ position: 'absolute', top: 16, right: 20, fontSize: 22, color: '#e6edf3', background: 'none', border: 'none', cursor: 'pointer' }}
                    title="关闭（Esc）"
                  >
                    ✕
                  </button>
                  <span style={{ position: 'absolute', bottom: 10, color: '#484f58', fontSize: 10 }}>← → 切张 · 滚轮/+/− 缩放 · Esc 关闭</span>
                </div>
              );
            })(),
            document.body,
          )
          : null}
      </NodeBase>
    </div>
  );
});

ResultWallNode.displayName = 'ResultWallNode';

export default ResultWallNode;
