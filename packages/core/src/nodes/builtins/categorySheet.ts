import { callLLM, LLM_PROVIDER_OPTIONS, LLM_MODELS, TEXT_LLM_MODELS, VLM_MODELS, BULK_IMAGE_MODELS } from './llmCommon.ts';

/**
 * 类目档表（方案 A：电商一体化工作流 · 可配置模板 + 类目智能推荐）
 *
 * 定位：把 5 个模板决策点做成"可配置档位 + 类目推荐"，产品级默认值留中性，
 *       卖家选了商品类目（或让 VLM 从产品图自动判）后，画布上各节点参数
 *       自动带上该类目的推荐档位；卖家随时可以改（档位是参数，不是写死）。
 *
 * 5 个决策点（与 n4 扩写 / n5 分配 / n7 出图一一对应）：
 *   A 五维特征提取范围   → 类目决定 VLM 重点提取哪些特征维度
 *   B 九槽位角色分配     → 类目推荐哪些图类型（白底/场景/细节/多角度/卖点/上身/道具）
 *   C 人物出镜 3 档     → 禁人 / 前景可人 / 背景虚化人
 *   D 白底色调 3 档     → 纯白 / 电商标准白 / 高级极简（带轻微质感底）
 *   E 质检抽检           → 按类目定抽检张数与漂移阈值（默认 80 分）
 *
 * 中性默认（类目未选时）：全维度提取 / 通用九槽 / 人物不禁不强制 / 纯白底 / 抽检 2 张 80 分。
 * 类目推荐只是"预填建议"，不是锁死——参数面板可覆盖。
 */

// ── 档位选项（下拉值，UI 侧按 key 渲染）──
export const PERSON_LEVELS: Array<{ value: string; label: string }> = [
  { value: '', label: '（中性：人物可出现但不强制）' },
  { value: 'forbid', label: '禁人' },
  { value: 'foreground_ok', label: '前景可人' },
  { value: 'bg_blur', label: '背景虚化人' },
];

export const WHITE_TONE_LEVELS: Array<{ value: string; label: string }> = [
  { value: '', label: '（中性：纯白底）' },
  { value: 'clean', label: '纯白' },
  { value: 'ecom', label: '电商标准白' },
  { value: 'premium', label: '高级极简' },
];

export const QC_MODES: Array<{ value: string; label: string }> = [
  { value: 'full', label: '全检' },
  { value: 'spot', label: '抽检' },
  { value: 'off', label: '关闭' },
];

export interface CategoryProfile {
  key: string;
  label: string;
  /** VLM 重点提取维度（五维里的子集 + 补充维度） */
  focusDims: string[];
  /** 九槽角色推荐（槽 1..9 的图类型，空串 = 走通用卖点图） */
  slotRoles: string[];
  /** C 档推荐 */
  person: string;
  /** D 档推荐 */
  whiteTone: string;
  /** E 档推荐 */
  qc: { mode: string; spotCount: number; threshold: number };
  /** 类目提示词补充基调（注入 n4 扩写，作为全局风格补充，可被卖家 style_hint 覆盖） */
  styleBase: string;
}

// ── 四大类目推荐档（A 方案）──
const BAG: CategoryProfile = {
  key: 'bag', label: '箱包',
  focusDims: ['颜色', '包型轮廓', '五金件（拉链/扣/铆钉）', '材质纹理', '容量与分层'],
  slotRoles: [
    '白底主图', '生活场景（通勤/旅行桌面）', '开合细节特写（拉链/内部分层）',
    '多角度（正/侧/背）', '卖点图（容量展示）', '上身/手持（模特近景）',
    '材质特写（皮革/织纹微距）', '场景变体（户外/书房）', '配件/道具搭配',
  ],
  person: 'foreground_ok',
  whiteTone: 'ecom',
  qc: { mode: 'spot', spotCount: 3, threshold: 80 },
  styleBase: '箱包强调包型挺括感与五金光泽，场景偏都市通勤/旅行，光线干净不过曝',
};

const FASHION: CategoryProfile = {
  key: 'fashion', label: '服饰',
  focusDims: ['主色与配色', '版型廓形', '面料质感', '工艺细节（走线/纽扣/印花）', '穿着比例'],
  slotRoles: [
    '白底主图（平铺或挂拍）', '上身模特图', '细节特写（领口/袖口/五金）',
    '多角度（正面/背面/侧面）', '卖点图（版型/面料功能）', '场景图（街拍/室内）',
    '面料微距', '搭配/叠穿', '场景变体（第二场景）',
  ],
  person: 'foreground_ok',
  whiteTone: 'clean',
  qc: { mode: 'spot', spotCount: 4, threshold: 80 },
  styleBase: '服饰强调版型与面料垂感，模特近景为主，场景自然光不浓艳',
};

const FOOD: CategoryProfile = {
  key: 'food', label: '食品',
  focusDims: ['主色', '包装形态', '材质（纸盒/玻璃/塑料袋）', '比例', 'Logo/品牌标位置'],
  slotRoles: [
    '白底主图（包装居中）', '开袋/食用场景', '卖点图（成分/工艺/产地）',
    '多角度（正面/背面/侧面包装）', '细节特写（配料表/标签）', '食用场景（配餐/摆盘）',
    '规格对比（容量/份量）', '场景变体（第二场景）', '道具搭配',
  ],
  person: 'bg_blur',
  whiteTone: 'ecom',
  qc: { mode: 'spot', spotCount: 2, threshold: 80 },
  styleBase: '食品强调食欲感与包装还原度，场景偏餐桌/生活，暖光不艳',
};

