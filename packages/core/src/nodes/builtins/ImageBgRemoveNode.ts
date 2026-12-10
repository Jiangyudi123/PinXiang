import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import { _routeProviderByModelId } from './AgnesImageNode.ts';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

// 必须用异步 execFile：
//   1) 本节点与 Fastify 服务器同进程，execSync 会阻塞事件循环 → 探测本机
//      http://127.0.0.1:4000/... 的图时自锁死（实测 spawnSync ETIMEDOUT）。
//   2) 数组传参避免 Windows cmd 引号转义地雷。
const execFileAsync = promisify(execFile);

/**
 * 输入图尺寸合规区间（硬约束，来自 provider 实际报错）：
 *   DashScope 万相系列（wanx2.1-imageedit / wan2.6-image 等）实测：
 *   InvalidParameter "The height of the image should be between 512 and 4096 pixels."
 *   → 短边 < 512 的选品缩略图 / 截图 / 实拍图会被 API 直接拒绝。
 * 这里在送 API 前统一归一化，避免"图太小 → 报错 → 用户不知道为什么"。
 */
const IMG_MIN_SIDE = 512;
const IMG_MAX_SIDE = 4096;

/** ffmpeg / ffprobe 可执行文件定位（与 ThumbnailExtractNode 同款方案，优先 env） */
function resolveFfmpegBin(): { ffmpeg: string; ffprobe: string } {
  const envFfmpeg = process.env.FFMPEG_PATH;
  const exe = process.platform === 'win32' ? '.exe' : '';
  if (envFfmpeg && envFfmpeg.trim()) {
    return {
      ffmpeg: envFfmpeg,
      ffprobe: path.join(path.dirname(envFfmpeg), 'ffprobe' + exe),
    };
  }
  return { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' };
}

/** 探测图片真实像素尺寸；ffprobe 不可用或探测失败返回 null（不抛，由调用方决定降级） */
async function probeImageSize(ref: string): Promise<{ width: number; height: number } | null> {
  const { ffprobe } = resolveFfmpegBin();
  try {
    const { stdout } = await execFileAsync(
      ffprobe,
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', ref],
      { timeout: 20_000, windowsHide: true },
    );
    const [w, h] = String(stdout).trim().split(',').map(n => Number(n));
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { width: Math.round(w), height: Math.round(h) };
    }
  } catch {
    /* ffprobe 缺失/超时 → 交给上层降级 */
  }
  return null;
}

/**
 * 把各种形态的图片引用（data URL / 本地相对路径 / http(s) URL）落地成本地临时文件。
 * 一律先落本地再处理：避免 ffprobe 通过 http 反向拉取"与自身同进程"的服务器资源，
 * 也让三种输入形态走同一条确定性路径。返回临时文件路径，失败返回 null。
 */
async function materializeToTemp(refUrl: string): Promise<string | null> {
  const rand = () => Math.random().toString(36).slice(2);
  if (refUrl.startsWith('data:')) {
    const m = refUrl.match(/^data:(.*?);base64,([\s\S]*)$/);
    if (!m) return null;
    const f = path.join(os.tmpdir(), `bgrm_in_${Date.now()}_${rand()}`);
    fs.writeFileSync(f, Buffer.from(m[2], 'base64'));
    return f;
  }
  const bgLocalBase = process.env.API_BASE || 'http://127.0.0.1:4000';
  const absUrl = /^https?:\/\//i.test(refUrl)
    ? refUrl
    : bgLocalBase + (refUrl.startsWith('/') ? refUrl : '/' + refUrl);
  try {
    const res = await fetch(absUrl);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const f = path.join(os.tmpdir(), `bgrm_in_${Date.now()}_${rand()}`);
    fs.writeFileSync(f, buf);
    return f;
  } catch {
    return null;
  }
}

/**
 * 归一化输入图到 provider 可接受的尺寸区间。
 * 返回：{ ref, note } —— ref 是给 provider 的图片引用；note 是可读的处置说明（用于日志与报错）。
 *
 * 策略：
 *   - 尺寸已合规 → 原样透传（零开销，不重新编码）
 *   - 任一边 < 512  → 按比例放大到短边 512（lanczos 保质量）
 *   - 长边 > 4096  → 按比例缩小到长边 4096
 *   - 任何异常（ffmpeg 缺失等）→ 原样透传，让 provider 报原始错误（不掩盖问题）
 */
