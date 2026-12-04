// 跨境 10 家平台主图规格表（三期 T3：国内 9 家 淘宝/天猫/京东/拼多多/抖音/快手/1688/苏宁/小红书 全删）
// 规则：主图数取 N_max（"平台最多要几张就出几张"）；Temu 3~10 张
// 白底字段（覆盖全部跨境 10 家）：
//   - requireWhiteBg: 平台是否对"白底图"有要求
//   - whiteBgSlot: 白底图放在第几张（从 1 开始；null = 平台没指定位置）
//   - P5.1 白底带字已回退（三期 D1）：白底图全部不带文字，requireWhiteBgText 字段移除
//   - 平台没要求白底 → requireWhiteBg=false，生成时默认不做白底图
// DATA_CAPTURED: 2026-10-01 · REVIEW_EVERY: 90d（平台规范会改，每季度人工复核；下次复核 2026-12-30）
// ── 2026-10-01 复核变更（子代理 web 查证 + 官方来源甄别）──
//   Shopee nMax 5→9 / Temu 固定5→nMin3 nMax10 / eBay nMax 8→24 / 美客多 nMin4 nMax10 / Lazada size 1000
//   Ozon/Daraz 存疑（第三方与官方有出入）保守维持基线 + 注释
// ── 三期 T3 变更（2026-10-01）──
//   国内 9 家全删（B1 拍板），规格表只剩跨境 10 家；生图中文选项保留（语言映射含 zh）
export const PLATFORM_SHEET: Record<string, {
  label: string;
  nMin: number;
  /** 平台最多要几张；null = 平台后台定/不限，出图节点手填 N（小红书 P5.2） */
  nMax: number | null;
  region: 'domestic' | 'cross';
  requireWhiteBg: boolean;
  whiteBgSlot: number | null;
  /** 平台建议主图尺寸（WxH）；null = 平台不限，出图节点用参数手填 */
  size: string | null;
  /** P4.1 站点语言映射（仅跨境平台有）：站点名 → 目标语言码（ISO 639-1 为主） */
  languages?: Record<string, string>;
  /** 站点默认语言（单站点平台直接取该值；多站点平台需 UI 下拉选择） */
  defaultLanguage?: string;
  /** 跨境出图"目标语言"下拉里保留中文选项（三期 T3：国内平台删了但中文生图能力保留） */
  zh?: string;
}> = {
  亚马逊: { label: '亚马逊', nMin: 1, nMax: 9, region: 'cross', requireWhiteBg: true, whiteBgSlot: 1, size: '1000x1000', defaultLanguage: 'en', languages: { 美站: 'en', 日站: 'ja', 德站: 'de', 法站: 'fr', 意站: 'it', 西站: 'es', 英站: 'en', 印站: 'en', 加拿大站: 'en', 澳洲站: 'en' } }, // 首图强制纯白 1000x1000；语言按站点
  速卖通: { label: '速卖通', nMin: 1, nMax: 6, region: 'cross', requireWhiteBg: true, whiteBgSlot: 1, size: '800x800', defaultLanguage: 'en', languages: { 全: 'en', 俄罗斯: 'ru', 拉美: 'es', 欧洲: 'fr' } }, // 纯色背景即可；英文版为主平台语言，俄/西/法按市场区分
  Shopee: { label: 'Shopee', nMin: 1, nMax: 9, region: 'cross', requireWhiteBg: true, whiteBgSlot: 1, size: '1024x1024', defaultLanguage: 'id', languages: { 东南亚: 'id', 马来: 'ms', 新加坡: 'en', 泰国: 'th', 菲律宾: 'en', 越南: 'vi' } }, // 2026-10 复核：nMax 5→9（官方"up to 9 images"）；推荐尺寸 800→1024x1024；强制纯白；站点分国别语言
  Temu: { label: 'Temu', nMin: 3, nMax: 10, region: 'cross', requireWhiteBg: true, whiteBgSlot: 1, size: '800x800', defaultLanguage: 'en', languages: { 全: 'en' } }, // 2026-10 复核：固定5→最少3最多10；800x800 为最低，推荐 1600x1600；英文为主；主图纯白
  Lazada: { label: 'Lazada', nMin: 3, nMax: 8, region: 'cross', requireWhiteBg: false, whiteBgSlot: null, size: '1000x1000', defaultLanguage: 'en', languages: { 泰: 'th', 越: 'vi', 菲: 'en', 马: 'ms', 印尼: 'id', 新: 'en' } }, // 2026-10 复核：推荐尺寸 800→1000x1000（500 起，2000 更佳）；背景简单即可；分国别
  'TikTok Shop': { label: 'TikTok Shop', nMin: 1, nMax: 9, region: 'cross', requireWhiteBg: true, whiteBgSlot: 1, size: '800x800', defaultLanguage: 'en', languages: { 美区: 'en', 日区: 'ja', 泰国: 'th', 越南: 'vi', 菲律宾: 'en', 马来: 'ms', 印尼: 'id', 新加坡: 'en' } }, // 强制纯白；按国别（东南亚各国独立 Seller Center；印度 2020 起被禁无此区）
  eBay: { label: 'eBay', nMin: 1, nMax: 24, region: 'cross', requireWhiteBg: true, whiteBgSlot: 1, size: '800x800', defaultLanguage: 'en', languages: { 全: 'en' } }, // 2026-10 复核：nMax 8→24（官方 help 确认最多 24 张）；白底；英文为主
  Ozon: { label: 'Ozon', nMin: 1, nMax: 15, region: 'cross', requireWhiteBg: true, whiteBgSlot: null, size: '900x1200', defaultLanguage: 'ru', languages: { 全: 'ru' } }, // 白底或浅色 3:4 竖图；俄语。【2026-10 复核存疑】第三方多写 1000x1000 / 张数上限未官方确认，维持基线待官方后台核实
  美客多: { label: '美客多', nMin: 4, nMax: 10, region: 'cross', requireWhiteBg: true, whiteBgSlot: 1, size: '800x800', defaultLanguage: 'es', languages: { 墨西哥: 'es', 巴西: 'pt', 阿根廷: 'es', 智利: 'es' } }, // 2026-10 复核：按变体最少4最多10（官方 learning center）；500-1920px，800px 为 zoom 门槛；核心四市场（巴/阿/墨/智）西语为主、巴西葡语
  Daraz: { label: 'Daraz', nMin: 3, nMax: 8, region: 'cross', requireWhiteBg: true, whiteBgSlot: 1, size: '800x800', defaultLanguage: 'en', languages: { 巴基斯坦: 'en', 孟加拉: 'en', 斯里兰卡: 'en', 缅甸: 'en', 尼泊尔: 'en' } }, // 白底；阿里系 listing 统一英文框架。【2026-10 复核存疑】第三方推荐 1024px+，张数未官方确认，维持基线待官方后台核实
};

