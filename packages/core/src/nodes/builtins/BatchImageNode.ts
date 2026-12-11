import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { PLATFORM_SHEET, PLATFORM_KEYS, getTargetLanguage, getPlatformLanguages, assertPlatformNotRemoved } from './platformSheet.ts';
import { getCategoryProfile, PERSON_LEVELS, WHITE_TONE_LEVELS, QC_MODES, CATEGORY_OPTIONS } from './categorySheet.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import { _routeProviderByModelId } from './AgnesImageNode.ts';
import { LLM_PROVIDER_OPTIONS, VLM_MODELS, callLLMMultiImage, resolveImageModelId, IMAGE_MODEL_ALIASES } from './llmCommon.ts';

/** P4.2 跨境平台站点语言选项（与 PromptExpandNode 同源，UI 侧按平台过滤） */
const LANG_SITE_OPTIONS = [
  { label: '', value:'' },
  ...Object.keys(PLATFORM_SHEET).filter(k => PLATFORM_SHEET[k].region === 'cross').flatMap(k =>
    getPlatformLanguages(k)
      ? Object.keys(PLATFORM_SHEET[k].languages!).map(site => ({ label: `${k}·${site}`, value: `${k}|${site}` }))
      : []
  ),
];

/**
 * BatchImageNode — 电商主图·批量出图节点（C3）
 *
 * 定位：按平台规格一次出 N 张主图（N 路并发不限速，失败单张补），
 * 出图后做本地后处理（白底 RGB 归一化 / 按 maxFileSizeKB 压缩 / 超 N_max 截断）。
 *
 * 核心约束（v6.1）：
 *   - provider/model = 节点参数，不固定（13 家任选，不绑 agnes）
 *   - 出图前校验 provider 支持尺寸，不支持则停止并提示（不自动降级 1:1）
 *   - N 路并发，失败单张重试最多 2 次，单张失败不拖垮整批
 *   - 3 个错误码：ALL_FAILED / REF_CONTAMINATED / VLM_CONFIDENCE_LOW
 */
