import { createHash } from 'node:crypto';
import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { computeTierSizes, PLATFORM_SHEET, PLATFORM_KEYS, assertPlatformNotRemoved } from './platformSheet.ts';
import { LLM_PROVIDER_OPTIONS, TEXT_LLM_MODELS, LLM_ENDPOINTS, callLLM, callLLMMultiImage, mockSellpointsFromFileName } from './llmCommon.ts';
import { productImageKey, readSellpointCache, writeSellpointCache, isSellpointCacheWriteDisabled } from './sellpointCache.ts';
import { ConfigProvider } from '../../config/ConfigProvider.ts';

/** 卖点分层节点要能读产品图（VLM）：用多模态模型列表（从文本列表筛出多模态的） */
const VLM_MODELS: Array<{ value: string; label: string }> = TEXT_LLM_MODELS.filter(m =>
  /多模态|vl|ocr|vision|4v/i.test(m.label + m.value)
);

/** 13 家 provider 下拉选项 */
const PROVIDER_OPTIONS = LLM_PROVIDER_OPTIONS;

/** 各 provider 的 chat/completions 端点 + API key 环境变量的映射 */
const VLM_ENDPOINTS = LLM_ENDPOINTS;

/** 卖点识别 prompt 模板（{N} 占位 = 平台目标出图数，运行时动态注入） */
const SELLPOINT_RECOGNITION_PROMPT = `你是一名电商产品分析师。请仔细观察产品图片，识别该产品的核心卖点。

要求：
1. 识别产品类型、类目、材质、功能特点
2. 提炼 {N} 个卖点，按重要度排序。若产品特征不足 {N} 个，可适度细分（如把"材质"拆成"主材+工艺"，把"功能"拆成多个使用场景），凑满 {N} 个
3. 输出格式：每行一个卖点，只输出卖点文本，不要序号、不要解释

输出（{N} 个卖点，换行分隔）：`;

/** 按目标数量动态生成识别 prompt（1C：title 非空时注入商品标题作为约束，避免同图不同商品串台） */
function buildSellpointPrompt(n: number, title?: string): string {
  let prompt = SELLPOINT_RECOGNITION_PROMPT.replace(/\{N\}/g, String(n));
  if (title) {
    prompt += `\n\n注意：该商品标题为「${title}」，识别卖点时必须基于该商品的实际特征，不要套用其他品类或无关商品的卖点。`;
  }
  return prompt;
}

