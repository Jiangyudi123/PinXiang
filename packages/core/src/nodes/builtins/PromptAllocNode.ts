import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import type { SkuItem } from './SkuCrawlerNode.ts';
import { PLATFORM_SHEET, PLATFORM_KEYS, getTargetLanguage, assertPlatformNotRemoved } from './platformSheet.ts';
import { getCategoryProfile, CATEGORY_OPTIONS, PERSON_LEVELS, WHITE_TONE_LEVELS } from './categorySheet.ts';

/**
 * PromptAllocNode — 电商主图·提示词分配节点
 *
 * 定位：上游（卖点分层 + 平台规格）已把"一坨 N 张图提示词"定好，
 * 本节点只做"拆分"：按平台槽位把 N 条提示词**展开成 N 个独立单条**，
 * 1 卖点 = 1 条提示词 = 1 个提示词槽位 = 1 张主图。
 *
 * 白底图规则（v2，按平台规格表，覆盖全部 18 家）：
 *   - 平台 requireWhiteBg=true：白底图生成在 whiteBgSlot 槽位
 *     （whiteBgSlot=null 时默认放第 0 张）
 *   - 平台 requireWhiteBg=false：不做白底图（第 0 张也走卖点图逻辑）
 *
 * 核心约束：
 *   - 槽位与提示词一一绑定，顺序固定不乱
 *   - overrides：JSON 数组，长度 = N；第 i 项非空则覆盖第 i 槽位默认提示词
 *   - 单条提示词完整独立（平台前缀 + 槽位语义 + 卖点），改单张不影响其他槽位
 */