export async function normalizeInputImage(refUrl: string): Promise<{ ref: string; note: string }> {
  const tmpFiles: string[] = [];
  try {
    const localIn = await materializeToTemp(refUrl);
    if (!localIn) {
      // 落地失败 → 兜底：若是 http(s) 直接下载转 data URI，避免把原始 refUrl（相对路径）原样透传给 provider
      try {
        const bgLocal = process.env.API_BASE || 'http://127.0.0.1:4000';
        const abs = /^https?:\/\//i.test(refUrl) ? refUrl : bgLocal + (refUrl.startsWith('/') ? refUrl : '/' + refUrl);
        const res = await fetch(abs);
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          const ct = (res.headers.get('content-type') || 'image/png').split(';')[0].trim();
          return {
            ref: 'data:' + ct + ';base64,' + buf.toString('base64'),
            note: '输入图落地失败，已直接下载转 data URI 透传给 provider',
          };
        }
      } catch { /* fallthrough */ }
      // P1：落地失败 + 本地 HTTP 也拉不到 → 绝不能把相对路径（/api/assets/...）原样透传给 provider，
      // 否则 Agnes 报 400 "does not support localhost or private network URLs"。这里直接给中文可行动提示。
      if (!/^data:/i.test(refUrl) && !/^https?:\/\/(?!127\.0\.0\.1|localhost)/i.test(refUrl)) {
        throw new Error('素材已失效：图片地址读不到（可能素材被清理）。请在「素材输入」节点重新选择图片后运行。');
      }
      return { ref: refUrl, note: '输入图落地失败，原样透传' };
    }
    tmpFiles.push(localIn);

    const size = await probeImageSize(localIn);
    if (!size) {
      // ffprobe 不可用 → 尺寸无法探测，但仍把已落地的临时文件转成合法 data URI，
      // 保证 provider（Agnes 等）拿到的是合法 base64 而非相对路径/裸 URL。
      try {
        const buf = fs.readFileSync(localIn);
        const ext = path.extname(localIn).replace('.', '').toLowerCase();
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg'
          : ext === 'webp' ? 'image/webp'
          : ext === 'gif' ? 'image/gif' : 'image/png';
        return {
          ref: 'data:' + mime + ';base64,' + buf.toString('base64'),
          note: '尺寸探测失败（ffprobe 不可用），已将输入图转为 data URI 透传给 provider',
        };
      } catch {
        return { ref: refUrl, note: '尺寸探测失败（ffprobe 不可用？），原样透传给 provider' };
      }
    }

    const { width: w, height: h } = size;
    const minSide = Math.min(w, h);
    const maxSide = Math.max(w, h);

    if (minSide >= IMG_MIN_SIDE && maxSide <= IMG_MAX_SIDE) {
      return { ref: refUrl, note: `尺寸合规 ${w}x${h}` };
    }

    // 先把短边抬到 512，再确保长边不超 4096
    let scale = 1;
    if (minSide < IMG_MIN_SIDE) scale = IMG_MIN_SIDE / minSide;
    if (maxSide * scale > IMG_MAX_SIDE) scale = IMG_MAX_SIDE / maxSide;
    const tw = Math.max(IMG_MIN_SIDE, Math.round(w * scale));
    const th = Math.max(IMG_MIN_SIDE, Math.round(h * scale));

    const { ffmpeg } = resolveFfmpegBin();
    const tmpOut = path.join(os.tmpdir(), `bgrm_out_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);
    tmpFiles.push(tmpOut);
    await execFileAsync(
      ffmpeg,
      ['-y', '-i', localIn, '-vf', `scale=${tw}:${th}:flags=lanczos`, '-q:v', '2', tmpOut],
      { timeout: 60_000, windowsHide: true },
    );

    const b64 = fs.readFileSync(tmpOut).toString('base64');
    return {
      ref: 'data:image/jpeg;base64,' + b64,
      note: `已归一化输入图 ${w}x${h} → ${tw}x${th}（provider 要求边长 ${IMG_MIN_SIDE}~${IMG_MAX_SIDE}）`,
    };
  } catch (e) {
    // 「素材已失效」是给卖家的可行动提示，不能被兜底降级吞掉（吞掉就会把相对路径透传给 provider → 400）
    if (e instanceof Error && e.message.startsWith('素材已失效')) throw e;
    return {
      ref: refUrl,
      note: `归一化失败，原样透传: ${e instanceof Error ? e.message : String(e)}`,
    };
  } finally {
    for (const f of tmpFiles) {
      try { fs.unlinkSync(f); } catch { /* 临时文件清理失败不影响主流程 */ }
    }
  }
}

/**
 * ImageBgRemoveNode — 电商主图·图像抠主体/去背景节点（C4）
 *
 * 定位：输入一张"带水印/脏背景/多宫格拼接"的选品图或实拍图，
 * 输出"干净的单一产品主体"（白底），喂给下游 I2I 批量主图。
 *
 * 技术路线（v6.1 A1 决议：rembg 本地优先，但 sharp/rembg 均未安装 →
 * 本期用 AI inpainting 兜底）：
 *   - 调 Provider 图像接口做"去背景/去水印/保留主体"（provider/model 不固定，
 *     13 家任选，默认取当前可用；不绑 agnes，沿用"选什么模型就是什么模型在工作"）
 *   - provider 缺 key 直接报错（不静默回退 agnes），由 _routeProviderByModelId 保障
 *   - 输入图先做尺寸归一化（normalizeInputImage），规避 provider 的 512px 下限硬约束
 *   - 二期再升级 rembg 本地抠图（零 API 成本）
 */
export class ImageBgRemoveNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'image_bg_remove',
    label: '图像抠主体',
    category: 'Model',
    inputs: [
      { id: 'image', name: '原图', type: DataType.IMAGE, description: '带水印/脏背景的选品图或实拍图' },
      { id: 'prompt', name: '提示词', type: DataType.PROMPT, optional: true, description: '可选：指定抠图指令' },
      { id: 'params', name: '参数', type: DataType.PARAMS, optional: true },
    ],
    outputs: [
      { id: 'result', name: '干净主体图', type: DataType.RESULT },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'providerId', label: 'Provider', type: 'select', default: '', options: [
        { label: '（请选择，不默认）', value: '' },
        { label: 'Agnes', value: 'agnes' },
        { label: 'GPT Image', value: 'openai' },
        { label: 'Qwen 图像', value: 'qwen_image' },
        { label: 'FLUX', value: 'flux' },
        { label: 'Seedream', value: 'seedream' },
      ]},
      { key: 'modelId', label: '模型', type: 'select', default: '', options: [
        { label: '（请选择）', value: '' },
        { label: 'wanx2.1-imageedit', value: 'wanx2.1-imageedit' },
        { label: 'wan2.6-image', value: 'wan2.6-image' },
        { label: 'gpt-image-2.5-flare', value: 'gpt-image-2.5-flare' },
        { label: 'agnes-image-2.1-flash', value: 'agnes-image-2.1-flash' },
        { label: 'qwen-image-3.0-pro', value: 'qwen-image-3.0-pro' },
        { label: 'flux2-max', value: 'flux2-max' },
      ]},
      { key: 'size', label: '尺寸', type: 'select', default: '1024x1024', options: [
        { label: '1024x1024', value: '1024x1024' },
        { label: '800x800', value: '800x800' },
      ]},
      { key: 'removeWatermark', label: '去原平台水印', type: 'boolean', default: true },
      { key: 'removeGrid', label: '拆分多宫格', type: 'boolean', default: true },
    ],
    icon: '',
    description: '电商主图·清洗+抠主体：去水印/去拼接，保留干净单一产品主体（白底）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'image_bg_remove', ImageBgRemoveNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const imageInput = ctx.inputs.get('image');
    if (!imageInput) throw new Error('ImageBgRemoveNode: missing required input image');
    // 诊断：记录输入 image 原始值（定位"image input is empty"时到底上游给了什么）
    console.log('[ImageBgRemoveNode] input image value:', JSON.stringify(imageInput.value)?.slice(0, 300));
    // 输入可能是 url 字符串（直接连线）或素材对象 { url, image, materialType }（RESULT/PARAMS 透传）
    const rawVal: any = imageInput.value;
    const originalUrl = typeof rawVal === 'string' ? rawVal : String(rawVal?.url ?? rawVal?.image ?? '');
    if (!originalUrl) throw new Error('ImageBgRemoveNode: image input is empty（输入原始值=' + JSON.stringify(rawVal)?.slice(0, 200) + '，检查 n1 素材口是否真有图）');

    const providerId = String(ctx.params.providerId ?? '');
    const modelId = String(ctx.params.modelId ?? '');
    // 去默认 agnes：provider/model 未选择 → 直接报错（不瞎跑）
    if (!providerId && !modelId) {
      throw new Error('ImageBgRemoveNode: 请选择 Provider（本节点不默认 agnes；选什么模型就是什么模型在工作）。可在节点参数里选 GPT/Qwen/Seedream/FLUX 或 Local Mock。');
    }

    const removeWatermark = String(ctx.params.removeWatermark ?? 'true') !== 'false';
    const removeGrid = String(ctx.params.removeGrid ?? 'true') !== 'false';
    const promptInput = ctx.inputs.get('prompt');
    const userPrompt = String(promptInput?.value ?? '').trim();
    const parts: string[] = [];
    parts.push('产品摄影');
    if (removeWatermark) parts.push('去除所有水印、logo、促销文字');
    if (removeGrid) parts.push('去除多宫格拼接边框，只保留单一产品主体');
    parts.push('白色纯背景，产品居中，光影自然，电商主图风格');
    if (userPrompt) parts.push(userPrompt);
    const cleanPrompt = parts.join('，');

    const providerReg = ProviderRegistry.getInstance();
    const routedProvider = _routeProviderByModelId(providerId, modelId, 'image');
    const provider = providerReg.get(routedProvider);
    if (!provider) {
      const available = providerReg.list().map(p => p.providerId).join(', ');
      throw new Error(`ImageBgRemoveNode: Provider "${routedProvider}" 不可用（缺对应 API Key？）。可用: ${available || '无'}`);
    }

    const size = String(ctx.params.size ?? '1024x1024');

    // ── 输入图尺寸归一化 ──
    // provider（DashScope 万相系列等）对输入图有 512~4096px 硬约束，
    // 小于 512 的选品缩略图/截图会被 API 直接拒（实测 InvalidParameter）。
    // 这里送 API 前统一归一化，从根上消除该类失败。
    const { ref: finalImageRef, note: sizeNote } = await normalizeInputImage(originalUrl);
    console.log(`[ImageBgRemoveNode] 输入图处置: ${sizeNote}`);

    const result = await provider.execute(
      {
        prompt: cleanPrompt,
        image: { url: finalImageRef, type: DataType.IMAGE },
        // 抠图场景：用官方推荐的 description_edit_with_mask（需 mask_image_url）
        // 当前节点无 mask 输入，先透传空值；若百炼支持纯 prompt 驱动的去背景，则 function='' 时默认 description_edit
        editFunction: '',  // TODO: 若有 rembg 生成的 mask，可在此处传入 mask_image_url
        maskImage: null,   // 预留 mask 输入，二期接入 rembg 本地抠图
        params: { size, n: 1 },
        modelConfig: { modelId: modelId || 'image-bg-remove', providerId: routedProvider, type: 'image' },
      },
      {},
    );

    if (!result.success || !result.result) {
      // 把真实上下文（provider/model/输入图尺寸处置）透出来，避免只看到笼统的"抠图失败"
      throw new Error(
        `ImageBgRemoveNode: 抠图失败（provider=${routedProvider}, model=${modelId || '(默认)'}, 输入图处置=${sizeNote}）- ${result.error ?? 'provider 无返回'}`,
      );
    }
    const output = result.result.output as any;
    const url = typeof output?.value === 'object'
      ? ((output.value?.url ?? ''))
      : String(output?.value ?? '');
    const nr = new Map<string, NodeResult>();
    nr.set('result', {
      portId: 'result', type: DataType.RESULT,
      value: { url, cleanSubject: true, originalUrl, prompt: cleanPrompt, providerId: routedProvider, modelId },
      metadata: { provider: routedProvider, modelId, method: 'ai-inpainting', inputImageNote: sizeNote },
    });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: result.success ? 'success' : 'failed' });
    return nr;
  }
}