const DIGITAL: CategoryProfile = {
  key: 'digital', label: '3C 数码',
  focusDims: ['主色', '几何形态（尺寸/按键/接口）', '表面材质（金属/磨砂）', '比例', 'Logo 位置'],
  slotRoles: [
    '白底主图（产品 45° 角）', '卖点图（功能/参数可视化）', '细节特写（接口/按键微距）',
    '多角度（正/侧/底）', '使用场景（桌面/手持）', '材质微距', '配件全家福', '场景变体', '卖点图 2',
  ],
  person: 'forbid',
  whiteTone: 'premium',
  qc: { mode: 'full', spotCount: 0, threshold: 80 },
  styleBase: '3C 强调工业设计与金属质感，场景偏桌面/科技调，光线利落',
};

/** 全部类目推荐档（key → profile） */
export const CATEGORY_SHEET: Record<string, CategoryProfile> = {
  bag: BAG, fashion: FASHION, food: FOOD, digital: DIGITAL,
};

export const CATEGORY_KEYS = Object.keys(CATEGORY_SHEET);

/** 中性默认档（类目未选 / VLM 没判出来时用） */
export const NEUTRAL_PROFILE: CategoryProfile = {
  key: '', label: '（未选类目·中性档）',
  focusDims: ['颜色', '形状', '材质', '比例', 'Logo'],
  slotRoles: Array(9).fill(''), // 全走通用卖点图逻辑
  person: '',
  whiteTone: '',
  qc: { mode: 'spot', spotCount: 2, threshold: 80 },
  styleBase: '',
};

/** 取类目档；未知 key → 中性档 */
export function getCategoryProfile(key: string): CategoryProfile {
  return CATEGORY_SHEET[key] ?? NEUTRAL_PROFILE;
}

// ── VLM 自动判类目（输入产品图 → 返回 4 类目 key 之一或 ''）──
const CATEGORY_CLASSIFY_PROMPT = [
  '你是电商品类判别器。观察产品图，从 4 个类目中选 1 个最贴切的：',
  'bag=箱包（包/箱/钱包/背包/旅行袋）',
  'fashion=服饰（衣服/鞋/帽/配饰穿戴类）',
  'food=食品（零食/饮料/生鲜/保健品/酒水）',
  'digital=3C数码（手机/电脑/外设/充电器/小家电/耳机）',
  '都不贴切就输出 none。',
  '严格 JSON 输出（无其他文本）：{ "category": "bag|fashion|food|digital|none", "reason": "15字内" }',
].join('\n');

export interface CategoryClassifyResult {
  category: string; // bag|fashion|food|digital|none
  reason: string;
  source: 'vlm' | 'manual';
}

/**
 * VLM 判类目（产品图 → 4 类目之一）。
 * provider 未配 / 调用失败 → category=''（回中性档），不阻塞。
 */
export async function classifyCategoryByImage(
  providerId: string, modelId: string, imageUrl: string, manualOverride?: string,
): Promise<CategoryClassifyResult> {
  const mo = (manualOverride ?? '').trim();
  if (mo && CATEGORY_SHEET[mo]) return { category: mo, reason: '卖家手选', source: 'manual' };
  if (!providerId || !modelId || !imageUrl) return { category: mo || '', reason: '未配置 VLM/产品图，回中性档', source: 'manual' };
  try {
    const text = await callLLM(providerId, modelId, CATEGORY_CLASSIFY_PROMPT, imageUrl);
    let raw = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
    const s = raw.indexOf('{'), e = raw.lastIndexOf('}');
    if (s >= 0 && e > s) {
      const j = JSON.parse(raw.slice(s, e + 1));
      const c = String(j.category ?? '').toLowerCase();
      const ok = CATEGORY_KEYS.includes(c) ? c : '';
      return { category: ok, reason: String(j.reason ?? '').slice(0, 30) || 'VLM 判定', source: 'vlm' };
    }
    return { category: '', reason: 'VLM 返回无 JSON', source: 'vlm' };
  } catch (e: unknown) {
    console.warn('[categorySheet] VLM 判类目失败（' + (e instanceof Error ? e.message : String(e)).slice(0, 120) + '），回中性档');
    return { category: mo || '', reason: 'VLM 失败回中性档', source: 'manual' };
  }
}

/** 供 n4 节点参数面板：类目下拉选项 */
export const CATEGORY_OPTIONS: Array<{ label: string; value: string }> = [
  { label: '（不指定·中性档）', value: '' },
  ...CATEGORY_KEYS.map(k => ({ label: CATEGORY_SHEET[k].label, value: k })),
];

/** 供 n4 节点参数面板：人物 3 档 + 白底 3 档 + 质检模式 下拉 */
export { LLM_PROVIDER_OPTIONS, LLM_MODELS, TEXT_LLM_MODELS, VLM_MODELS, BULK_IMAGE_MODELS };