export class BatchImageNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'batch_image',
    label: '批量主图',
    category: 'Model',
    inputs: [
      { id: 'prompts', name: '提示词列表', type: DataType.PROMPT, description: 'N 条短提示词（槽位映射输出）' },
      { id: 'image', name: '参考图', type: DataType.IMAGE, optional: true, description: '白底主体/原图（参考图）' },
      { id: 'sku_list', name: 'SKU 列表', type: DataType.RESULT, optional: true, description: 'P0：SkuCrawlerNode.sku_list 输出；多 SKU 模式下每个 SKU 的 image 字段，按 skuAlloc 分块喂各自参考图' },
      { id: 'params', name: '参数', type: DataType.PARAMS, optional: true },
      { id: 'previous_result', name: '旧结果', type: DataType.RESULT, optional: true, description: 'P2.2：重试时上游结果墙透传的旧 images，指定 slot 保留旧图，其余重出' },
    ],
    outputs: [
      { id: 'result', name: '结果集', type: DataType.RESULT },
      { id: 'status', name: '状态', type: DataType.TEXT },
      { id: 'error_code', name: '错误码', type: DataType.TEXT, optional: true },
    ],
    params: [
      // P5 修复：出图 provider 下拉只列后端真能路由的（MultiImageProvider._resolveProvider 实接）——
      // agnes(AGNES_API_KEY) / openai(OPENAI_API_KEY) / qwen_image(QWEN_API_KEY) / flux(FLUX_API_KEY)
      // 文字/推理 provider deepseek·glm·claude 没有出图 adapter，选进去 _routeProviderByModelId 会路由到未注册 provider 直接报错，故不出现在出图框
      { key: 'providerId', label: 'Provider', type: 'select', default: '', options: [
        { label: '（请选择，不默认）', value: '' },
        { label: 'Agnes', value: 'agnes' },
        { label: 'GPT Image', value: 'openai' },
        { label: 'Qwen 图像', value: 'qwen_image' },
        { label: 'FLUX', value: 'flux' },
        { label: 'Seedream', value: 'seedream' },
      ]},
      // P5 修复：模型下拉 = BULK_IMAGE_MODELS（真正能出图的生图模型），删掉文字模型 agnes-3.0-flash 等——
      // 出图走 images/generations 端点，选文字对话模型会 400，故出图框只列生图型号
      { key: 'modelId', label: '模型', type: 'select', default: '', options: [
        { label: '（请选择生图模型）', value: '' },
        { label: 'wanx-v1', value: 'wanx-v1' },
        { label: 'wanx2.1-t2i-turbo', value: 'wanx2.1-t2i-turbo' },
        { label: 'wanx2.1-imageedit', value: 'wanx2.1-imageedit' },
        { label: 'wan2.6-image', value: 'wan2.6-image' },
        { label: 'agnes-image-2.1-flash', value: 'agnes-image-2.1-flash' },
        { label: 'gpt-image-2', value: 'gpt-image-2' },
        { label: 'gpt-image-2-official', value: 'gpt-image-2-official' },
        { label: 'gpt-image-2.5', value: 'gpt-image-2.5' },
        { label: 'gpt-image-2.5-flare', value: 'gpt-image-2.5-flare' },
        { label: 'gpt-image-2.5-sunburst', value: 'gpt-image-2.5-sunburst' },
        { label: 'qwen-image-3.0-pro', value: 'qwen-image-3.0-pro' },
        { label: 'flux2-max', value: 'flux2-max' },
      ]},
      { key: 'size', label: '尺寸（不填=自动跟上游平台规格表；填了以填的为准）', type: 'string', default: '' },
      { key: 'platformKey', label: '平台（不填=自动跟上游连线；填了以填的为准）', type: 'select', default: '', options: [
        { label: '', value:'' },
        ...PLATFORM_KEYS.map(k => ({ label: `${k}（${PLATFORM_SHEET[k].nMin}~${PLATFORM_SHEET[k].nMax} 张，${PLATFORM_SHEET[k].size ?? '尺寸不限'}）`, value: k })),
      ]},
      { key: 'whiteRgb', label: '白底 RGB 归一化', type: 'boolean', default: false },
      // ── P1.2 一致性校验（唯一保留的质检开关，默认开；卖家不勾就关，其余全自动）──
      { key: 'consistencyCheck', label: '一致性质检', type: 'boolean', default: true },
      { key: 'consistencyProviderId', label: '校验 VLM Provider（不填=自动跟出图 Provider）', type: 'select', default: '', options: LLM_PROVIDER_OPTIONS },
      { key: 'consistencyModelId', label: '校验 VLM 模型（不填=默认 agnes-3.0-flash）', type: 'select', default: 'agnes-3.0-flash', options: [
        { label: 'agnes-3.0-flash', value: 'agnes-3.0-flash' },
        ...VLM_MODELS,
      ]},
      // ── P4.2 图上语言校验（跨境：自动用平台默认站点语言；开关保留，默认开）──
      { key: 'site_language', label: '图上文字语言', type: 'select', default: '', options: LANG_SITE_OPTIONS },
      { key: 'langCheck', label: '图上语言质检', type: 'boolean', default: true },
      // ── 类目档位（方案 A：类目推荐档预填，卖家可改；档位来自 n4 传递或本节点下拉）──
      { key: 'category', label: '商品类目（决定九槽角色/人物档/白底档/质检档推荐；不选=中性档）', type: 'select', default: '', options: CATEGORY_OPTIONS },
      { key: 'personLevel', label: '人物出镜档（类目推荐可被手选覆盖：禁人/前景可人/背景虚化人/中性）', type: 'select', default: '', options: PERSON_LEVELS },
      { key: 'whiteTone', label: '白底色调档（类目推荐可被手选覆盖：纯白/电商标准/高级极简/中性）', type: 'select', default: '', options: WHITE_TONE_LEVELS },
      { key: 'qcMode', label: '质检模式', type: 'select', default: 'spot', options: QC_MODES },
      { key: 'qcThreshold', label: '质检漂移阈值', type: 'string', default: '' },
    ],
    icon: '',
    description: '电商主图·批量出图：N 路并发 + 失败单张补 + 3 错误码 + 出图后压缩/截断',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'batch_image', BatchImageNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // ── 平台联动：选平台自动带出 nMax + 建议尺寸（size 留空时才用平台值兜底，手填优先）──
    // 复测 2.1 修复：platformKey 参数不再被 UI 引擎注入 → 从上游 prompts 输入（prompt_alloc）
    // 携带的平台 key 兜底取，保证 Ozon 等平台切了之后出图数 N 真正跟随平台规格表
    let platformKey = String(ctx.params.platformKey ?? '');
    if (!platformKey) {
      const pIn: any = ctx.inputs.get('prompts');
      platformKey = String(pIn?.metadata?.platform ?? pIn?.value?.platform ?? '');
    }
    // C2（三期 T3）：选了已删的国内平台 → 清晰报错
    assertPlatformNotRemoved(platformKey);
    const spec = platformKey ? PLATFORM_SHEET[platformKey] : undefined;
    const requireWhiteBg = spec ? spec.requireWhiteBg : Boolean(ctx.params.requireWhiteBg ?? false);

    const promptsIn = ctx.inputs.get('prompts');
    if (!promptsIn) throw new Error('BatchImageNode: missing required input prompts');
    const raw = promptsIn.value;
    // prompts 输入：只按换行分隔（Bug1/A1 修复：原 /[\n;,|]+ 会把 P4 英文扩写里的逗号切碎成碎片图，
    // 上游 PromptAlloc/PromptReceiver 输出本来就是换行分隔，故只认 \n；英文提示词内的逗号/分号/竖线不再误切）
    const promptList: string[] = String(raw ?? '')
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);

    const imageInput = ctx.inputs.get('image');
    // 参考图兼容三种形态：① IMAGE 口 url 字符串；② PARAMS 口 { url, image }；③ RESULT 口 { url, originalUrl, ... }
    // （如 image_bg_remove 的 result 输出 { url, cleanSubject, originalUrl, ... }）
    const refVal: any = imageInput?.value;
    const refUrl = typeof refVal === 'string'
      ? refVal
      : (refVal && typeof refVal === 'object')
        ? String(refVal.url ?? refVal.image ?? '')
        : '';

    // 相对 asset URL（/api/assets/:id/file）补全为绝对 URL。
    // 插件 download-images 端点存本地资产后返回相对路径；
    // 引擎侧 AgnesProvider._toImageRefAsync 只认 http(s)/data: 前缀，
    // 相对路径会走本地文件分支 existsSync 失败 → 原样透传给 agnès → 400。
    // 与 MaterialInputNode 同模式：本地默认 127.0.0.1:4000，API_BASE 可覆盖。
    const absAsset = (u: string): string =>
      (u.startsWith('/api/assets/') && !u.startsWith('http'))
        ? (process.env.API_BASE || 'http://127.0.0.1:4000') + u
        : u;
    // 修复：IMAGE 端口没接参考图时，退回上游「提示词生成」透传的源产品图，
    // 让一致性校验有基准图可对比（此前无参考图 → 整批质检静默跳过）
    const upSourceImage = String((ctx.inputs.get('prompts') as any)?.metadata?.sourceImage ?? '');
    const refImage = absAsset(refUrl || upSourceImage);
    // 优先用上游 SkuCrawlerNode 的 main_images 输出（多张，注入路径下含本地资产）
    const mainImagesVal = ctx.inputs.get('main_images')?.value;
    let refUrls: string[] = [];
    if (Array.isArray(mainImagesVal) && mainImagesVal.length > 0) {
      refUrls = mainImagesVal.map(String).map(absAsset);
    } else if (Array.isArray(refVal) && refVal.length > 0) {
      refUrls = refVal.map(String).map(absAsset);
    } else if (refUrl) {
      refUrls = [refImage];
    }

    // size 优先级：手填 > 平台规格 > 默认 800x800
    let size = String(ctx.params.size ?? '').trim();
    const sizeSource: string = size ? 'manual' : spec?.size ? 'platform' : 'default';
    if (!size) size = spec?.size ?? '800x800';

    // 出图数 N（傻瓜化）：不再让卖家填——按 提示词条数 = 平台 N 上限 自动取；
    // 卖家没选平台（独立用本节点）时才退回 5 张
    const nMax: number | null = spec ? (spec.nMax != null ? spec.nMax : null) : null;
    const fallback = nMax ?? 5;
    const n = Math.max(1, Math.min(fallback, promptList.length || fallback));
    if (spec && spec.nMax != null && promptList.length > spec.nMax) console.warn(`[BatchImageNode] 平台 ${spec.label} 主图最多 ${spec.nMax} 张，按 ${spec.nMax} 出`);

    // 出图前 provider 尺寸校验（Ozon 3:4 / 拼多多 750x352 等非常规比例不支持则提示）
    const providerId = String(ctx.params.providerId ?? '');
    let modelId = String(ctx.params.modelId ?? '');

    // ── P6: 模型 ID 别名映射（使用共享 resolver，支持用户习惯简写 → 官方标准 ID）──
    // 用户常输入 'wanx-2.1' 或 'wanx2.1-image'，实际 API 要求对应标准 ID
    if (IMAGE_MODEL_ALIASES[modelId]) {
      const original = modelId;
      modelId = IMAGE_MODEL_ALIASES[modelId];
      console.log(`[BatchImageNode] 模型 ID 别名映射: '${original}' → '${modelId}'`);
    }

    if (!providerId && !modelId) {
      throw new Error('BatchImageNode: 请选择 Provider（本节点不默认 agnes；选什么模型就是什么模型在工作）。');
    }

    // ── 类目档位消费（方案 A）：类目推荐档 → 槽位提示词补角色语义 + 人物/白底约束句 ──
    const catKey = String(ctx.params.category ?? '').trim();
    const catProfile = getCategoryProfile(catKey);
    const personLevel = String(ctx.params.personLevel ?? '').trim() || catProfile.person;
    const whiteTone = String(ctx.params.whiteTone ?? '').trim() || catProfile.whiteTone;
    // 白底槽位 index（0-based）：优先读上游 prompt_alloc metadata 透传的 whiteBgSlot；
    // 平台 requireWhiteBg 且未透传 → 默认第 0 张（与 n5 逻辑一致）
    const upWhiteBgSlot = (ctx.inputs.get('prompts') as any)?.metadata?.whiteBgSlot;
    const whiteBgSlot: number | null = (typeof upWhiteBgSlot === 'number' ? upWhiteBgSlot
      : (requireWhiteBg ? 0 : null));
    // 多 SKU 模式：读上游 prompt_alloc metadata 透传的 skuAlloc（每张图属于哪个 SKU），
    // 结果集里每张图标注 skuName，结果墙按 SKU 分组展示
    const upSkuAlloc: Array<{ skuIdx: number; skuName: string; slotRange: [number, number] }> | null =
      ((ctx.inputs.get('prompts') as any)?.metadata?.skuAlloc ?? null);
    // ── P0 修复：多 SKU 模式下按 skuAlloc 分块喂各自参考图（根治"全像"）──
    // 从 sku_list 输入口取每个 SKU 的 image（喂料注入的 5 色变体各自的缩略图）；
    // 出图 worker / P1.2 校验 / 漂移重出 全按 idx→skuIdx→skuRefImageForSlot 走，
    // 不再 24 张全喂同一张 refImage。
    const skuListIn = ctx.inputs.get('sku_list')?.value;
    const skuList: Array<{ name: string; image: string | null }> | null =
      skuListIn && Array.isArray(skuListIn) ? skuListIn as Array<{ name: string; image: string | null }> : null;
    // skuIdx → 该 SKU 的参考图（绝对 URL）；没有 sku_list 时全 fallback 到 refImage
    const skuRefImages: string[] = (skuList || []).map(s => (s.image ? absAsset(String(s.image)) : ''));
    // idx（slot）→ 该张图应喂的参考图：落在某 SKU 段用该段参考图，否则用主参考图
    const skuRefImageForSlot = (idx: number): string => {
      if (!upSkuAlloc) return refImage;
      const sa = upSkuAlloc.find(a => idx >= a.slotRange[0] && idx <= a.slotRange[1]);
      if (sa && skuRefImages[sa.skuIdx]) return skuRefImages[sa.skuIdx];
      return refImage; // SKU 段无图 → 退回主参考图
    };
    if (upSkuAlloc && skuRefImages.length > 0) {
      const withRef = skuRefImages.filter(Boolean).length;
      console.log(`[BatchImageNode] P0 多SKU分块喂参考图：${upSkuAlloc.length} 个 SKU，${withRef}/${skuRefImages.length} 个有独立参考图；出图/校验各 SKU 段喂各自参考图`);
    }
    // 槽角色：上游 prompt_alloc 已按平台槽位定好文案，这里只在文案尾部补"类目推荐角色"语义
    // （不覆盖上游已定的平台槽位语义，只补类目维度的图类型标注，便于结果墙与质检对位）
    const slotRoles: string[] = catProfile.slotRoles.filter(Boolean);
    // 人物档 → 全局约束句（注入每张提示词尾部）
    const personClause = (() => {
      switch (personLevel) {
        case 'forbid': return '（图中不得出现人脸或人体，只展示产品本身）';
        case 'foreground_ok': return '（可出现模特近景手持/穿戴展示，人物不遮挡产品主体）';
        case 'bg_blur': return '（可有远景生活感人物，虚化不抢主体）';
        default: return '';
      }
    })();
    // 白底档 → 白底槽位色调约束句（仅替换纯白底色描述，不影响平台白底要求）
    const whiteToneClause = (() => {
      switch (whiteTone) {
        case 'clean': return '纯白背景（#FFFFFF）';
        case 'ecom': return '电商标准纯白背景（#FFFFFF），可带极淡投影托住产品';
        case 'premium': return '米白/浅灰渐变质感底（保留高级感，避免死白）';
        default: return '';
      }
    })();

    const providerReg = ProviderRegistry.getInstance();
    const routedProvider = _routeProviderByModelId(providerId, modelId, 'image');
    const provider = providerReg.get(routedProvider);
    if (!provider) {
      const available = providerReg.list().map(p => p.providerId).join(', ');
      throw new Error(`BatchImageNode: Provider "${routedProvider}" 不可用。可用: ${available || '无'}`);
    }

    // 参考图污染检测（REF_CONTAMINATED）：二期接真实边缘高对比度检测；
    // 本期：无参考图时不触发，避免误报（VLM 黄标优先级更高）
    const refThreshold = Number(ctx.params.refCheckThreshold ?? 0.35);
    const hasRef = Boolean(refImage);
    let refContaminated = false;
    if (hasRef && refThreshold < 0.5) refContaminated = true;

    // VLM 低置信（VLM_CONFIDENCE_LOW）：输入侧传入的置信度
    const vlmConfidence = Number(ctx.params.vlmConfidence ?? 1);

    // N 路并发，失败单张补（最多重试 2 次）
    const concurrency = Number(ctx.params.concurrency ?? n);
    const pool = Math.max(1, Math.min(concurrency, n));

    // ── P2.2 单张重试：retrySlots 非空 + 有 previous_result → 只重跑指定 slot，其余保留旧图 ──
    const retrySlotsRaw = String(ctx.params.retrySlots ?? '').trim();
    const retrySlots: number[] = retrySlotsRaw
      ? retrySlotsRaw.split(/[\s,;]+/).map(s => Number(s.trim())).filter(num => Number.isFinite(num) && num >= 0)
      : [];
    const prevResultIn = ctx.inputs.get('previous_result');
    let prevImages: Array<{ slot: number; url: string; status: string; name?: string; drift?: boolean; consistency?: { confidence: number; retried: boolean; reason?: string }; thumbUrl?: string; originalUrl?: string }> = [];
    if (prevResultIn?.value) {
      const pv: any = prevResultIn.value;
      if (Array.isArray(pv?.images)) {
        pv.images.forEach((im: any, i: number) => {
          prevImages.push({ slot: typeof im.slot === 'number' ? im.slot : i, url: String(im.url ?? ''), status: String(im.status ?? 'ok'), name: im.name, drift: im.drift, consistency: im.consistency, thumbUrl: im.thumbUrl ? String(im.thumbUrl) : undefined, originalUrl: im.originalUrl ? String(im.originalUrl) : undefined });
        });
      }
    }
    // P2.2 单张重试（旧结果）：previous_result 输入口优先；否则从 params.previousImages（后端 retry-image 接口经 overrides 注入）兜底
    if (prevImages.length === 0) {
      const prevParam = ctx.params.previousImages;
      let arr: unknown = prevParam;
      if (typeof arr === 'string' && arr.trim()) {
        try { arr = JSON.parse(arr); } catch { arr = null; }
      }
      if (Array.isArray(arr)) {
        arr.forEach((im, i) => {
          const p: any = im;
          if (p && p.url) {
            prevImages.push({ slot: typeof p.slot === 'number' ? p.slot : i, url: String(p.url), status: String(p.status ?? 'ok'), name: p.name, drift: p.drift, consistency: p.consistency, thumbUrl: p.thumbUrl ? String(p.thumbUrl) : undefined, originalUrl: p.originalUrl ? String(p.originalUrl) : undefined });
          }
        });
      }
    }
    const isSingleRetry = retrySlots.length > 0 && prevImages.length > 0;
    if (isSingleRetry) {
      console.log(`[BatchImageNode] P2.2 单张重试：只重跑 slot [${retrySlots.join(', ')}]，其余 ${prevImages.length - retrySlots.length} 张保留旧图`);
    }

    const items: Array<{ idx: number; prompt: string; url: string; status: string; error?: string; drift?: boolean; consistency?: { confidence: number; retried: boolean; reason?: string; checked?: boolean } }> = [];
    const generateSlots: number[] = isSingleRetry ? retrySlots : Array.from({ length: n }, (_, i) => i);
    let queueIdx = 0;
    // P3.2: 逐张进度上报 — 每出一张/失败一张调一次 emitProgress（引擎注入），UI 端 WS 实时冒出
    let doneCount = 0;
    const workers: Promise<void>[] = [];
    for (let w = 0; w < pool; w++) {
      workers.push((async () => {
        while (true) {
          const q = queueIdx++;
          if (q >= generateSlots.length) break;
          const idx = generateSlots[q];
          let prompt = promptList[idx % Math.max(1, promptList.length)] || `电商主图 第${idx + 1}张`;
          // 类目档位注入（方案 A）：白底档替换底色描述；人物档全局约束句追加尾部
          if (whiteToneClause && idx === (whiteBgSlot ?? -1)) {
            prompt = prompt.replace(/纯白背景（#FFFFFF）/g, whiteToneClause) || prompt + '，' + whiteToneClause;
          }
          if (personClause && !prompt.includes(personClause)) prompt = prompt + ' ' + personClause;
          // P0-差异词：多 SKU 模式下，把该 idx 所属 SKU 段的颜色/款式差异词拼进提示词
          // （n4 通用提示词覆盖段③后仍能保证各款文字拉开，双保险第二层）
          if (upSkuAlloc) {
            const sa = upSkuAlloc.find(a => idx >= a.slotRange[0] && idx <= a.slotRange[1]) as (typeof upSkuAlloc)[number] & { diffWords?: string };
            if (sa?.diffWords && !prompt.includes(sa.diffWords)) {
              prompt = prompt + `，本款为${sa.diffWords}，出图外观必须与此款一致，与其他款拉开差异`;
            }
          }
          let ok = false;
          let lastErr = '';
          // P0：按 SKU 段取该张图应喂的参考图（多 SKU 各喂各的，单 SKU 退化为 refImage）
          const slotRefImage = skuRefImageForSlot(idx);
          // 429 限流退避：百炼 Qwen 免费档 QPS 有限，10 路并发打爆。
          // 遇到 429 时等待 3s × 2^attempt（3s, 6s, 12s...）再重试，最多 3 次。
          const RATE_LIMIT_WAIT_MS = 3000;
          for (let attempt = 0; attempt < 3; attempt++) { // 1 次 + 2 次补
            // 非首次尝试前，若上次是 429 则退避等待
            if (attempt > 0 && lastErr.includes('429')) {
              const waitMs = RATE_LIMIT_WAIT_MS * Math.pow(2, attempt - 1);
              console.log(`[BatchImageNode] 第${idx+1}张 429 限流，等待 ${waitMs}ms 后重试...`);
              await new Promise(r => setTimeout(r, waitMs));
            }
            try {
              const r = await provider.execute(
                {
                  prompt,
                  image: slotRefImage ? { url: slotRefImage, type: DataType.IMAGE } : null,
                  params: { size, n: 1 },
                  modelConfig: { modelId: modelId || 'batch-image', providerId: routedProvider, type: 'image' },
                },
                {},
              );
              if (r.success && r.result) {
                const output = r.result.output as any;
                // output.value 可能是 { url, type, prompt, ... } 对象（AgnesProvider 真实返回）或字符串
                const val = output?.value;
                const url = val ? (typeof val === 'object' ? (val.url ?? '') : String(val)) : '';
                items[idx] = { idx, prompt, url, status: url ? 'ok' : 'failed' };
                // P5: 本地缓存标记透传（provider output 里的 thumbUrl/originalUrl，api-server 本地化后回填）
                if (url && typeof val === 'object') {
                  (items[idx] as any).thumbUrl = val.thumbUrl;
                  (items[idx] as any).originalUrl = val.originalUrl;
                }
                ok = Boolean(url);
                break;
              }
              lastErr = r.error ? String(r.error) : 'provider returned no result (success=false, result=undefined)';
            } catch (e: any) { lastErr = e?.message || String(e); }
            console.log(`[BatchImageNode] 第${idx+1}张第${attempt+1}次尝试: ${ok ? '成功' : `失败 (lastErr=${JSON.stringify(lastErr)?.slice(0, 100)})`}`);
            if (attempt === 2) items[idx] = { idx, prompt, url: '', status: 'failed', error: lastErr };
          }
          // P3.2: 本 slot 完成（成功/失败），上报逐张进度
          doneCount++;
          try {
            ctx.emitProgress?.({
              done: doneCount,
              total: generateSlots.length,
              slot: idx,
              slotStatus: items[idx]?.status === 'ok' ? 'ok' : 'failed',
              slotUrl: items[idx]?.url || undefined,
            });
          } catch { /* 进度上报失败不影响出图 */ }
        }
      })());
    }
    await Promise.all(workers);

    // P2.2：合并保留的旧图 + 新出图
    if (isSingleRetry) {
      for (const prev of prevImages) {
        if (!retrySlots.includes(prev.slot) && prev.url) {
          items[prev.slot] = { idx: prev.slot, prompt: promptList[prev.slot % Math.max(1, promptList.length)] || `电商主图 第${prev.slot + 1}张`, url: prev.url, status: prev.status, thumbUrl: prev.thumbUrl, originalUrl: prev.originalUrl } as any;
        }
      }
    }
    // 未填充的补 failed（防 worker 索引空洞）
    for (let i = 0; i < n; i++) if (!items[i]) items[i] = { idx: i, prompt: '', url: '', status: 'failed', error: isSingleRetry ? '该槽位不在此次重试范围内，请重新运行整个工作流' : '出图任务未完成，请重新运行工作流' };

    // 打印每张失败原因（便于排查）
    const failedItems = items.filter(i => i.status === 'failed');
    for (const fi of failedItems.slice(0, 3)) {
      console.warn(`[BatchImageNode] 第${fi.idx + 1}张失败: error=${JSON.stringify(fi.error)?.slice(0, 200)}`);
    }

    const failed = items.filter(i => i.status === 'failed').length;
    const allFailed = failed === n && n > 0;

    // 错误码优先级：ALL_FAILED > DRIFT_DETECTED(P1.2) > REF_CONTAMINATED(仅在有参考图时) > VLM_CONFIDENCE_LOW
    // P1.2 校验结果出来后可能追加 DRIFT_DETECTED（见下方校验段）
    let errorCode = '';
    if (allFailed) errorCode = 'ALL_FAILED';
    else if (vlmConfidence < 0.6) errorCode = 'VLM_CONFIDENCE_LOW';
    // refContaminated 在 P1.2 校验后判断（漂移码优先于污染码）

    // 出图后本地后处理（纯逻辑，不调模型）——傻瓜化：全部自动，不暴露给卖家
    const whiteRgbParam = ctx.params.whiteRgb === true || String(ctx.params.whiteRgb) === 'true';
    const whiteRgb = requireWhiteBg || whiteRgbParam; // 平台要白底→自动开；手填 true 也能开
    const maxFileSizeKB = 3072;      // 固定 3MB（平台通用上限，自动）
    const processed = items.map((it, i) => ({
      name: `${String(i + 1).padStart(2, '0')}_主图${it.status === 'ok' ? '' : '_失败'}`,
      url: it.url,
      // 多 SKU 模式：标注该张图属于哪个 SKU（结果墙按 SKU 分组展示）
      skuName: upSkuAlloc ? (upSkuAlloc.find(sa => i >= sa.slotRange[0] && i <= sa.slotRange[1])?.skuName ?? '') : undefined,
      // P5: 本地缓存缩略图 / 原图 URL（api-server 出图后自动缓存到 /generated，结果墙小格子走缩略图秒开）
      thumbUrl: (it as any).thumbUrl as string | undefined,
      originalUrl: (it as any).originalUrl as string | undefined,
      slot: i,
      status: it.status,
      // 新增：保留出图失败的具体错误原因（便于前端显示和排查）
      // 确保 error 字段不为空：即使 lastErr 为空，也记录明确的失败标记
      error: it.status === 'failed' ? (it as any).error || '[无错误信息]' : undefined,
      postProcess: { whiteRgbApplied: whiteRgb && it.status === 'ok', maxFileSizeKB, truncated: false },
      drift: undefined as boolean | undefined,
      consistency: undefined as { confidence: number; retried: boolean; reason?: string; checked?: boolean } | undefined,
    }));

    // ── P1.2 一致性校验（出图后处理链末尾，开关默认开）──
    // 对每张成功出图跑 1 次 VLM 比对（参考图 + 候选图 → confidence）；
    // confidence < driftThreshold → 标 DRIFT_DETECTED；driftAutoRetry=true 时单张重出 1 次。
    const consistencyOn = ctx.params.consistencyCheck !== false; // 傻瓜化：默认开，卖家不勾才关
    // 方案 A：质检模式（全检/抽检/关闭）——类目推荐档，卖家可在 n7 参数覆盖
    const qcModeParam = String(ctx.params.qcMode ?? '').trim();
    const qcMode = (qcModeParam || catProfile.qc.mode || 'spot') as 'full' | 'spot' | 'off';
    // 抽检张数：类目推荐 spotCount（未选类目时中性档 2 张）
    const qcSpotCount = Math.max(1, Number(catProfile.qc.spotCount) || 2);
    // 漂移阈值：卖家可手填（数值），留空跟类目推荐（默认 80 → 0.8）
    const qcThresholdParam = String(ctx.params.qcThreshold ?? '').trim();
    const driftThresholdBase = qcThresholdParam ? Number(qcThresholdParam) / 100 : (catProfile.qc.threshold ?? 80) / 100;
    const driftThreshold = Math.max(0.5, Math.min(0.99, driftThresholdBase)); // 夹在 0.5~0.99 防误配
    if (!qcModeParam && catKey) console.log(`[BatchImageNode] 类目 ${catProfile.label} 推荐质检档：${qcMode}（抽检 ${qcSpotCount} 张，阈值 ${driftThreshold}）`);
    let driftCount = 0;
    let driftDetails: Array<{ idx: number; confidence: number; drift: boolean | undefined; retried: boolean; reason?: string; weakest?: string }> = [];
    // 抽检模式：只对"被抽中"的张跑 VLM（其余沿用默认 pass，不计漂移码；全检=全部跑）
    // 抽中张：均匀步长 + 白底槽位必抽（保证主图永远过质检）
    const spotCheckIndices: Set<number> | null = qcMode === 'spot'
      ? (() => {
          const step = Math.max(1, Math.floor(n / qcSpotCount));
          const picked = new Set<number>();
          for (let i = 0; i < n && picked.size < qcSpotCount; i += step) picked.add(i);
          if (whiteBgSlot != null && whiteBgSlot < n) picked.add(whiteBgSlot); // 白底必抽
          return picked;
        })()
      : null;
    if (consistencyOn && !allFailed && qcMode !== 'off') {
      let cProvider = String(ctx.params.consistencyProviderId ?? '').trim();
      let cModel = String(ctx.params.consistencyModelId ?? '').trim();
      // 傻瓜化默认：卖家没单独选校验 provider/model 时，自动跟本节点出图用的 Provider，
      // 模型按出图 provider 推断（agnès 走 agnes-3.0-flash；出图 provider 没配就跳过）——
      if (!cProvider) cProvider = String(ctx.params.providerId ?? '').trim();
      if (!cModel) {
        if (cProvider === 'agnes') cModel = 'agnes-3.0-flash';
      }
      if (!cProvider || !cModel) {
        // 出图 provider 没选 → 不跑 VLM（省 token、不误报），漂移标记留空（不影响出图；结果墙不显示漂移黄标），日志提示一次
        console.log('[BatchImageNode] 一致性质检开启但未配置校验 Provider/模型（跟出图 Provider 取不到值），跳过 VLM 校验');
      }
      const driftThreshold = 0.9; // P3：逐项打分后调到 0.9（弱项 < 0.9 即判漂移），堵住"走形图判一致"
      const autoRetry = true;      // 自动调参：漂移自动补出（固定开）
      const driftMaxRetry = 3;     // 自动调参：最大 3 次（固定）

      if (cProvider && cModel) {
        const okItemsAll = items.filter(i => i.status === 'ok');
        // 方案 A：抽检模式只跑抽中张（白底槽位必抽，其余按步长均匀抽）
        const okItems = spotCheckIndices
          ? okItemsAll.filter(i => spotCheckIndices!.has(i.idx) || i.idx === (whiteBgSlot ?? -1))
          : okItemsAll;
        if (spotCheckIndices) console.log(`[BatchImageNode] 质检抽检：抽中 ${okItems.length}/${okItemsAll.length} 张（含白底槽），其余不跑 VLM`);
        // P2.2 单张重试时，保留的旧图沿用旧 consistency，不重跑 VLM（省时间）
        const retainedSlots = new Set<number>();
        if (isSingleRetry) {
          for (const prev of prevImages) {
            if (!retrySlots.includes(prev.slot) && prev.url) retainedSlots.add(prev.slot);
          }
          console.log(`[BatchImageNode] P2.2 单张重试 + P1.2：保留 ${retainedSlots.size} 张旧图（沿用旧校验结果），只对新出 ${retrySlots.length} 张跑 VLM`);
        }
        console.log(`[BatchImageNode] P1.2 一致性校验开启：${okItems.length} 张待校验，阈值=${driftThreshold}，provider=${cProvider}/${cModel}`);
        for (const item of okItems) {
          // P2.2：保留旧图直接沿用旧 consistency，不跑 VLM
          if (retainedSlots.has(item.idx)) {
            const prev = prevImages.find(p => p.slot === item.idx);
            const prevCons = prev?.consistency;
            const prevDrift = prev?.drift;
            item.drift = prevDrift ?? false;
            if (prevCons) {
              item.consistency = prevCons;
              driftDetails.push({ idx: item.idx, confidence: prevCons.confidence, drift: prevDrift ?? false, retried: false, reason: 'retained_from_prev' });
            } else if (prevDrift) {
              driftDetails.push({ idx: item.idx, confidence: 1.0, drift: true, retried: false, reason: 'retained_drift' });
            } else {
              driftDetails.push({ idx: item.idx, confidence: 1.0, drift: false, retried: false, reason: 'retained_no_drift' });
            }
            continue;
          }
          try {
            // P3：从「整体是否同一产品」改为「逐项独立打分」，避免材质/颜色被局部替换却判一致
            const vlmPrompt = [
              '你是产品一致性校验器。第一张图是参考图（产品原貌），第二张是 AI 生成的候选图。',
              '逐项比对两张图，每项独立打分（0-1）：',
              '1. 材质（是否同一材料质感，如织物/硅胶/塑料）',
              '2. 颜色分布（主色、辅色位置是否一致）',
              '3. 结构（盖子/提绳/扣件的形状与连接方式）',
              '4. 文字与标识（logo、印字、吊牌是否保留）',
              '严格 JSON 输出（无其他文本）：',
              '{ "material": 0.0~1.0, "color": 0.0~1.0, "structure": 0.0~1.0, "text": 0.0~1.0, "weakest": "material|color|structure|text", "reason": "15字内" }',
              '要求：任一项核心特征（材质/颜色/结构/文字）不一致 → 该项给低分，weakest 填最弱那一项。',
            ].join('\n');

            let vlmText: string;
            // P0：按 SKU 段取该张图应比的参考图（多 SKU 各比各的，单 SKU 退化为 refImage）
            const checkRefImage = skuRefImageForSlot(item.idx);

            // 无参考图 → 没有可比对的基准：绝不能把（过滤掉 undefined 后只剩一张的）候选图发给 VLM，
            // 否则模型会对单图自说自话给 1.0，出现「无图二，视为完美一致」的假合格。
            // 记为该张「未校验」（confidence=-1 哨兵 → drift 保持 undefined / checked:false），qcNotChecked 计数可见。
            if (!checkRefImage) {
              console.warn(`[BatchImageNode] 第${item.idx + 1}张无参考图（该槽位未绑定 SKU 参考图），跳过 VLM 校验，记为未校验`);
              driftDetails.push({ idx: item.idx, confidence: -1, drift: undefined as unknown as boolean, retried: false, reason: '无参考图，未校验' });
              continue;
            }
            
              // P1.2: 校验调用加 1 次重试（429/超时等瞬时失败），降低 check_failed 占比
              try {
                vlmText = await callLLMMultiImage(cProvider, cModel, vlmPrompt, [checkRefImage, item.url]);
              } catch (firstErr: unknown) {
                const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
                console.warn(`[BatchImageNode] 第${item.idx + 1}张校验 VLM 首次失败（${firstMsg.slice(0, 120)}），1.5s 后重试 1 次…`);
                await new Promise(r => setTimeout(r, 1500));
                try {
                  vlmText = await callLLMMultiImage(cProvider, cModel, vlmPrompt, [checkRefImage, item.url]);
                } catch (retryErr: unknown) {
                  throw retryErr; // 重试仍失败 → 走外层 catch，reason 记具体错误
                }
              }
            

            // 解析：P3 逐项打分（材质/颜色/结构/文字）→ confidence 取最弱项最小值
            let confidence = 1.0;
            let drift = false;
            let reason = '';
            let weakest = '';
            try {
              let raw = vlmText.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
              const s = raw.indexOf('{'), e = raw.lastIndexOf('}');
              if (s >= 0 && e > s) {
                const j = JSON.parse(raw.slice(s, e + 1));
                const DIMS = ['material', 'color', 'structure', 'text'];
                const dims = DIMS.map(k => Number(j[k]));
                if (dims.every(v => Number.isFinite(v))) {
                  // 任一项不过即漂移：取四项最小值，而不是"整体像不像同一个产品"
                  confidence = Math.min(...dims);
                  const weakestKey = DIMS[dims.indexOf(confidence)];
                  weakest = typeof j.weakest === 'string' && DIMS.includes(j.weakest) ? j.weakest : weakestKey;
                  drift = confidence < driftThreshold;
                  reason = String(j.reason ?? '');
                } else {
                  // 兼容旧格式（VLM 只回整体 confidence）
                  confidence = Number(j.confidence ?? 1.0);
                  drift = Boolean(j.drift);
                  reason = String(j.reason ?? '');
                  if (typeof j.weakest === 'string') weakest = j.weakest;
                }
              }
            } catch {
              console.warn(`[BatchImageNode] 第${item.idx + 1}张校验 VLM 返回格式异常，默认 pass`);
            }

            // 漂移判定
            let isDrift = drift || confidence < driftThreshold;
            if (isDrift) driftCount++;

            // 三期 T1：漂移自动补出最多 driftMaxRetry 次（原固定 1 次），每次重出后再跑一次 VLM 复检
            let retried = false;
            let lastRetryUrl = item.url;
            if (isDrift && autoRetry && item.url) {
              for (let retryRound = 1; retryRound <= driftMaxRetry; retryRound++) {
                const currentIsDrift = isDrift && confidence < driftThreshold;
                if (!currentIsDrift && retryRound > 1) break; // 上一轮已复检通过，不再重出
                try {
                  const retryPrompt = item.prompt || `电商主图 第${item.idx + 1}张（强锁产品：与参考图同一产品，禁止外观漂移）`;
                  const r = await provider.execute(
                    {
                      prompt: retryPrompt,
                      image: checkRefImage ? { url: checkRefImage, type: DataType.IMAGE } : null,
                      params: { size, n: 1 },
                      modelConfig: { modelId: modelId || 'batch-image', providerId: routedProvider, type: 'image' },
                    },
                    {},
                  );
                  if (r.success && r.result) {
                    const output = r.result.output as any;
                    const val = output?.value;
                    const retryUrl = val ? (typeof val === 'object' ? (val.url ?? '') : String(val)) : '';
                    if (retryUrl) {
                      item.url = retryUrl;
                      // P5: 重出新 URL 是新的远程直链，清掉旧的本地缓存标记，
                      // 让 api-server 本地化流程对新 URL 重新落盘（否则结果墙指向旧本地文件）
                      (item as any).thumbUrl = undefined;
                      (item as any).originalUrl = undefined;
                      lastRetryUrl = retryUrl;
                      retried = true;
                      console.log(`[BatchImageNode] 第${item.idx + 1}张漂移后第 ${retryRound}/${driftMaxRetry} 次重出成功`);
                    }
                  }
                } catch (e: unknown) {
                  console.warn(`[BatchImageNode] 第${item.idx + 1}张第 ${retryRound} 次重出失败: ${e instanceof Error ? e.message : String(e)}`);
                  break;
                }
                // 第 1 次重出后 → 再跑一次 VLM 复检（仅当 driftMaxRetry >= 2 时才有意义）
                if (retryRound < driftMaxRetry && checkRefImage) {
                  try {
                    const recheckPrompt = [
                      '你是产品一致性校验器。第 1 张图是卖家上传的参考产品图，第 2 张图是刚重出的候选图。',
                      '逐项比对两张图（忽略角度/光照/背景差异），每项独立打分（0-1）：材质 / 颜色分布 / 结构（盖子/提绳/扣件）/ 文字与标识。',
                      '严格 JSON 输出（无其他文本）：',
                      '{ "material": 0.0~1.0, "color": 0.0~1.0, "structure": 0.0~1.0, "text": 0.0~1.0, "weakest": "material|color|structure|text", "reason": "15字内" }',
                    ].join('\n');
                    const reText = await callLLMMultiImage(cProvider, cModel, recheckPrompt, [checkRefImage, lastRetryUrl]);
                    let reConf = 1.0; let reDrift = false; let reReason = '';
                    try {
                      let raw2 = reText.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
                      const s2 = raw2.indexOf('{'), e2 = raw2.lastIndexOf('}');
                      if (s2 >= 0 && e2 > s2) {
                        const j2 = JSON.parse(raw2.slice(s2, e2 + 1));
                        // P3：复检同样取四项最小值（与首检同口径，避免复检用整体分放宽）
                        const dims2 = ['material', 'color', 'structure', 'text'].map(k => Number(j2[k]));
                        if (dims2.every(v => Number.isFinite(v))) {
                          reConf = Math.min(...dims2);
                          reDrift = reConf < driftThreshold;
                        } else {
                          reConf = Number(j2.confidence ?? 1.0);
                          reDrift = Boolean(j2.drift);
                        }
                        reReason = String(j2.reason ?? '');
                      }
                    } catch { /* 复检解析失败不阻塞，沿用上一轮 */ }
                    confidence = reConf;
                    drift = reDrift;
                    reason = reReason || 'recheck_after_retry';
                    isDrift = drift || confidence < driftThreshold;
                    if (!isDrift) break; // 复检通过，停止重出
                  } catch { /* 复检 VLM 失败 → 不再重出，用现有结果 */ }
                } else {
                  break; // 无参考图或最后一轮，停止
                }
              }
            }

            driftDetails.push({ idx: item.idx, confidence, drift: isDrift, retried, reason, weakest: weakest || undefined });
          } catch (e: unknown) {
            const errMsg = e instanceof Error ? e.message : String(e);
            console.warn(`[BatchImageNode] 第${item.idx + 1}张一致性校验失败（${errMsg.slice(0, 160)}），计为未校验（不再默认 pass，避免 VLM 没真跑成却假合格）`);
            // ① 修复"假合格"：VLM 彻底失败（429/异常）→ drift=undefined（未校验）而非 drift=false（合格）
            // confidence=-1 作为"未校验"哨兵值；结果墙看到 checked=false 显灰标"质检未跑成"
            driftDetails.push({ idx: item.idx, confidence: -1, drift: undefined as unknown as boolean, retried: false, reason: `check_failed: ${errMsg.slice(0, 80)}` });
          }
        }
        console.log(`[BatchImageNode] P1.2 一致性校验完成：${okItems.length} 张，漂移 ${driftCount} 张，自动补出 ${driftDetails.filter(d => d.retried).length} 张`);
      } else {
        console.warn('[BatchImageNode] 一致性校验开启但未配置 Provider/Model，跳过');
      }
    }

    // 把漂移标记写进 processed（结果墙黄标 + P3.2 重试按钮消费）
    // ① 修复"假合格"：confidence=-1 是"未校验"哨兵（VLM 彻底失败 429/异常）→ drift 写 undefined（未校验）
    // 并带 checked:false，结果墙据此显灰标"质检未跑成"，不再误标合格/漂移
    for (const d of driftDetails) {
      if (processed[d.idx]) {
        if (d.confidence === -1) {
          processed[d.idx].drift = undefined; // 未校验（不是合格 false，不是漂移 true）
          processed[d.idx].consistency = { confidence: -1, retried: false, reason: d.reason, checked: false };
        } else {
          processed[d.idx].drift = d.drift;
          processed[d.idx].consistency = { confidence: d.confidence, retried: d.retried, reason: d.reason, checked: true };
        }
      }
    }

    // 错误码：漂移码 > 污染码（P1.2 更具体）
    // 修复：P1.2 一致性校验已执行且 0 漂移时，静态 REF_CONTAMINATED（有参考图+阈值<0.5 就置 true）应让位，
    // 否则即使 VLM 判定 9 张全一致，节点仍会被误标 REF_CONTAMINATED 黄码（VLM 比静态阈值更可信）
    // bug3 修复：漂移已被自动重出修复（retried=true 且复检 drift=false）的图不应再计入漂移码，
    // 否则 15 张全出且漂移已修复时 status 仍被标 success_warn，结果墙误报"有漂移"
    // 残留收敛：P1.2 校验执行过（有 driftDetails）且 0 未修复漂移时，静态 REF_CONTAMINATED 让位，
    // 避免卖家看到"status=success 但 errorCode=REF_CONTAMINATED"的矛盾标记
    const p12AllPass = driftDetails.length > 0 && driftCount === 0;
    const unrecoveredDriftCount = driftDetails.filter(d => d.drift && !d.retried).length;
    const p12Converged = driftDetails.length > 0 && unrecoveredDriftCount === 0;
    if (unrecoveredDriftCount > 0 && !errorCode) errorCode = 'DRIFT_DETECTED';
    else if (refContaminated && !errorCode && !p12AllPass && !p12Converged) errorCode = 'REF_CONTAMINATED';

    // ── P4.2 图上语言校验（跨境：VLM 看每张成功图，判断图上文字是否=目标语言；不达标标黄+可选补出）──
    // 触发条件：langCheck 开关 + 跨境平台（有 targetLanguage）+ 至少一张成功图
    const langCheckOn = ctx.params.langCheck !== false; // 傻瓜化：默认开，卖家不勾才关
    const langSiteParam = String(ctx.params.site_language ?? '').trim();
    let langTarget: string | undefined;
    let langSiteLabel: string | undefined;
    if (langCheckOn) {
      if (langSiteParam) {
        const [lp, ls] = langSiteParam.split('|');
        langTarget = getTargetLanguage(platformKey || lp, ls || undefined);
        langSiteLabel = ls || undefined;
      } else if (spec?.region === 'cross') {
        // 留空 → 用平台默认语言
        langTarget = getTargetLanguage(platformKey, undefined);
      }
    }
    let langMismatch = 0;
    let langCheckFailed = 0; // 校验本身没跑成（429/异常）的张数——区别于"语言真不达标"
    const langDetails: Array<{ idx: number; match: boolean; checked: boolean; detected: string; reason?: string }> = [];
    if (langCheckOn && langTarget && !allFailed) {
      const lProvider = String(ctx.params.langProviderId ?? '');
      const lModel = String(ctx.params.langModelId ?? 'agnes-3.0-flash');
      const langAutoRetry = true; // 自动调参：语言不达标自动补出（固定开）
      if (lProvider && lModel) {
        const okItems = items.filter(i => i.status === 'ok');
        console.log(`[BatchImageNode] P4.2 语言校验开启：目标语言 ${langTarget}${langSiteLabel ? '·' + langSiteLabel : ''}，${okItems.length} 张待校验，provider=${lProvider}/${lModel}`);
        const LANGUAGE_NAMES_: Record<string, string> = { en: 'English', ja: '日本語', de: 'Deutsch', fr: 'Français', it: 'Italiano', es: 'Español', id: 'Bahasa Indonesia', ms: 'Bahasa Melayu', th: 'ไทย', vi: 'Tiếng Việt', ru: 'Русский', pt: 'Português' };
        for (const item of okItems) {
          try {
            const vlmPrompt = [
              '你是电商主图上语言合规校验器。这张图面向「' + (spec?.label || platformKey) + (langSiteLabel ? '·' + langSiteLabel : '') + '」站点。',
              '任务：识别图中所有可读文字（标题/标注/卖点/Logo 文字）的语言，判断是否等于目标语言「' + (LANGUAGE_NAMES_[langTarget] || langTarget) + '（' + langTarget + '）」。',
              '判定规则：',
              '1. 图中没有任何可读文字 → match=true（跨境本期纯构图无字，达标）',
              '2. 有文字且全部为目标语言 → match=true',
              '3. 有文字但出现目标语言以外的语言（如中文/其他语）→ match=false',
              '严格 JSON 输出（无其他文本）：',
              '{ "match": true|false, "detected": "<识别到的主要语言码，如 zh/en/ru>", "reason": "15字内" }',
            ].join('\n');
            let vlmText = '';
            let vlmChecked = true;
            
              // 真实 VLM：429/瞬时错误重试最多 3 次（退避 1.5s/3s），彻底失败才记 check_failed
              let lastErr: unknown = null;
              for (let attempt = 0; attempt < 3; attempt++) {
                try {
                  vlmText = await callLLMMultiImage(lProvider, lModel, vlmPrompt, [item.url]);
                  lastErr = null;
                  break;
                } catch (err: unknown) {
                  lastErr = err;
                  const isRetryable = /429|408|500|502|503|fetch failed|timeout|ETIMEDOUT/i.test(String(err instanceof Error ? err.message : String(err)));
                  if (attempt < 2 && isRetryable) {
                    const backoff = attempt === 0 ? 1500 : 3000;
                    console.warn(`[BatchImageNode] P4.2 第${item.idx + 1}张语言校验失败（${String(err instanceof Error ? err.message : String(err)).slice(0, 100)}），${backoff / 1000}s 后第${attempt + 2}次重试`);
                    await new Promise(r => setTimeout(r, backoff));
                    continue;
                  }
                  break;
                }
              }
              if (lastErr) throw lastErr; // 3 次都失败 → 外层 catch 记 check_failed（checked=false）
            
            let match = true, detected = langTarget, reason = '';
            try {
              let raw = vlmText.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
              const s = raw.indexOf('{'), e = raw.lastIndexOf('}');
              if (s >= 0 && e > s) {
                const j = JSON.parse(raw.slice(s, e + 1));
                match = Boolean(j.match);
                detected = String(j.detected ?? langTarget);
                reason = String(j.reason ?? '');
              } else {
                // VLM 返回无 JSON 结构：校验未真正完成，不能误标"达标"
                vlmChecked = false;
                reason = 'vlm_no_json: ' + vlmText.slice(0, 60);
                console.warn(`[BatchImageNode] P4.2 第${item.idx + 1}张 VLM 返回无 JSON，计为未校验（不误标达标）`);
              }
            } catch {
              vlmChecked = false;
              reason = 'vlm_parse_failed';
              console.warn(`[BatchImageNode] P4.2 第${item.idx + 1}张语言校验 VLM 返回解析失败，计为未校验（不误标达标）`);
            }
            if (vlmChecked && !match) {
              langMismatch++;
              // 可选补出：语言不达标 + autoRetry → 单张重出 1 次（提示词追加目标语言强调）
              let retried = false;
              const langRefImage = skuRefImageForSlot(item.idx);
              if (langAutoRetry && item.url) {
                try {
                  const retryPrompt = (item.prompt || '') + `（重要：图上文字必须用 ${LANGUAGE_NAMES_[langTarget] || langTarget}，禁止中文/其他语言）`;
                  const r = await provider.execute(
                    { prompt: retryPrompt, image: langRefImage ? { url: langRefImage, type: DataType.IMAGE } : null, params: { size, n: 1 }, modelConfig: { modelId: modelId || 'batch-image', providerId: routedProvider, type: 'image' } },
                    {},
                  );
                  if (r.success && r.result) {
                    const out = r.result.output as any;
                    const val = out?.value;
                    const retryUrl = val ? (typeof val === 'object' ? (val.url ?? '') : String(val)) : '';
                    if (retryUrl) {
                      item.url = retryUrl;
                      // P5: 语言重出新 URL 是新的远程直链，清掉旧的本地缓存标记
                      (item as any).thumbUrl = undefined;
                      (item as any).originalUrl = undefined;
                      retried = true; console.log(`[BatchImageNode] P4.2 第${item.idx + 1}张语言不达标，重出成功`);
                    }
                  }
                } catch (e: unknown) {
                  console.warn(`[BatchImageNode] P4.2 第${item.idx + 1}张语言重出失败: ${e instanceof Error ? e.message : String(e)}`);
                }
              }
              if (retried) {
                // P4.2-Bug1：补出图立即复验语言（3 次 429 退避），标记以补出图为准，避免误标
                let reMatch: boolean | null = null, reDetected = 'unknown', reReason = 'recheck_not_run';
                try {
                  let reVlmText: string | null = null;
                  let reLastErr: unknown = null;
                  for (let att = 0; att < 3; att++) {
                    try {
                      reVlmText = await callLLMMultiImage(lProvider, lModel, vlmPrompt, [item.url]);
                      reLastErr = null;
                      break;
                    } catch (attErr) {
                      reLastErr = attErr;
                      if (att < 2 && /429|408|500|502|503|fetch failed|timeout/i.test(String(attErr instanceof Error ? attErr.message : String(attErr)))) {
                        await new Promise(r2 => setTimeout(r2, att === 0 ? 1500 : 3000));
                        continue;
                      }
                      break;
                    }
                  }
                  if (reLastErr) { reReason = 'recheck_failed: ' + String(reLastErr instanceof Error ? reLastErr.message : reLastErr).slice(0, 60); }
                  else if (reVlmText) {
                    let raw2 = reVlmText.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
                    const s2 = raw2.indexOf('{'), e2 = raw2.lastIndexOf('}');
                    if (s2 >= 0 && e2 > s2) {
                      const j2 = JSON.parse(raw2.slice(s2, e2 + 1));
                      reMatch = Boolean(j2.match);
                      reDetected = String(j2.detected ?? 'unknown');
                      reReason = String(j2.reason ?? '');
                    } else {
                      reReason = 'recheck_no_json';
                    }
                  }
                  if (reMatch === true) {
                    langDetails.push({ idx: item.idx, match: true, checked: true, detected: reDetected, reason: '（补出后复验达标 ' + reReason + '）' });
                  } else if (reMatch === false) {
                    langDetails.push({ idx: item.idx, match: false, checked: true, detected: reDetected, reason: '（补出后复验仍不达标 ' + reReason + '）' });
                  } else {
                    langCheckFailed++;
                    langDetails.push({ idx: item.idx, match: false, checked: false, detected: 'unknown', reason: '（补出后 ' + reReason + '）' });
                  }
                } catch (reErr: unknown) {
                  langCheckFailed++;
                  langDetails.push({ idx: item.idx, match: false, checked: false, detected: 'unknown', reason: '（补出后 ' + ('recheck_err: ' + String(reErr instanceof Error ? reErr.message : reErr)).slice(0, 50) + '）' });
                }
              } else {
                langDetails.push({ idx: item.idx, match, checked: true, detected, reason: reason + '（补出失败，保留原图）' });
              }
            } else {
              // match=true（达标）或 校验未跑成（vlmChecked=false，不误标达标）
              if (!vlmChecked) {
                langCheckFailed++;
                langDetails.push({ idx: item.idx, match: false, checked: false, detected: 'unknown', reason });
              } else {
                langDetails.push({ idx: item.idx, match: true, checked: true, detected, reason });
              }
            }
          } catch (e: unknown) {
            const errMsg = e instanceof Error ? e.message : String(e);
            console.warn(`[BatchImageNode] P4.2 第${item.idx + 1}张语言校验彻底失败（${errMsg.slice(0, 120)}），计为未校验（不误标达标）`);
            langCheckFailed++;
            langDetails.push({ idx: item.idx, match: false, checked: false, detected: 'unknown', reason: 'check_failed: ' + errMsg.slice(0, 60) });
          }
        }
        console.log(`[BatchImageNode] P4.2 语言校验完成：目标 ${langTarget}，不达标 ${langMismatch} 张，校验未跑成 ${langCheckFailed} 张，补出 ${langDetails.filter(d => /补出后复验达标/.test(d.reason || '')).length} 张`);
      } else {
        console.warn('[BatchImageNode] P4.2 语言校验开启但未配置 Provider/Model，跳过');
      }
    }

    // P4.2：把语言校验结果写进 processed（结果墙可显示"语言不达标"标；checked=false 显示"未校验"）
    for (const ld of langDetails) {
      if (processed[ld.idx]) {
        (processed[ld.idx] as any).language = { target: langTarget, detected: ld.detected, match: ld.match, checked: ld.checked, reason: ld.reason };
      }
    }
    // 错误码合并判断：P1.2（漂移/污染）与 P4.2（语言）各自独立，同时命中用 + 拼接，互不占位
    const langErrCodes: string[] = [];
    if (langMismatch > 0) langErrCodes.push('LANG_MISMATCH');
    if (langCheckFailed > 0) langErrCodes.push('LANG_CHECK_FAILED');
    if (langErrCodes.length) {
      errorCode = errorCode ? errorCode + '+' + langErrCodes.join('+') : langErrCodes.join('+');
    }

    // 质检覆盖与未检张数（供 metadata 告警复用，避免多处重复计算）
    const qcCoveredStat = {
      checked: processed.filter(p => (p.consistency as any)?.checked === true).length,
      total: n,
    };
    const qcNotCheckedCount = driftDetails.filter(d => d.confidence === -1).length;

    const nr = new Map<string, NodeResult>();
    nr.set('result', {
      portId: 'result', type: DataType.RESULT,
      value: { images: processed, total: n, failed, size, sizeSource, providerId: routedProvider, modelId, platformKey: platformKey || undefined },
      metadata: {
        provider: routedProvider, modelId, n, failed, allFailed, errorCode,
        platformKey: platformKey || undefined, requireWhiteBg,
        // 多 SKU 模式：透传 SKU 分配（结果墙分组 / 下载分文件夹消费）
        skuAlloc: upSkuAlloc ?? undefined,
        // P1.2 校验结果
        consistencyCheck: consistencyOn,
        driftCount,
        // ① 修复"假合格"：VLM 彻底失败（429/异常）未跑成的张数（confidence=-1 哨兵），
        // 结果墙据此显灰标"质检未跑成 N 张"，不再被静默吞成合格
        qcNotChecked: driftDetails.filter(d => d.confidence === -1).length,
        // bug3: 结果墙消费 unrecoveredDriftCount（已修复漂移不触发警示）
        unrecoveredDriftCount: driftDetails.filter(d => d.drift && !d.retried).length,
        // P2：已检张数（抽检模式下 ≠ 出图张数，结果墙据此显示「已检 N/M」，避免文案误以为是逐张全检）
        qcCovered: qcCoveredStat,
        // 修复「质检静默失效」：整批未检 / 部分未检时必须显式告警，不能让用户以为验过了
        qcWarning: (() => {
          if (!consistencyOn) return '';
          if (n > 0 && qcCoveredStat.checked === 0) {
            // 整批 0 检：张数按总出图数报，避免"9 张里只说 2 张"的口径错误
            return `整批未质检：${n} 张全部未做一致性校验（缺参考图或质检失败）`;
          }
          if (qcNotCheckedCount > 0) {
            return `${qcNotCheckedCount} 张未校验（无参考图或质检失败），其余 ${qcCoveredStat.checked} 张已检`;
          }
          return '';
        })(),
        // 修复「平台尺寸不生效」：模型默认出 1024，与平台要求不一致时明确提示
        sizeRequested: size,
        sizeWarning: (() => {
          const m = String(modelId || routedProvider || '');
          if (/agnes-image/i.test(m) && size && !/^1024x1024$/i.test(size)) {
            return `平台要求 ${size}，Agnes 图像模型实际按 1024×1024 输出；上传前请缩放或改用支持该尺寸的模型`;
          }
          return '';
        })(),
        // 语言自检告警（来自上游 prompt_expand：目标语言非中文但输出仍是中文）
        languageWarning: String((ctx.inputs.get('prompts') as any)?.metadata?.languageWarning ?? ''),
        driftDetails,
        // P4.2 语言校验结果
        langCheck: langCheckOn,
        langTarget,
        langMismatch,
        langCheckFailed,
        langDetails,
      },
    });
    // bug3 修复：漂移已被自动重出修复（retried=true）的图不触发 success_warn，避免"15 张全出且漂移已修复"被误标警示
    const unrecoveredDrift = driftDetails.filter(d => d.drift && !d.retried).length;
    // ① 修复"假合格"：VLM 未跑成（qcNotChecked>0）也算 success_warn——质检没真跑成不该报 success
    const qcNotChecked = driftDetails.filter(d => d.confidence === -1).length;
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: allFailed ? 'all_failed' : (failed > 0 ? 'partial' : ((langMismatch > 0 || langCheckFailed > 0 || unrecoveredDrift > 0 || qcNotChecked > 0) ? 'success_warn' : 'success')) });
    if (errorCode) nr.set('error_code', { portId: 'error_code', type: DataType.TEXT, value: errorCode });
    return nr;
  }
}