export const PLATFORM_KEYS = Object.keys(PLATFORM_SHEET);

/** 取平台建议主图尺寸（WxH）；未选平台或平台不限 → undefined（调用方用手填值兜底） */
export function getPlatformSize(platformKey: string): string | undefined {
  const spec = PLATFORM_SHEET[platformKey];
  return spec?.size ?? undefined;
}

/** P4.1 语言码 → 展示名（用于 UI 下拉与提示词注入） */
const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English', ja: '日本語', de: 'Deutsch', fr: 'Français', it: 'Italiano', es: 'Español',
  id: 'Bahasa Indonesia', ms: 'Bahasa Melayu', th: 'ไทย', vi: 'Tiếng Việt',
  ru: 'Русский', hi: 'हिन्दी', pt: 'Português', si: 'සිංහල', my: 'မြန်မာ', ne: 'नेपाली',
  zh: '中文', // 三期 T3：国内 9 家已删，生图中文选项保留（跨境出图目标语言可手动指定中文）
};

/** 取平台语言映射；国内平台（region=domestic）返回 undefined（P4 不碰国内） */
export function getPlatformLanguages(platformKey: string): Record<string, string> | undefined {
  const spec = PLATFORM_SHEET[platformKey];
  return spec?.region === 'cross' ? spec.languages : undefined;
}

/** 取平台站点语言选项（UI 下拉用）：[{ site, language, languageLabel }]；单站点平台也返回 1 项 */
export function getPlatformLanguageOptions(platformKey: string): Array<{ site: string; language: string; languageLabel: string }> {
  const map = getPlatformLanguages(platformKey);
  if (!map) return [];
  return Object.entries(map).map(([site, language]) => ({
    site,
    language,
    languageLabel: `${LANGUAGE_NAMES[language] ?? language} (${language})`,
  }));
}

/** 跨境出图"目标语言"下拉选项：各平台站点语言 + 中文（zh）保留项（三期 T3：国内平台删了但中文生图能力保留） */
export function getPlatformLanguageOptionsWithChinese(platformKey: string): Array<{ site: string; language: string; languageLabel: string }> {
  const base = getPlatformLanguageOptions(platformKey);
  base.push({ site: '（手填）', language: 'zh', languageLabel: `${LANGUAGE_NAMES.zh ?? '中文'} (zh)` });
  return base;
}

