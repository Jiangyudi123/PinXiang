import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { callLLM, LLM_ENDPOINTS, LLM_PROVIDER_OPTIONS, LLM_MODELS } from './llmCommon.ts';
import { PLATFORM_SHEET, PLATFORM_KEYS, getTargetLanguage, getPlatformLanguages } from './platformSheet.ts';
import { ConfigProvider } from '../../config/ConfigProvider.ts';

/** P4.1 跨境平台（region=cross，P4 不碰国内 8 家） */
export const CROSS_PLATFORM_KEYS = Object.keys(PLATFORM_SHEET).filter(k => PLATFORM_SHEET[k].region === 'cross');
/** P4.1 站点选项（所有跨境平台的所有站点，UI 侧按平台过滤） */
const SITE_OPTIONS = [
  { label: '', value:'' },
  ...CROSS_PLATFORM_KEYS.flatMap(k =>
    getPlatformLanguages(k)
      ? Object.keys(PLATFORM_SHEET[k].languages!).map(site => ({ label: `${k}·${site}`, value: `${k}|${site}` }))
      : []
  ),
];

/**
 * PromptExpandNode — 提示词生成（卖点扩写）
 *
 * 定位：从 sellpoint_tier 承接分层卖点（N 条，随平台规格走），
 *       把每条卖点"扩写"成可直接出图的完整提示词（统一产品描述 + 场景/风格/构图）。
 *
 * 关键设计（解决"不同商品卖点相同 → 生成画面产品不统一"问题）：
 *   1. 一次 LLM 调用扩写全部 N 条（不是 N 次独立调用）——同一次调用内
 *      共享同一段"产品身份描述"锚点，保证 N 张图里的产品是同一个
 *   2. 可选喂产品图（image 输入，多模态）——让 LLM 看到真实产品，
 *      扩写时锁定产品外观特征（颜色/形状/材质/Logo 位置），不漂移
 *   3. 输出 prompts[]（N 条，顺序对齐上游 tiered.ranked[]），
 *      下游 prompt_alloc 拿去做槽位/白底拆分，batch_image 逐条出图
 *
 * 参数：
 *   - providerId / modelId：13 家 LLM 下拉（不默认 agnes）
 *   - product_identity：产品身份锚点（手动补充，如"米白色折叠露营灯，圆筒形，顶部旋钮"）
 *     LLM 扩写时把这段身份描述前置到每条提示词，锁死产品外观
 */