export class SellPointTierNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'sellpoint_tier',
    label: '卖点分层',
    category: 'Processing',
    inputs: [
      { id: 'platform', name: '平台', type: DataType.TEXT, optional: true, description: '平台 key（如 淘宝/京东/亚马逊），不连时以节点参数里的平台下拉为准' },
      { id: 'sellpoints_raw', name: '原始卖点列表', type: DataType.TEXT, optional: true, description: 'VLM 识别出的卖点（逗号/分号/换行分隔，可手动填或上游传递）' },
      { id: 'image', name: '产品图', type: DataType.IMAGE, optional: true, description: '产品主体图（VLM 识别用，可接 IMAGE 或 PARAMS 输出）' },
      { id: 'title', name: '商品标题', type: DataType.TEXT, optional: true, description: '2A：商品 title（接 sku1 的 title 输出），拼进缓存 key + VLM prompt，杜绝"同图不同商品"串台' },
      { id: 'tiered', name: '上游分层', type: DataType.RESULT, optional: true, description: '已有分层结构（上游 tiered 透传，同平台时直接复用跳过 VLM）' },
      { id: 'params', name: '参考参数', type: DataType.PARAMS, optional: true, description: '素材输入的 params 口（兜底取 image url）' },
    ],
    outputs: [
      { id: 'tiered', name: '分层卖点', type: DataType.RESULT, description: '{core[], support[], longtail[], ranked[], gap, N, platform}' },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'platform', label: '目标平台', type: 'select', default: '', options: [
        { label: '（请选择平台）', value: '' },
        ...PLATFORM_KEYS.map(k => {
          const spec = PLATFORM_SHEET[k];
          // 傻瓜化：下拉直接告诉卖家该平台识别几卖点/出几张图，无需另填 N
          return { label: `${spec.label}（${spec.nMin}~${spec.nMax} 张，识别 ${spec.nMax} 卖点）`, value: k };
        }),
      ]},
      { key: 'providerId', label: '识别模型', type: 'select', default: '', options: PROVIDER_OPTIONS },
      { key: 'modelId', label: '模型', type: 'select', default: '', options: [
        { label: '（请选模型）', value: '' },
        ...VLM_MODELS,
      ]},
      { key: 'manualSellpoints', label: '自己写卖点', type: 'textarea', default: '' },
      // P2：卖点扩写用的 LLM 配置（卖点不足 N 条时自动调 LLM 扩写）
      { key: 'llmProviderId', label: '扩写模型 Provider', type: 'select', default: 'agnes', options: PROVIDER_OPTIONS },
      { key: 'llmModelId', label: '扩写模型', type: 'select', default: 'agnes-2.5-flash', options: TEXT_LLM_MODELS },
    ],
    icon: '',
    description: 'VLM 识别卖点 + 按平台 N 动态分层：核心/支撑/长尾 + 缺口提示（槽位提示词展开已拆到 提示词分配 节点）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'sellpoint_tier', SellPointTierNode.DEFINITION);
  }

  /** 校验 VLM 返回文本是否为有效卖点（拒绝文本/报错文本不算） */
  private static isGarbageSellpoint(s: string): boolean {
    const g = s.trim();
    if (g.length < 2) return true;
    // 拒绝/报错特征词
    const rejectPatterns = [/无法完成/, /未提供.*图片/, /没有.*图片/, /未能识别/, /识别失败/, /请上传/, /作为文本模型/, /需要.*视觉信息/, /抱歉/, /error/i, /timeout/i];
    return rejectPatterns.some(re => re.test(g));
  }

  /** 调用 VLM chat/completions 识别卖点（复用共享 callLLM），n=目标数量（平台 nMax），title=商品标题（1C：加入 prompt 约束） */
  private async callVLM(imageUrl: string, providerId: string, modelId: string, n: number, title?: string): Promise<string> {
    // localmock：按文件名推断品类 mock 卖点（模拟 VLM 识别，不调真 API）
    if (providerId === 'localmock') {
      const fileName = imageUrl.split(/[\/]/).pop() || '';
      const mock = mockSellpointsFromFileName(fileName, n);
      console.log(`[SellPointTierNode] localmock 模拟 VLM：从"${fileName}"推断 ${mock.length} 个卖点（目标 ${n}）`);
      return mock.join('\n');
    }

    return callLLM(
      providerId,
      modelId,
      buildSellpointPrompt(n, title),
      imageUrl,
      // localmock 模拟卖点
      () => '防水透气面料\n轻便折叠收纳\n多档调光设计\nType-C 快充接口\nLED 护眼无频闪\n智能触控操作',
    );
  }

  /** VLM 识别最近一次失败原因（供 catch 后诊断输出） */
  private _vlmLastError = '';

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    this._vlmLastError = '';
    // 1. 平台
    const platformKey = String(ctx.params.platform ?? '');
    // C2（三期 T3）：选了已删的国内平台 → 清晰报错
    assertPlatformNotRemoved(platformKey);
    if (!platformKey || !PLATFORM_SHEET[platformKey]) {
      throw new Error(`SellPointTierNode: 未选平台，请从下拉选择跨境 10 家平台之一（${PLATFORM_KEYS.join('/')}）`);
    }
    const spec = PLATFORM_SHEET[platformKey];

    // 2.0 卖点来源：优先读 tiered 输入（上游已分层），同平台直接复用跳过 VLM
    const tieredIn = ctx.inputs.get('tiered');
    if (tieredIn) {
      const up: any = tieredIn.value ?? tieredIn;
      if (up?.platformKey === platformKey && up?.N && Array.isArray(up?.ranked) && up.ranked.length > 0) {
        // 复用前过一遍垃圾过滤——防止把上一轮污染的 tiered（VLM 拒绝文本）原样复用
        const cleanRanked = up.ranked.filter((s: string) => !SellPointTierNode.isGarbageSellpoint(s));
        const dropped = up.ranked.length - cleanRanked.length;
        if (cleanRanked.length === 0) {
          console.warn('[SellPointTierNode] 上游 tiered 全部为垃圾/拒绝文本，不复用，走 VLM 重新识别');
        } else {
          if (dropped > 0) console.warn(`[SellPointTierNode] 复用上游 tiered 时过滤 ${dropped} 条垃圾卖点`);
          console.log(`[SellPointTierNode] 复用上游 tiered（N=${up.N}，${cleanRanked.length} 有效卖点），跳过 VLM 识别`);
          const ranked = cleanRanked;
          const tiers2 = computeTierSizes(up.N);
          const core = ranked.slice(0, tiers2.core);
          const support = ranked.slice(tiers2.core, tiers2.core + tiers2.support);
          const longtail = ranked.slice(tiers2.core + tiers2.support);
          const gap2 = Math.max(0, up.N - (core.length + support.length));
          const tieredOut = { platform: up.platform ?? spec.label, platformKey: up.platformKey ?? platformKey, N: up.N, tiers: up.tiers ?? tiers2, core, support, longtail, ranked, gap: gap2, gapLabel: up.gapLabel ?? (gap2 > 0 ? `缺口 ${gap2} 张需角色图/场景变体补位` : '') };
          const nr2 = new Map<string, NodeResult>();
          nr2.set('tiered', { portId: 'tiered', type: DataType.RESULT, value: tieredOut, metadata: { reused: true, platform: platformKey, N: up.N, filtered: dropped } });
          nr2.set('sellpoints_raw', { portId: 'sellpoints_raw', type: DataType.TEXT, value: ranked.join(', ') });
          nr2.set('status', { portId: 'status', type: DataType.TEXT, value: 'success (reused)' });
          console.log(`[SellPointTierNode] 复用完成 N=${up.N}（过滤 ${dropped} 条）`);
          return nr2;
        }
      }
    }

    // 2. 卖点来源：优先 VLM 识别，其次 sellpoints_raw 输入，最后 manualSellpoints
    const imageNodeResult = ctx.inputs.get('image');
    // image 输入兼容三种形态：① IMAGE 口直接给 url 字符串；② PARAMS 口（素材输入 params）
    // 里取 image/url 字段兜底；③ RESULT 口（素材 material / 抠图 result）里取 value.url / value.image
    let imageSrc: string | undefined = undefined;
    const imgVal: any = imageNodeResult?.value;
    if (typeof imgVal === 'string') imageSrc = imgVal;
    else if (imgVal && typeof imgVal === 'object') imageSrc = String(imgVal.url ?? imgVal.image ?? '');
    if (!imageSrc) {
      const paramsIn = ctx.inputs.get('params');
      const pVal: any = paramsIn?.value;
      if (pVal && typeof pVal === 'object') imageSrc = String(pVal.image ?? pVal.url ?? '');
      else if (typeof pVal === 'string') imageSrc = pVal;
    }
    if (imageSrc === undefined || imageSrc === '') imageSrc = undefined;
    const rawSellpointsInput = String(ctx.inputs.get('sellpoints_raw')?.value ?? '').trim();
    const manualSellpoints = String(ctx.params.manualSellpoints ?? '').trim();
    const providerId = String(ctx.params.providerId ?? '');
    const modelId = String(ctx.params.modelId ?? '');
    console.log(`[SellPointTierNode] imageSrc=${imageSrc ? imageSrc.slice(0, 50) : 'UNDEFINED'} | providerId=${providerId || 'EMPTY'} | modelId=${modelId || 'EMPTY'} | inputsKeys=${Array.from(ctx.inputs.keys()).join(',')}`);

    // 6-2（阶段 1 增强）：无图降级策略——有产品图但没选 VLM 时，若 manualSellpoints 非空则用它兜底（不再直接抛错停摆）；
    // 完全无卖点来源才报错。这样多 SKU 批量跑时，个别商品"抓不到图 + 没配 VLM"不会让整条链路中断，而是降级用卖家手填的卖点继续出图。
    if (imageSrc && (!providerId || !modelId)) {
      if (manualSellpoints) {
        console.warn(`[SellPointTierNode] 6-2 降级：有产品图但未选 VLM，改用 manualSellpoints 兜底（${manualSellpoints.length} 字）`);
        // 不 throw，继续往下走（allPoints 会从 manualSellpoints 取）
      } else {
        throw new Error(`SellPointTierNode: 6-2 校验——有产品图但未选 VLM Provider/Model，请在画布上手动选择识别模型后重跑（providerId="${providerId}" modelId="${modelId}"）`);
      }
    }

    // 目标 N（傻瓜化）：识别/出图张数全自动 = 平台 nMax，不暴露覆盖参数
    const targetN = spec.nMax != null ? spec.nMax : 5;

    // 2A：商品 title 来源优先级：① 直连的 title 输入口（sku1[title]→n3[title]，喂料时含 providerPayload.title）
    //      ② tiered 输入的 metadata.title（上游已分层透传）兜底。
    // 加入缓存 key + 注入 VLM prompt，杜绝"同图不同商品"串台（手袋缓存骗胸针的根因）。
    const titleIn = ctx.inputs.get('title');
    let productTitle = String(titleIn?.value ?? '').trim();
    if (!productTitle) {
      const tieredUp: any = tieredIn?.value ?? tieredIn;
      productTitle = String(tieredUp?.title ?? tieredUp?.metadata?.title ?? '').trim();
    }
    // 再兜底：喂料注入的 providerPayload.title（sku1 侧 overrides 带进来的整包 title）
    if (!productTitle) {
      const paramsIn = ctx.inputs.get('params');
      const pVal: any = paramsIn?.value;
      if (pVal && typeof pVal === 'object') {
        productTitle = String(pVal.title ?? pVal.productTitle ?? pVal.providerPayload?.title ?? '').trim();
      }
    }

    let allPoints: string[] = [];
    let allPointsSource = '';

    // ── P2.1 识别缓存：VLM 识别前查本地缓存（命中直接复用，跳过 VLM 省 token）──
    // 缓存 key 按产品图算（本地/base64 取内容 md5，远程 URL 取字符串 md5）；
    // 仅当"有产品图 + 配置了 VLM"这一主识别路径才启用缓存（manual/raw 输入不缓存）
    // 1C：缓存 key = md5(图key + title)，防止不同商品共用同一张图时串台
    let cacheKey = '';
    let cacheHit = false;
    if (providerId && imageSrc && modelId) {
      const baseKey = productImageKey(imageSrc);
      cacheKey = productTitle
        ? createHash('md5').update(`${baseKey}::${productTitle}`).digest('hex')
        : baseKey;
      const hit = readSellpointCache(cacheKey);
      if (hit && hit.ranked.length > 0) {
        allPoints = hit.ranked.slice(0, targetN);
        allPointsSource = 'cache';
        cacheHit = true;
        // 垃圾过滤双保险（防止旧缓存条目混入拒绝文本）
        allPoints = allPoints.filter(s => !SellPointTierNode.isGarbageSellpoint(s));
        console.log(`[SellPointTierNode] 识别缓存命中 key=${cacheKey.slice(0, 24)}…（${hit.ranked.length} 卖点，source=${hit.source}，title="${productTitle.slice(0, 30)}"），跳过 VLM，按当前平台 N=${targetN} 重算分层`);
      }
    }

    if (!cacheHit && providerId && imageSrc && modelId) {
      // VLM 识别（按目标 N 个卖点）
      try {
        console.log(`[SellPointTierNode] VLM 识别: provider=${providerId} model=${modelId} 目标N=${targetN} 图=${imageSrc.slice(0, 60)}… title="${productTitle.slice(0, 40)}"`);
        const vlmText = await this.callVLM(imageSrc, providerId, modelId, targetN, productTitle);
        console.log(`[SellPointTierNode] VLM 原始返回: ${vlmText.slice(0, 300)}`);
        // 过滤垃圾文本（VLM 拒绝/报错回复）——收不下的宁缺毋滥
        const candidates = vlmText
          .split(/[\n;,|、。]+/)
          .map(s => s.trim())
          .filter(Boolean);
        allPoints = candidates.filter(s => !SellPointTierNode.isGarbageSellpoint(s)).slice(0, targetN);
        allPointsSource = 'vlm';
        const dropped = candidates.length - allPoints.length;
        if (dropped > 0) console.warn(`[SellPointTierNode] 过滤 ${dropped} 条垃圾/拒绝文本`);
        console.log(`[SellPointTierNode] VLM 识别出 ${allPoints.length} 个有效卖点（目标 ${targetN}）`);
        // P2.1：识别成功且有产物 → 写缓存（8b：清缓存后全局标记关闭时跳过写入）
        if (allPoints.length > 0 && cacheKey && !isSellpointCacheWriteDisabled()) {
          writeSellpointCache({ key: cacheKey, ranked: allPoints, source: 'vlm', provider: providerId, recognizedAt: Date.now() });
        }
      } catch (e: unknown) {
        const errMsg = e instanceof Error ? e.message : String(e);
        console.warn(`[SellPointTierNode] VLM 识别失败: ${errMsg}，降级到手动卖点`);
        this._vlmLastError = errMsg;
      }
      if (allPoints.length === 0 && this._vlmLastError && !manualSellpoints) {
        // VLM 失败且无手动卖点兜底 → 把真实原因带进错误信息（而非笼统的"无卖点数据"）
        // 阶段 1：有 manualSellpoints 时不 throw，让它走下面的 manual 兜底路径继续出图
        throw new Error(`SellPointTierNode: VLM 卖点识别失败（${this._vlmLastError}），且无 sellpoints_raw / 手动卖点兜底，无法分层。请检查识别模型配置与产品图可达性。`);
      }
    }

    if (allPoints.length === 0 && rawSellpointsInput) {
      allPoints = rawSellpointsInput
        .split(/[\n;,|、。]+/)
        .map(s => s.trim())
        .filter(Boolean)
        .slice(0, targetN);
      allPointsSource = 'raw';
    }

    if (allPoints.length === 0 && manualSellpoints) {
      allPoints = manualSellpoints
        .split(/[\n;,|、。]+/)
        .map(s => s.trim())
        .filter(Boolean)
        .slice(0, targetN);
      allPointsSource = 'manual';
    }

    // ── P2：卖点不足就扩写（ranked.length < N 时，调 LLM 扩写至 N 条）──
    if (allPoints.length > 0 && allPoints.length < targetN) {
      const llmProvider = String(ctx.params?.llmProviderId || '').trim() || 'agnes';
      const llmModel = String(ctx.params?.llmModelId || '').trim() || 'agnes-2.5-flash';
      console.log(`[SellPointTierNode] 卖点不足 ${allPoints.length}/${targetN}，尝试 LLM 扩写 provider=${llmProvider} model=${llmModel}`);
      try {
        const expandResult = await this.expandSellpoints(allPoints, targetN, productTitle, spec.label, llmProvider, llmModel);
        if (expandResult && expandResult.length >= targetN) {
          allPoints = expandResult.slice(0, targetN);
          allPointsSource = 'expanded';
          console.log(`[SellPointTierNode] LLM 扩写成功：${expandResult.length} 条 → 取前 ${targetN} 条`);
        } else {
          console.warn(`[SellPointTierNode] LLM 扩写失败或不足（返回 ${expandResult?.length ?? 0} 条），保留原 ${allPoints.length} 条`);
        }
      } catch (e: unknown) {
        const errMsg = e instanceof Error ? e.message : String(e);
        console.warn(`[SellPointTierNode] LLM 扩写异常: ${errMsg}，保留原 ${allPoints.length} 条卖点`);
      }
    }

    if (allPoints.length === 0) {
      throw new Error('SellPointTierNode: 无卖点数据。请提供：① 产品图 + VLM Provider/Model；或 ② sellpoints_raw 输入；或 ③ 手动填写卖点参数；或 ④ 上游已分层 tiered 输入。')
    }

    // 3. N 和分层（方案 C：N = 目标数（平台 nMax），卖点不足时保留实际识别数，下游补位）
    const N = targetN;
    const tiers = computeTierSizes(N);

    // 4. 切分（卖点实际可能少于 N，不足的进 longtail 缺口）
    const core: string[] = allPoints.slice(0, tiers.core);
    const support: string[] = allPoints.slice(tiers.core, tiers.core + tiers.support);
    const longtail: string[] = allPoints.slice(tiers.core + tiers.support);

    // 5. 缺口提示（方案 C：缺口由 prompt_alloc 节点"复用核心卖点换场景"补齐，不造假）
    const filledCount = core.length + support.length + longtail.length;
    const gap = Math.max(0, N - filledCount);
    const gapLabel = gap > 0 ? `缺口 ${gap} 张：由提示词分配节点复用核心卖点换场景/角度补位` : '';
    const ranked = [...core, ...support, ...longtail];

    // 6. 输出（槽位提示词展开已拆到 PromptAllocNode，本节点只出分层结构）
    const tiered = {
      platform: spec.label,
      platformKey,
      N,
      tiers,
      core,
      support,
      longtail,
      ranked,
      gap,
      gapLabel,
    };

    const nr = new Map<string, NodeResult>();
    nr.set('tiered', {
      portId: 'tiered',
      type: DataType.RESULT,
      value: tiered,
      metadata: { platform: platformKey, N, coreCount: core.length, supportCount: support.length, longtailCount: longtail.length, gap, source: allPointsSource, cacheKey, cacheHit },
    });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });

    console.log(
      `[SellPointTierNode] ${platformKey} N=${N} core=${core.length} support=${support.length} longtail=${longtail.length} gap=${gap} source=${allPointsSource}${cacheHit ? '（缓存命中，VLM 0 调用）' : ''}`
    );
    return nr;
  }

  /**
   * P2：卖点扩写 — 当识别出的卖点不足 N 条时，调 LLM 扩写至目标数量
   * 策略：基于已有卖点 + 产品 title + 平台规格，让 LLM 补充差异化场景/角度
   */
  private async expandSellpoints(
    existing: string[],
    targetN: number,
    productTitle: string,
    platformLabel: string,
    llmProvider: string,
    llmModel: string,
  ): Promise<string[]> {
    const needed = targetN - existing.length;
    if (needed <= 0) return existing;

    // 构建扩写 prompt
    const existingList = existing.map((s, i) => `${i + 1}. ${s}`).join('\n');
    const prompt = `你是一个电商主图策划专家。已有 ${existing.length} 个卖点，需要扩写到 ${targetN} 个。

产品标题：${productTitle || '（未提供）'}
平台：${platformLabel}
已有卖点：
${existingList}

请补充 ${needed} 个差异化卖点，要求：
1. 与已有卖点不重复
2. 从不同角度切入（场景/材质/工艺/尺寸/适配人群/使用体验等）
3. 简洁有力，每条不超过 20 字
4. 符合 ${platformLabel} 平台主图风格

只输出新增卖点，每行一个，不要编号，不要解释。`;

    try {
      const llmResult = await callLLMMultiImage(llmProvider, llmModel, prompt, []);
      if (llmResult && typeof llmResult === 'string') {
        const expanded = llmResult
          .split(/[\n;,|、。]+/)
          .map(s => s.trim())
          .filter(s => s.length > 0 && s.length <= 30)
          .slice(0, needed);
        if (expanded.length > 0) {
          return [...existing, ...expanded];
        }
      }
    } catch (e) {
      console.warn(`[SellPointTierNode] expandSellpoints LLM 调用失败: ${e instanceof Error ? e.message : String(e)}`);
    }
    return existing;
  }
}