/** 按"平台 + 站点"取目标语言码；站点留空 → 平台默认语言（defaultLanguage）；国内平台 → undefined */
export function getTargetLanguage(platformKey: string, site?: string): string | undefined {
  const spec = PLATFORM_SHEET[platformKey];
  if (!spec || spec.region !== 'cross') return undefined;
  if (site && spec.languages && spec.languages[site]) return spec.languages[site];
  return spec.defaultLanguage;
}

/**
 * 按平台主图数 N 动态计算卖点分层（核心/支撑/长尾）。
 *
 * 规则（用户拍板 Q1/Q2 + 按平台 N 动态）：
 *   - 分层比例 = f(N)：
 *     N <= 3：全核心（core=N），不细分支撑
 *     N = 4~6：core=3, support=N-3, longtail=0
 *     N >= 7：core=4, support=N-4, longtail=0
 *   - 总卖点预算 = core + support（进主图的卖点）
 *   - 缺口（N > 卖点数 6）= 角色图/场景变体补位（由缺口策略参数决定）
 */
export function computeTierSizes(N: number): { core: number; support: number; longtail: number; total: number; gap: number } {
  let core: number, support: number, longtail: number;
  if (N <= 3) {
    core = N;
    support = 0;
    longtail = Math.max(0, 6 - N);
  } else if (N <= 6) {
    core = 3;
    support = N - 3;
    longtail = 0;
  } else {
    core = 4;
    support = N - 4;
    longtail = 0;
  }
  const total = core + support;
  const gap = Math.max(0, N - 6);
  return { core, support, longtail, total, gap };
}

// ════════════════════════════════════════════════════════════
// P5.2 规格来源抽象层（本期只留接口 + 静态表实现）
//   - 官方 API 通了 → 新写一个 OfficialApiPlatformSpecSource 实现该接口，
//     替换 defaultPlatformSpecSource 即可，业务侧（prompt_alloc/batch_image/UI 下拉）零改动
//   - 拼多多 750x352 / 亚马逊 1000x1000 / Ozon 900x1200 等非常规尺寸，官方接口通后自动拉取
// ════════════════════════════════════════════════════════════

/** 平台主图规格（来源无关的抽象结构，供业务侧统一消费） */
export interface PlatformSpec {
  /** 平台 label（展示名） */
  label: string;
  /** 最少主图数 */
  nMin: number;
  /** 最多主图数；null = 平台后台定/不限，出图节点手填 N */
  nMax: number | null;
  /** 区域：国内 / 跨境 */
  region: 'domestic' | 'cross';
  /** 是否要求白底图 */
  requireWhiteBg: boolean;
  /** 白底图放第几张（1-based；null=平台没指定位置） */
  whiteBgSlot: number | null;
  /** P5.1 白底图需带卖点关键词文字 */
    /** 平台建议主图尺寸（WxH）；null = 不限 */
  size: string | null;
  /** P4.1 站点语言映射（跨境） */
  languages?: Record<string, string>;
  /** 站点默认语言 */
  defaultLanguage?: string;
}

/**
 * 规格来源接口（P5.2 抽象层）。
 * 本期只有一个静态实现；官方 API 通了新增实现并切换，业务侧不动。
 */
export interface PlatformSpecSource {
  /** 来源名（日志/调试用） */
  readonly sourceName: string;
  /** 取全部平台 key */
  listPlatforms(): string[];
  /** 取单个平台规格；未知平台 → undefined */
  getSpec(platformKey: string): PlatformSpec | undefined;
}

/** 静态表实现（默认来源，本期唯一可用实现） */
export class StaticPlatformSpecSource implements PlatformSpecSource {
  readonly sourceName = 'static-sheet';
  listPlatforms(): string[] {
    return PLATFORM_KEYS;
  }
  getSpec(platformKey: string): PlatformSpec | undefined {
    return PLATFORM_SHEET[platformKey];
  }
}

/** C2（三期 T3）：国内 9 家已删，旧工作流选了这些平台 → 抛清晰报错，不静默兜底 */
const REMOVED_DOMESTIC = ['淘宝', '天猫', '京东', '拼多多', '抖音小店', '快手小店', '1688', '苏宁易购', '小红书'];
export function assertPlatformNotRemoved(platformKey: string): void {
  if (!platformKey) return;
  if (REMOVED_DOMESTIC.includes(platformKey)) {
    throw new Error(`平台「${platformKey}」已在三期移除（国内 9 家全删），请重选跨境平台（${PLATFORM_KEYS.join('/')}）`);
  }
}

/** 默认规格来源（官方 API 通了替换这里，业务侧自动跟随） */
export const defaultPlatformSpecSource: PlatformSpecSource = new StaticPlatformSpecSource();