export class PromptExpandNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'prompt_expand',
    label: '提示词生成',
    category: 'Processing',
    inputs: [
      { id: 'tiered', name: '分层卖点', type: DataType.RESULT, description: 'sellpoint_tier 的 tiered 输出（ranked[]/N/platformKey）' },
      { id: 'image', name: '产品图', type: DataType.IMAGE, optional: true, description: '产品主体图（多模态参考，锁产品外观）' },
      { id: 'identity', name: '结构化特征', type: DataType.RESULT, optional: true, description: 'product_identity 的 identity 输出（5 类结构化特征，最高优先级锚点）' },
      { id: 'product_identity', name: '兜底锚点', type: DataType.TEXT, optional: true, description: 'product_identity 的 anchor_text 输出（自然语言兜底锚点，VLM 失败时用）' },
      { id: 'title', name: '商品标题', type: DataType.TEXT, optional: true, description: '5A：sku1 的 title 输出，LLM 扩写时作为商品身份约束，不走旧 identity 缓存' },
    ],
    outputs: [
      { id: 'prompts', name: '提示词列表', type: DataType.PROMPT, description: 'N 条完整出图提示词（换行分隔，对齐 ranked[]）' },
      { id: 'product_identity', name: '产品身份', type: DataType.TEXT, description: 'LLM 生成的产品统一描述（锚点）' },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'providerId', label: 'LLM Provider', type: 'select', default: '', options: LLM_PROVIDER_OPTIONS },
      { key: 'modelId', label: 'LLM 模型', type: 'select', default: '', options: [
        { label: '（请选模型）', value: '' },
        ...LLM_MODELS,
      ]},
      { key: 'product_identity', label: '产品身份锚点', type: 'textarea', default: '', description: '如"米白色折叠露营灯，圆筒形，顶部旋钮"，前置到每条提示词锁外观' },
      { key: 'style_hint', label: '风格/场景提示', type: 'string', default: '', description: '如"北欧极简，室内桌面场景，柔和自然光"，作为全局风格基调' },
      // P4.1 站点语言（跨境）：平台 + 站点双下拉，选完自动带出目标语言（卖家不用手填）
      { key: 'site_language', label: 'P4 站点语言', type: 'select', default: '', options: SITE_OPTIONS, description: '跨境平台按站点选目标语言，选 Ozon·全→自动俄文、TikTok Shop·日区→自动日文；国内平台不出现在下拉' },
    ],
    icon: '',
    description: '承接分层卖点 → LLM 批量扩写为完整出图提示词（产品统一性锚定）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'prompt_expand', PromptExpandNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // 1. 承接上游分层卖点
    const tieredIn = ctx.inputs.get('tiered');
    const tiered = (tieredIn?.value ?? tieredIn) as any;
    const ranked: string[] = Array.isArray(tiered?.ranked) ? tiered.ranked : [];
    const N: number = Number(tiered?.N ?? ranked.length);
    const platformKey: string = String(tiered?.platformKey ?? '');
    const platformLabel: string = String(tiered?.platform ?? platformKey);

    if (ranked.length === 0) {
      throw new Error('PromptExpandNode: 上游 tiered 为空，请确认 sellpoint_tier 已连线且成功执行');
    }

    const p = ctx.params as Record<string, unknown>;
    const providerId = String(p.providerId ?? '');
    const modelId = String(p.modelId ?? '');
    const manualIdentity = String(p.product_identity ?? '').trim();
    const styleHint = String(p.style_hint ?? '').trim();

    // P4.1 站点语言：从 site_language 参数解析 "平台Key|站点" → 目标语言码（自动带出，卖家不用手填）
    const siteLanguageParam = String(p.site_language ?? '').trim();
    let targetLanguage: string | undefined;
    let targetSite: string | undefined;
    if (siteLanguageParam) {
      const [slPlatform, slSite] = siteLanguageParam.split('|');
      // 校验：选的站点必须属于已选平台（platformKey 来自上游 tiered）；
      // 若上游平台与下拉选的站点平台不一致，提示但以实际 platformKey 为准
      if (slPlatform && slPlatform !== platformKey) {
        console.warn(`[PromptExpandNode] 站点语言选的「${slPlatform}」与上游平台「${platformKey}」不一致，以上游为准`);
      }
      targetLanguage = getTargetLanguage(platformKey, slSite || undefined);
      targetSite = slSite || undefined;
      if (targetLanguage) {
        console.log(`[PromptExpandNode] P4.1 站点语言：${platformKey} ${targetSite ?? '(默认)'} → ${targetLanguage}`);
      }
    } else {
      // 留空：跨境平台用默认语言（defaultLanguage），国内平台无语言要求
      if (PLATFORM_SHEET[platformKey]?.region === 'cross') {
        targetLanguage = getTargetLanguage(platformKey, undefined);
        targetSite = undefined;
        if (targetLanguage) console.log(`[PromptExpandNode] P4.1 未选站点，用平台默认语言 ${platformKey} → ${targetLanguage}`);
      }
    }

    // 优先级：结构化特征（product_identity 节点）> 手动锚点（product_identity param）> LLM 自生成
    // 连接 product_identity 节点的 identity 口时，直接取 5 类特征拼成锚点，不再让 LLM 自写（锁死不漂移）
    const identityIn = ctx.inputs.get('identity');
    const structuredAnchor = (() => {
      const v = identityIn?.value;
      if (!v || typeof v !== 'object') return '';
      const fields = ['color', 'shape', 'material', 'ratio', 'logo'];
      const src = String((v as any).source ?? '');
      // 手动/VLM/fallback 都算结构化锚点；但 source=none（无）忽略
      if (src === 'none') return '';
      return fields
        .map(k => (v as any)[k])
        .filter((x: unknown) => typeof x === 'string' && x.trim() && x !== '未识别' && x !== '无')
        .join('，');
    })();
    // 优先级：结构化特征（identity 口）> 兜底自然语言锚点（product_identity 口）> 手动参数（product_identity param）> LLM 自写
    const fallbackAnchorIn = ctx.inputs.get('product_identity');
    const fallbackAnchorText = String(fallbackAnchorIn?.value ?? '').trim();
    const effectiveAnchor = structuredAnchor || fallbackAnchorText || manualIdentity;
    // P4：身份来源标注 —— 有锚点（结构化/兜底/手填）算 manual；一个都没有 → 本节点让 LLM 自己看图猜，算 auto
    const identitySource: 'auto' | 'manual' = effectiveAnchor ? 'manual' : 'auto';
    if (structuredAnchor) {
      console.log(`[PromptExpandNode] 使用结构化特征锚点（${structuredAnchor.length} 字，来源 product_identity 节点）`);
    } else if (fallbackAnchorText) {
      console.log(`[PromptExpandNode] 使用自然语言兜底锚点（${fallbackAnchorText.length} 字，来源 product_identity.anchor_text）`);
    }

    const imageNodeResult = ctx.inputs.get('image');
    // image 输入可能是 { url } 对象或字符串，归一化为字符串
    const imageSrc = (() => {
      const v = imageNodeResult?.value;
      if (typeof v === 'string') return v || undefined;
      if (v && typeof v === 'object') return String((v as any).url ?? (v as any).image ?? '') || undefined;
      return undefined;
    })();

    if (!providerId || !modelId) {
      throw new Error('PromptExpandNode: 未选择 LLM Provider/Model（下拉选择不默认，请指定）');
    }

    // 5A：商品 title（sku1 title 口注入），非空时加进扩写 prompt 约束 LLM 按新商品识别，
    // 避免复用旧 identity 缓存（戒指复用手袋 identity 的串台根因）
    const titleIn = ctx.inputs.get('title');
    const productTitle = String(titleIn?.value ?? '').trim();

    // 2. 组扩写 prompt（一次调用扩全部 N 条，共享产品身份锚点）
    // P4.1 语言要求：跨境平台注入"图上文字/说明用目标语言"，避免中文/错语言出现在图上
    const LANGUAGE_NAMES_: Record<string, string> = {
      en: 'English', ja: '日本語', de: 'Deutsch', fr: 'Français', it: 'Italiano', es: 'Español',
      id: 'Bahasa Indonesia', ms: 'Bahasa Melayu', th: 'ไทย', vi: 'Tiếng Việt',
      ru: 'Русский', hi: 'हिन्दी', pt: 'Português', si: 'සිංහල', my: 'မြန်မာ', ne: 'नेपाली',
    };
    const langName = targetLanguage ? (LANGUAGE_NAMES_[targetLanguage] ?? targetLanguage) : '';
    const langReq = targetLanguage && targetLanguage !== 'zh'
      ? [
          `【MANDATORY LANGUAGE RULE — HIGHEST PRIORITY】`,
          `Write EVERY prompt in ${langName} (language code: ${targetLanguage}).`,
          `Do NOT use Chinese characters anywhere in the ${ranked.length} prompt lines, including the【N】 labels content.`,
          `Only the fixed structural markers (【身份】/【1】…) stay as-is; everything after them must be ${langName}.`,
          targetSite ? `Target marketplace: ${platformLabel} · ${targetSite}.` : `Target marketplace: ${platformLabel}.`,
        ].join('\n')
      : (targetLanguage
          ? `\n\n语言要求：目标市场为「${platformLabel}」，所有文案用中文（语言码 zh）。`
          : '');
    const expandPrompt = [
      ...(langReq ? [langReq, ''] : []),
      `你是一名电商主图提示词专家。下面是一个电商平台（${platformLabel}）的商品，有 ${ranked.length} 个卖点：`,
      ranked.map((sp, i) => `  ${i + 1}. ${sp}`).join('\n'),
      '',
      effectiveAnchor
        ? `产品身份锚点（必须原样写入每条提示词，锁死外观不漂移，不要改写）：${effectiveAnchor}`
        : productTitle
          ? `产品身份锚点（5A：无结构化特征，必须从下方商品标题识别品类/材质/颜色/结构，禁止看图脑补成其他品类）：${productTitle}`
          : '（未提供身份锚点，请先根据产品图总结一段产品身份描述作为锚点）',
      productTitle ? `商品标题（5A：必须基于此标题识别品类/材质/颜色/结构作为身份锚点，禁止套用其他品类、禁止看图脑补成旧商品/手袋/手机壳）：${productTitle}` : '',
      styleHint ? `全局风格基调：${styleHint}` : '',
      langReq,
      '',
      '要求（四段式统一话术，逗号连写）：',
      '每条出图提示词必须按固定四段顺序、用逗号连写，让出图模型没有自由发挥空间：',
      '  ①风格锚点（场景/光线/背景，必须"按该卖点内容 + 当前槽位角色"差异化作不同画面，N 张图画面不得雷同；见下方槽位角色表）',
      '  ②主体锚定（固定一段：产品与参考图 100% 一致：形状、比例、颜色（含盖/提绳/配件配色）、材质（织物/硅胶/塑料/金属不可替换）、品牌 logo 与包装文字原样保留；禁止变形、禁止改配色、禁止编造或改写文字）',
      '  ③卖点强调（本张只突出"这一条"卖点，重点呈现、细节清晰、小部件/配件/纹理不糊；不同槽位强调不同卖点，不得多张抄同一卖点；若产品带品牌 logo 必须原样保留不修改）',
      '  ④负面约束（固定一段：禁止乱码 logo，禁止多余配件，禁止产品变形；非人物产品加"禁止人脸人体"，人物产品改为"人物虚化不抢主体"）',
      '',
      '槽位角色表（① 段按此错开画面，保证每张不同场景/角度/光线）：',
      '  第 1 张（主图）：纯白 #FFFFFF 背景棚拍，产品居中正视，占画面 70%~80%，硬光，无多余元素',
      '  第 2 张：微距特写，45°俯拍，突出材质/纹理/工艺细节，柔光',
      '  第 3 张：使用场景，生活化真实环境（与该卖点功能匹配），自然光',
      '  第 4 张：场景变体①，不同角度（俯拍/侧拍/斜 45°）+ 不同光线',
      '  第 5 张：场景变体②，换背景色调 + 换构图（对称/三分/对角线）',
      '  第 6~N 张：场景变体③/④/…，每轮换一个拍摄角度或光线方向，画面继续错开',
      '  规则：相邻两张 ① 段不得重复同一场景/角度；③ 段每条只讲"本张"卖点；',
      '0. 先输出【产品身份】一段（20-40字，描述产品外观：颜色/形状/材质/关键结构），作为每条 ② 的前置锚点',
      '1. 逐条扩写：每个卖点 → 1 条完整出图提示词（中文），严格按 ①,②,③,④ 四段逗号连写，可直接喂给图像生成模型',
      '2. 输出格式（严格遵守）：',
      '【身份】xxx',
      '【1】①风格锚点, ②主体锚定, ③卖点强调, ④负面约束',
      '【2】①风格锚点, ②主体锚定, ③卖点强调, ④负面约束',
      '……',
      `【${ranked.length}】①风格锚点, ②主体锚定, ③卖点强调, ④负面约束`,
      `3. 每条 80-150 字，①③ 按卖点写，②④ 固定；不要序号以外的多余解释`,
    ].filter(Boolean).join('\n');

    // 3. 调 LLM
    let llmText: string;
    
      // 远程 URL（如 n2 抠图输出的 agnes 平台 URL）Agnes chat 模型直接下载会超时，
      // 先下载成 base64 data URI 喂；失败则跳过图片只用文本（不拖垮整节点）
      let imageRef = imageSrc;
      if (imageSrc && /^https?:\/\/\S+/.test(imageSrc)) {
        try {
          const imgRes = await fetch(imageSrc);
          if (imgRes.ok) {
            const buf = await imgRes.arrayBuffer();
            const ext = (imageSrc.split('.').pop()?.toLowerCase() || 'png');
            const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
            imageRef = 'data:' + mime + ';base64,' + Buffer.from(buf).toString('base64');
            console.log('[PromptExpandNode] 远程产品图下载为 base64 data URI（' + buf.byteLength + ' bytes）');
          } else {
            console.warn('[PromptExpandNode] 远程产品图下载失败（' + imgRes.status + '），跳过图片只用文本');
            imageRef = undefined;
          }
        } catch (e: any) {
          console.warn('[PromptExpandNode] 远程产品图下载异常（' + e.message + '），跳过图片只用文本');
          imageRef = undefined;
        }
      }
      llmText = await callLLM(providerId, modelId, expandPrompt, imageRef);
      // 修复「设置俄文/泰文却输出中文」：生成后检查汉字占比，超标即重试一次（强指令），仍超标则告警
      const cjkRatio = (t: string) => {
        const cjk = (t.match(/[\u4e00-\u9fa5]/g) || []).length;
        const letters = (t.match(/[A-Za-z\u00c0-\u024f\u0400-\u04ff\u0e00-\u0e7f]/g) || []).length + cjk;
        return letters === 0 ? 0 : cjk / letters;
      };
      if (targetLanguage && targetLanguage !== 'zh' && cjkRatio(llmText) > 0.15) {
        console.warn(`[PromptExpandNode] 目标语言 ${targetLanguage} 但输出含大量汉字（占比 ${(cjkRatio(llmText) * 100).toFixed(0)}%），重试一次强制 ${targetLanguage}`);
        const retryPrompt = [
          `【CRITICAL】Your previous answer was written in Chinese. That is WRONG.`,
          `Rewrite ALL ${ranked.length} prompts in ${langName} ONLY. Zero Chinese characters allowed.`,
          `Keep the same meaning, same 4-section structure, same product identity.`,
          ``,
          expandPrompt,
        ].join('\n');
        const retryText = await callLLM(providerId, modelId, retryPrompt, imageRef);
        if (cjkRatio(retryText) < cjkRatio(llmText)) llmText = retryText;
      }
      console.log(`[PromptExpandNode] LLM ${providerId}/${modelId} 扩写 ${ranked.length} 条完成（${llmText.length} 字）${imageRef ? '（含产品图参考）' : ''}`);
    

    // 4. 解析
    const lines = llmText.split(/\n+/).map(s => s.trim()).filter(Boolean);
    let identity = '';
    const prompts: string[] = [];
    for (const line of lines) {
      const m = line.match(/^【(身份|identity)\s*】\s*(.*)$/i);
      if (m) { identity = m[2].trim(); continue; }
      const m2 = line.match(/^【(\d+)】\s*(.*)$/);
      if (m2 && Number(m2[1]) >= 1 && Number(m2[1]) <= ranked.length) {
        prompts[Number(m2[1]) - 1] = m2[2].trim();
      }
    }
    // 兜底：LLM 没按格式输出 → 原文按行切分
    if (prompts.length === 0) {
      const fallback = lines.filter(l => !/^【身份】/.test(l));
      for (let i = 0; i < Math.min(ranked.length, fallback.length); i++) prompts[i] = fallback[i];
      console.warn(`[PromptExpandNode] LLM 未按【N】格式输出，降级为按行切分（${fallback.length} 行）`);
    }
    // 缺口兜底：LLM 漏条 → 用"身份+卖点"裸拼（锚点优先用结构化/手动，不依赖 LLM 自写）
    const anchorForFill = effectiveAnchor || identity;
    while (prompts.length < ranked.length) {
      prompts.push(`${anchorForFill ? anchorForFill + '；' : ''}卖点"${ranked[prompts.length]}"的产品主图特写`);
    }
    prompts.length = N; // 对齐 N

    // 5. 输出
    const nr = new Map<string, NodeResult>();
    nr.set('prompts', {
      portId: 'prompts',
      type: DataType.PROMPT,
      value: prompts.join('\n'),
      metadata: {
        N,
        platformKey,
        identity,
        // P4：auto = 产品身份靠 AI 猜（结果墙应提示"自动识别，建议核对"）；manual = 有明确锚点
        identitySource,
        // P4.1 目标语言（跨境：图上文字/说明语言码，下游 N7 兜底消费）
        targetLanguage,
        targetSite,
        // 修复：把源产品图透传给下游 batch_image，作为一致性校验的参考图兜底
        // （避免"没接 SKU 采集 → 没有参考图 → 整批质检跳过"）
        sourceImage: imageSrc || undefined,
        // 语言自检结果：目标语言非中文但输出仍是中文时，供结果墙提示「语言可能未生效」
        languageWarning: (() => {
          if (!targetLanguage || targetLanguage === 'zh') return '';
          const cjk = (llmText.match(/[\u4e00-\u9fa5]/g) || []).length;
          const letters = (llmText.match(/[A-Za-z\u00c0-\u024f\u0400-\u04ff\u0e00-\u0e7f]/g) || []).length + cjk;
          const ratio = letters === 0 ? 0 : cjk / letters;
          return ratio > 0.15 ? `提示词仍以中文为主（${(ratio * 100).toFixed(0)}%），目标语言 ${targetLanguage} 可能未生效，请核对图上文字` : '';
        })(),
        perSellpoint: prompts.map((pr, i) => ({ index: i, sellpoint: ranked[i], prompt: pr })),
      },
    });
    nr.set('product_identity', { portId: 'product_identity', type: DataType.TEXT, value: identity });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success' });

    console.log(`[PromptExpandNode] ${platformLabel} N=${N}，身份锚点 ${identity.length} 字，${prompts.length} 条扩写完成${targetLanguage ? `（P4.1 目标语言 ${targetLanguage}${targetSite ? '·' + targetSite : ''}）` : ''}`);
    return nr;
  }
}