export class PromptAllocNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'prompt_alloc',
    label: '提示词分配',
    category: 'Processing',
    inputs: [
      { id: 'tiered', name: '分层卖点', type: DataType.RESULT, description: 'SellPointTierNode.tiered 输出 {core,support,longtail,N,platform,...}' },
      { id: 'prompts', name: '提示词列表', type: DataType.PROMPT, optional: true, description: 'PromptExpandNode 的 prompts 输出（N 条完整提示词，优先级高于 tiered）' },
      { id: 'platform', name: '平台', type: DataType.TEXT, optional: true, description: '平台 key（tiered 缺平台时兜底）' },
      { id: 'sku_list', name: 'SKU 列表', type: DataType.RESULT, optional: true, description: 'SkuCrawlerNode.sku_list 输出；有则按 SKU 分块分配槽位（多 SKU 模式）' },
    ],
    outputs: [
      { id: 'slots', name: '槽位提示词', type: DataType.RESULT, description: '{slots:[{idx,default,final,overridden,kind,whiteBg}],N,platform,whiteBgSlot}' },
      { id: 'prompts', name: '提示词列表', type: DataType.PROMPT, description: 'N 条按槽位排好的单条提示词（换行分隔，喂 BatchImageNode）' },
      { id: 'sku_alloc', name: 'SKU 分配', type: DataType.RESULT, optional: true, description: '多 SKU 模式：{skuAlloc:[{skuIdx,skuName,slotRange:[start,end],prompts[]}],N,platform,whiteBgSlot}' },
      { id: 'sku_prompts', name: 'SKU 提示词', type: DataType.TEXT, optional: true, description: '多 SKU 模式：按 SKU 分组的提示词 JSON，便于调试' },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      {
        key: 'overrides', label: '槽位覆盖', type: 'textarea', default: '',
        description: '按槽位号覆盖默认提示词（JSON 数组）；画布槽位编辑已存这里，此处留空即可',
      },
      // ── 方案 A：类目档位预填（选类目后自动推荐槽角色/人物档/白底档；可被手改）──
      { key: 'category', label: '商品类目（推荐槽位角色/人物档/白底档；不选=中性通用）', type: 'select', default: '', options: CATEGORY_OPTIONS },
      { key: 'personLevel', label: '人物出镜档', type: 'select', default: '', options: PERSON_LEVELS },
      { key: 'whiteTone', label: '白底色调档', type: 'select', default: '', options: WHITE_TONE_LEVELS },
      // P3 文案风格选项
      { key: 'textStyle', label: '文案风格', type: 'select', default: '电商硬广', options: [
        { label: '电商硬广', value: '电商硬广' },
        { label: '生活方式', value: '生活方式' },
        { label: '参数导购', value: '参数导购' },
        { label: '简洁高级', value: '简洁高级' },
      ]},
    ],
    icon: '',
    description: '按平台槽位把 N 条提示词拆成 N 个单条：1卖点=1提示词=1张图，白底图按平台规格表落槽位，单条可覆盖',
    version: 2,
  };

  constructor(instanceId: string) {
    super(instanceId, 'prompt_alloc', PromptAllocNode.DEFINITION);
  }

  /**
   * 从分层卖点 + 平台规格表展开 N 条槽位提示词。
   * 返回每条：{ prompt, kind, whiteBg }
   *   kind: 'white_bg' | 'core' | 'support' | 'longtail' | 'gap'
   *   whiteBg: 该槽位是否为白底图槽位
   */
  private buildSlotPrompts(tiered: any, platformKey: string, N: number, personLevel: string, textStyle: string = '电商硬广'): Array<{ prompt: string; kind: string; whiteBg: boolean }> {
    const spec = PLATFORM_SHEET[platformKey];
    const label = spec?.label ?? platformKey ?? '电商';
    const core: string[] = Array.isArray(tiered?.core) ? tiered.core : [];
    const support: string[] = Array.isArray(tiered?.support) ? tiered.support : [];
    const longtail: string[] = Array.isArray(tiered?.longtail) ? tiered.longtail : [];
    const ranked: string[] = Array.isArray(tiered?.ranked) ? tiered.ranked : [...core, ...support, ...longtail];
    const fallback = ranked[0] ?? '产品';

    // 白底图槽位：规格表 whiteBgSlot 为 1-based（"第 N 张"），换算成 0-based 索引；
    // 平台 requireWhiteBg=true 且 whiteBgSlot=null → 默认第 0 张（0-based）；
    // requireWhiteBg=false → 无白底槽位
    const whiteBgSlot: number | null = spec?.requireWhiteBg
      ? (spec.whiteBgSlot != null ? spec.whiteBgSlot - 1 : 0)
      : null;

    const slots: Array<{ prompt: string; kind: string; whiteBg: boolean }> = [];
    // 卖点指针（白底槽位不消耗卖点：白底图是主图位，卖点从非白底槽位开始铺）
    // 方案 C：平台上限 N 张就出 N 张。卖点不足时，把核心卖点循环复用换场景补位
    let sellPointIdx = 0;
    let cycleRound = 0; // 复用轮次（卖点不足时触发）
    const allRanked: string[] = ranked.length > 0 ? ranked : [fallback];
    const nextSellPoint = (): { text: string; kind: string; reused: boolean; sceneIdx: number } => {
      if (sellPointIdx < core.length) {
        const t = core[sellPointIdx];
        sellPointIdx++;
        return { text: t, kind: 'core', reused: false, sceneIdx: 0 };
      }
      const sIdx = sellPointIdx - core.length;
      if (sIdx < support.length) {
        const t = support[sIdx];
        sellPointIdx++;
        return { text: t, kind: 'support', reused: false, sceneIdx: 0 };
      }
      const lIdx = sellPointIdx - core.length - support.length;
      if (lIdx < longtail.length) {
        const t = longtail[lIdx];
        sellPointIdx++;
        return { text: t, kind: 'longtail', reused: false, sceneIdx: 0 };
      }
      // 卖点已用完 → 方案 C：核心卖点循环复用，每轮换一个场景角度
      const reuseBase = core.length > 0 ? core : allRanked;
      const sceneNo = cycleRound % 5 + 1; // 场景变体编号 1~5 循环
      cycleRound++;
      const t = reuseBase[(cycleRound - 1) % reuseBase.length];
      return { text: t, kind: 'gap', reused: true, sceneIdx: sceneNo };
    };

    // ── 中改·四段式话术（逗号连写）：风格锚点, 主体锚定, 卖点强调, 负面约束 ──
    // 段② 主体锚定：全图共享同一段（⑰=1 保持"100%一致"死锚，锁死不漂移）
    const ANCHOR = '产品与参考图 100% 一致：形状、比例、颜色、材质、品牌 logo 原样保留，禁止变形';
    // 段④ 负面约束：默认含"禁止人脸人体"；人物档放开时去掉该句（避免自相矛盾）
    // 注意：去掉了"禁止生成文字"——段③卖点强调可能带图内文字（品牌 logo 原样保留），
    // 保留"禁止生成文字"会导致出图模型在文字上摇摆乱码（之前 bug 根因之一）
    const baseNegative = (allowPerson: boolean) =>
      `禁止乱码 logo，${allowPerson ? '人物虚化不抢主体' : '禁止人脸人体'}，禁止多余配件，禁止产品变形`;
    // 段① 风格锚点：按槽位类型固定（⑭=2 白底图用纯白棚拍、卖点图按卖点判断场景）
    // 4A：白底槽位写死"纯白 #FFFFFF" + "占画面 80%"（解决偏灰、主体占比不足问题）
    // P3: 文案风格锚点（不同风格注入不同氛围词）
    const textStyleAnchors: Record<string, string> = {
      '电商硬广': '促销氛围强，大字文案醒目，适合大促/秒杀/直播间主图',
      '生活方式': '生活场景感，自然光线，适合品牌调性/日常种草',
      '参数导购': '功能清晰罗列，参数直观，适合数码/工具/功能型产品',
      '简洁高级': '极简构图，大字报风格，适合高端/轻奢/极简品牌',
    };
    const tsAnchor = textStyleAnchors[textStyle] ?? textStyleAnchors['电商硬广'];
    const styleAnchorFor = (kind: string, sceneIdx: number, reused: boolean): string => {
      switch (kind) {
        case 'white_bg': return '纯白 #FFFFFF 背景棚拍电商摄影，柔和正面光，产品居中占画面 80%';
        case 'core': return `浅色干净背景电商摄影，柔光棚拍，产品突出；${tsAnchor}`;
        case 'support': return `生活场景电商摄影，柔和自然光，产品清晰展示；${tsAnchor}`;
        case 'longtail': return '多角度产品展示，简洁浅色背景，产品细节清晰';
        default: return `与原图不同角度/背景的变体（场景 ${sceneIdx}），产品保持原样，简洁背景`;
      }
    };
    // 段③ 卖点强调：核心/支撑/长尾 → "重点呈现 + 细节清晰"（⑩=3+4 小部件/文字logo不糊）
    const sellPointClause = (text: string, whiteBg: boolean): string =>
      whiteBg
        ? `重点呈现：${text}，纯白背景，产品居中`
        : `重点呈现：${text}，细节清晰，小部件/配件/纹理不糊`;

    for (let i = 0; i < N; i++) {
      if (i === whiteBgSlot) {
        // 白底槽位：纯白背景 + 第 1 个核心卖点（白底主图承载最重要卖点）
        const sp = nextSellPoint();
        // 中性档默认人物档=不限制→负面段含"禁止人脸人体"；放开档去掉
        const negative = baseNegative(personLevel === 'foreground_ok' || personLevel === 'bg_blur');
        const prompt = [
          styleAnchorFor('white_bg', sp.sceneIdx, sp.reused),
          ANCHOR,
          sellPointClause(sp.text, true),
          negative,
        ].join(', ');
        slots.push({
          prompt,
          kind: sp.reused ? 'gap' : 'white_bg',
          whiteBg: true,
        });
      } else {
        const sp = nextSellPoint();
        const negative = baseNegative(personLevel === 'foreground_ok' || personLevel === 'bg_blur');
        const prompt = [
          styleAnchorFor(sp.kind, sp.sceneIdx, sp.reused),
          ANCHOR,
          sellPointClause(sp.text, false),
          negative,
        ].join(', ');
        slots.push({
          prompt,
          kind: sp.kind,
          whiteBg: false,
        });
      }
    }
    return slots;
  }

  /**
   * 多 SKU 模式：按 SKU 分块分配 N 个槽位。
   *
   * G1（除不尽前多拿）：N 个槽位（含白底）分给 M 个 SKU →
   *   base = floor((N - whiteBg ? 1 : 0) / M)
   *   remainder = (N - whiteBg ? 1 : 0) % M
   *   前 remainder 个 SKU 各多得 1 个槽位
   *
   * 每个 SKU 的 chunk 内提示词注入该 SKU 的 layers（颜色/尺码等）。
   */
  private buildSkuSlotPrompts(
    tiered: any,
    platformKey: string,
    skus: SkuItem[],
    N: number,
    personLevel: string,
    textStyle: string = '电商硬广',
  ): { skuAlloc: Array<{ skuIdx: number; skuName: string; slotRange: [number, number]; prompts: string[]; diffWords?: string }>; flatPrompts: string[]; whiteBgSlot: number | null } {
    const spec = PLATFORM_SHEET[platformKey];
    const label = spec?.label ?? platformKey ?? '电商';
    const M = skus.length;
    if (M === 0) throw new Error('PromptAllocNode(sku): sku_list 为空，无法分配槽位');

    // 白底槽位（与单 SKU 逻辑一致）
    const whiteBgSlot: number | null = spec?.requireWhiteBg
      ? (spec.whiteBgSlot != null ? spec.whiteBgSlot - 1 : 0)
      : null;

    // 可分配给 SKU 的槽位数（去掉白底槽位）
    const availableSlots = N - (whiteBgSlot !== null ? 1 : 0);
    const baseEach = Math.floor(availableSlots / M);
    const remainder = availableSlots % M; // 前 remainder 个 SKU 各多拿 1 个

    // 计算每个 SKU 的槽位范围
    const skuRanges: Array<{ start: number; end: number }> = [];
    let cursor = 0;
    for (let i = 0; i < M; i++) {
      const count = baseEach + (i < remainder ? 1 : 0);
      skuRanges.push({ start: cursor, end: cursor + count });
      cursor += count;
    }
    // cursor 应 == N（或 N-1 如果白底占了一位且 cursor 从 0 开始跳过白底位）
    // 实际上：白底 slot = whiteBgSlot，其余 slot 连续分配给 SKU chunks
    // 需要把白底位从 skuRanges 中排除，重新映射

    // 重新映射：白底位插入到对应位置，其余 slot 按 skuRanges 分配
    const allSlots: Array<{ idx: number; skuIdx: number | null; prompt: string; kind: string; whiteBg: boolean }> = [];

    // 先构建非白底的 slot 列表（按 SKU chunk）
    const core: string[] = Array.isArray(tiered?.core) ? tiered.core : [];
    const support: string[] = Array.isArray(tiered?.support) ? tiered.support : [];
    const longtail: string[] = Array.isArray(tiered?.longtail) ? tiered.longtail : [];
    const ranked: string[] = Array.isArray(tiered?.ranked) ? tiered.ranked : [...core, ...support, ...longtail];
    const fallback = ranked[0] ?? '产品';

    let sellPointIdx = 0;
    let cycleRound = 0;
    const allRanked = ranked.length > 0 ? ranked : [fallback];

    // 辅助：生成单条 SKU 提示词（四段式 + 注入该 SKU 的颜色/尺码等信息）
    // 段②/段④ 与单 SKU 共用（在方法内取 personLevel 决定负面段）
    const skuAnchor = '产品与参考图 100% 一致：形状、比例、颜色、材质、品牌 logo 原样保留，禁止变形';
    // 4A：去掉"禁止生成文字"（避免与"logo 原样保留"矛盾），白底写死 #FFFFFF + 占 80%
    const skuNegative = (allowPerson: boolean) =>
      `禁止乱码 logo，${allowPerson ? '人物虚化不抢主体' : '禁止人脸人体'}，禁止多余配件，禁止产品变形`;
    const skuStyle = (kind: string, sceneIdx: number): string => {
      switch (kind) {
        case 'white_bg': return '纯白 #FFFFFF 背景棚拍电商摄影，柔和正面光，产品居中占画面 80%';
        case 'core': return '浅色干净背景电商摄影，柔光棚拍，产品突出';
        case 'support': return '生活场景电商摄影，柔和自然光，产品清晰展示';
        case 'longtail': return '多角度产品展示，简洁浅色背景，产品细节清晰';
        default: return `与原图不同角度/背景的变体（场景 ${sceneIdx}），产品保持原样，简洁背景`;
      }
    };
    const allowPerson = personLevel === 'foreground_ok' || personLevel === 'bg_blur';
    // P0-差异词：从 sku.name 提取颜色/款式等差异特征词（"颜色:深咖"/"款式:镂空"等），
    // 与 layers 合并作为该 SKU 段提示词的差异锚点——即使 n4 通用提示词覆盖了段③，
    // 这些差异词仍会拼在段③里，让 agnès 按文字拉开各款外观（双保险的第二层）
    const extractSkuDiffWords = (sku: SkuItem): string => {
      const words: string[] = [];
      // name 里的显式差异词（"颜色:深咖"→"深咖"；"款式:镂空"→"镂空"）
      if (sku.name) {
        const m = sku.name.match(/(?:颜色|color|款式|style|造型|图案|花色|材质|material)[：:]?\s*([^\s，、,;；]+)/i);
        if (m && m[1]) words.push(m[1]);
      }
      // layers 键值（"颜色=深咖、尺码=XL"）
      const layerStr = Object.entries(sku.layers).map(([k, v]) => `${k}=${v}`).join('、');
      if (layerStr) words.push(layerStr);
      return words.join('；');
    };
    const buildSkuPrompt = (sp: { text: string; kind: string; reused: boolean; sceneIdx: number }, sku: SkuItem, slotType: 'content' | 'white_bg'): string => {
      const layerStr = Object.entries(sku.layers).map(([k, v]) => `${k}=${v}`).join('、');
      const diffWords = extractSkuDiffWords(sku); // P0-差异词
      // 段③ 卖点强调：注入 SKU 名 + layers + P0 差异词（⑩ 细节清晰/小部件不糊）
      const skuDiff = diffWords || layerStr || '主推款';
      const sellClause = slotType === 'white_bg'
        ? `重点呈现：${sp.text}（${sku.name}，本款为${skuDiff}，与其他款外观差异明显），纯白背景，产品居中`
        : `重点呈现：${sp.text}（${sku.name}，本款为${skuDiff}，与其他款外观差异明显），细节清晰，小部件/配件/纹理不糊`;
      return [
        skuStyle(slotType === 'white_bg' ? 'white_bg' : sp.kind, sp.sceneIdx),
        skuAnchor,
        sellClause,
        skuNegative(allowPerson),
      ].join(', ');
    };

    // 构建全量 slot（带白底位）
    let spPtr = 0;
    const makeSP = () => {
      if (spPtr < core.length) return { text: core[spPtr++], kind: 'core', reused: false, sceneIdx: 0 };
      let sIdx = spPtr - core.length;
      if (sIdx < support.length) return { text: support[sIdx++], kind: 'support', reused: false, sceneIdx: 0 };
      let lIdx = spPtr - core.length - support.length;
      if (lIdx < longtail.length) return { text: longtail[lIdx++], kind: 'longtail', reused: false, sceneIdx: 0 };
      const reuseBase = core.length > 0 ? core : allRanked;
      const sceneNo = cycleRound % 5 + 1;
      cycleRound++;
      spPtr++;
      return { text: reuseBase[(cycleRound - 1) % reuseBase.length], kind: 'gap', reused: true, sceneIdx: sceneNo };
    };

    // 按 SKU chunk 生成提示词，同时记录白底位
    const skuAlloc: Array<{ skuIdx: number; skuName: string; slotRange: [number, number]; prompts: string[]; diffWords?: string }> = [];
    const flatPrompts: string[] = [];
    let currentSlot = 0;

    for (let i = 0; i < M; i++) {
      const sku = skus[i];
      const count = baseEach + (i < remainder ? 1 : 0);
      const chunkStart = currentSlot;
      const chunkPrompts: string[] = [];

      for (let j = 0; j < count; j++) {
        const globalIdx = currentSlot;
        const isWhiteBg = (whiteBgSlot !== null && globalIdx === whiteBgSlot);
        const sp = makeSP();
        const prompt = buildSkuPrompt(sp, sku, isWhiteBg ? 'white_bg' : 'content');
        chunkPrompts.push(prompt);
        flatPrompts.push(prompt);
        currentSlot++;
      }

      skuAlloc.push({
        skuIdx: i,
        skuName: sku.name,
        slotRange: [chunkStart, currentSlot - 1] as [number, number],
        prompts: chunkPrompts,
        // P0-差异词：该 SKU 段出图时自动拼进提示词的颜色/款式差异词（双保险第二层）
        diffWords: extractSkuDiffWords(sku),
      });
    }

    return { skuAlloc, flatPrompts, whiteBgSlot };
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // 1. 输入：tiered（分层结构，必须）+ prompts（扩写完整提示词，可选覆盖槽位文案）
    const tieredIn = ctx.inputs.get('tiered');
    const tiered: any = (tieredIn?.value ?? null);
    if (!tiered) {
      throw new Error('PromptAllocNode: 缺少分层卖点输入，请从 SellPointTierNode.tiered 连线');
    }

    // ── 多 SKU 模式入口 ───────────────────────────────────────────
    const skuListIn = ctx.inputs.get('sku_list');
    const skuList: SkuItem[] | null = skuListIn?.value && Array.isArray(skuListIn.value) ? skuListIn.value : null;

    // prompts 输入：扩写节点输出（N 条完整提示词，换行分隔）→ 覆盖槽位默认文案
    let promptListOverride: string[] | null = null;
    const promptsIn = ctx.inputs.get('prompts');
    if (promptsIn) {
      const rawPrompts = promptsIn.value;
      const rawStr = Array.isArray(rawPrompts) ? rawPrompts.join('\n') : String(rawPrompts ?? '');
      promptListOverride = rawStr
        .split(/\r?\n/)
        .map(s => s.trim())
        .filter(Boolean);
      if (promptListOverride.length === 0) promptListOverride = null;
    }

    // 2. 平台与 N
    const platformKey = String(tiered.platformKey ?? ctx.inputs.get('platform')?.value ?? '');
    assertPlatformNotRemoved(platformKey);
    const spec0 = PLATFORM_SHEET[platformKey];
    const nMaxValue = spec0?.nMax ?? null;
    const N = Number(tiered.N) > 0
      ? Number(tiered.N)
      : (nMaxValue != null ? nMaxValue : 5);
    if (!Number.isFinite(N) || N < 1) {
      throw new Error(`PromptAllocNode: 无法确定出图数 N（platform="${platformKey}"）。请在卖点分层节点选择平台。`);
    }

    // 3. 类目档位
    const catKey = String(ctx.params.category ?? '').trim();
    const catProfile = getCategoryProfile(catKey);
    const personLevel = String(ctx.params.personLevel ?? '').trim() || catProfile.person;
    const whiteTone = String(ctx.params.whiteTone ?? '').trim() || catProfile.whiteTone;
    // P3: 文案风格
    const textStyle = String(ctx.params.textStyle ?? '电商硬广').trim();
    const personClause = (() => {
      switch (personLevel) {
        case 'forbid': return '（图中不得出现人脸或人体）';
        case 'foreground_ok': return '（可模特近景手持/穿戴，不遮挡主体）';
        case 'bg_blur': return '（远景生活感人物可虚化）';
        default: return '';
      }
    })();
    const whiteToneClause = (() => {
      switch (whiteTone) {
        case 'clean': return '纯白背景（#FFFFFF）';
        case 'ecom': return '电商标准纯白背景，可带极淡投影';
        case 'premium': return '米白/浅灰渐变质感底';
        default: return '';
      }
    })();
    const roleTexts: string[] = catProfile.slotRoles.filter(Boolean);

    // ── 多 SKU 分支 ───────────────────────────────────────────────
    if (skuList && skuList.length > 0) {
      console.log(`[PromptAllocNode] 多SKU模式：platform=${platformKey} N=${N} SKU数=${skuList.length}`);
      const { skuAlloc, flatPrompts, whiteBgSlot } = this.buildSkuSlotPrompts(tiered, platformKey, skuList, N, personLevel, textStyle);

      // 构建结构化 slots 输出（flat，供 ResultWall/质检消费）
      const flatSlots = flatPrompts.map((prompt, idx) => ({
        idx,
        kind: 'sku_content',
        whiteBg: idx === whiteBgSlot,
        prompt,
        default: prompt,
        final: prompt,
        overridden: false,
        skuIdx: skuAlloc.find(s => idx >= s.slotRange[0] && idx <= s.slotRange[1])?.skuIdx ?? -1,
      }));

      const overriddenCount = 0;
      const nr = new Map<string, NodeResult>();
      nr.set('slots', {
        portId: 'slots',
        type: DataType.RESULT,
        value: { slots: flatSlots, N, platform: platformKey || PLATFORM_SHEET[platformKey]?.label || '', overriddenCount, whiteBgSlot },
        metadata: { N, platform: platformKey, skuCount: skuList.length, overriddenCount, whiteBgSlot },
      });
      nr.set('prompts', {
        portId: 'prompts',
        type: DataType.PROMPT,
        value: flatPrompts.join('\n'),
        metadata: { N, platform: platformKey, skuCount: skuList.length, whiteBgSlot, skuAlloc },
      });
      nr.set('sku_alloc', {
        portId: 'sku_alloc',
        type: DataType.RESULT,
        value: { skuAlloc, N, platform: platformKey, whiteBgSlot },
        metadata: { skuCount: skuList.length, N, whiteBgSlot },
      });
      nr.set('sku_prompts', {
        portId: 'sku_prompts',
        type: DataType.TEXT,
        value: JSON.stringify(skuAlloc.map(s => ({ skuName: s.skuName, slotRange: s.slotRange, promptCount: s.prompts.length })), null, 2),
      });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: `success:${skuList.length}个SKU，N=${N}槽位` });
      console.log(`[PromptAllocNode] 多SKU完成：${skuList.length} SKU × 平均 ${(N - (whiteBgSlot !== null ? 1 : 0)) / skuList.length}.toFixed(1)} 槽/SKU`);
      return nr;
    }

    // ── 单 SKU 分支（原有逻辑）────────────────────────────────────
    const built = this.buildSlotPrompts(tiered, platformKey, N, personLevel, textStyle);
    let slots: Array<{ idx: number; kind: string; whiteBg: boolean; prompt: string; default: string; final: string; overridden: boolean }> =
      built.map((b, idx) => {
        // 方案 A：补类目推荐角色语义（白底槽位用白底档色调，其余槽位补推荐图类型）
        let enriched = b.prompt;
        if (catKey && roleTexts[idx]) enriched += `（类目推荐：${roleTexts[idx]}）`;
        if (b.whiteBg && whiteToneClause) enriched = enriched.replace(/纯白背景（#FFFFFF）/g, whiteToneClause);
        if (personClause) enriched += ' ' + personClause;
        const p = promptListOverride
          ? (promptListOverride[idx] ?? promptListOverride[promptListOverride.length - 1] ?? '')
          : enriched;
        return { idx, kind: b.kind, whiteBg: b.whiteBg, prompt: p, default: b.prompt, final: p, overridden: !!promptListOverride };
      });
    // 4. 槽位覆盖：overrides = JSON 数组，第 i 项非空则覆盖第 i 槽位
    const rawOverrides = String(ctx.params.overrides ?? '').trim();
    let overrides: string[] = [];
    if (rawOverrides) {
      try {
        const parsed = JSON.parse(rawOverrides);
        if (Array.isArray(parsed)) overrides = parsed.map(String);
        else throw new Error('不是数组');
      } catch {
        overrides = rawOverrides
          .split(/\r?\n/)
          .map(s => s.trim())
          .filter(Boolean);
      }
    }
    slots = slots.map((s, idx) => {
      const ov = overrides[idx];
      const manualOverride = Boolean(ov && ov.length > 0);
      return { ...s, final: manualOverride ? ov : s.final, overridden: s.overridden || manualOverride };
    });

    const overriddenCount = slots.filter(s => s.overridden).length;
    const whiteBgSlot: number | null = slots.find(s => s.whiteBg)?.idx ?? null;

    // 5. 输出
    const nr = new Map<string, NodeResult>();
    nr.set('slots', {
      portId: 'slots',
      type: DataType.RESULT,
      value: {
        slots,
        N,
        platform: platformKey || PLATFORM_SHEET[platformKey]?.label || '',
        overriddenCount,
        whiteBgSlot,
      },
      metadata: { N, platform: platformKey, overriddenCount, whiteBgSlot, fromPrompts: Boolean(promptListOverride) },
    });
    nr.set('prompts', {
      portId: 'prompts',
      type: DataType.PROMPT,
      value: slots.map(s => s.final).join('\n'),
      metadata: { N, platform: platformKey, overriddenCount, whiteBgSlot, category: String(ctx.params.category ?? '').trim() },
    });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });

    console.log(`[PromptAllocNode] ${platformKey || '(未选平台)'} N=${N} 白底槽=${whiteBgSlot ?? '无'} 覆盖=${overriddenCount}/${N}${promptListOverride ? '（来自扩写）' : ''}`);
    return nr;
  }
}

// 供测试/校验引用
export { PLATFORM_KEYS };
