import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { callLLM } from './llmCommon.ts';
import { PLATFORM_SHEET } from './platformSheet.ts';

/** SKU 条目 — 一个变体 */
export interface SkuItem {
  name: string;       // 变体名，如"白色 XL"
  image: string | null; // 主图 URL（可缺）
  price?: string;
  isMain?: boolean;
  /** 各变体维度值：{颜色:"白色", 尺码:"XL"} */
  layers: Record<string, string>;
}

const RETRY_UAS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:126.0) Gecko/20100101 Firefox/126.0',
];

async function fetchPage(url: string, maxRetries = 3): Promise<{ html: string; status: number }> {
  let lastErr: string = '';
  for (let i = 0; i < maxRetries; i++) {
    try {
      const ua = RETRY_UAS[i % RETRY_UAS.length];
      const res = await fetch(url, {
        headers: {
          'User-Agent': ua,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      return { html, status: res.status };
    } catch (e: any) {
      lastErr = e?.message ?? String(e);
      console.warn(`[SkuCrawlerNode] 重试 ${i + 1}/${maxRetries}: ${lastErr}`);
      if (i < maxRetries - 1) await new Promise(r => setTimeout(r, 1000 * (i + 1)));
    }
  }
  throw new Error(`爬取失败（${maxRetries} 次重试后）: ${lastErr}`);
}

/**
 * SkuCrawlerNode — 阶段 1：商品 SKU 抓取器
 *
 * 输入：商品链接（url）、目标平台（platform）、勾选的变体层（variantLayers）
 * 输出：sku_list（结构化 SKU 数组）、main_sku（主推款）、skus_json（JSON 文本供下游解析）
 *
 * 三级接力兜底（N5）：
 *   1. 直接 fetch 页面 → 尝试用 LLM 从 HTML 中解析 SKU
 *   2. 失败 → LLM 从页面摘要中推断 SKU 列表
 *   3. 仍失败 → 挂起等待人工输入（通过 pendingInputs）
 */
export class SkuCrawlerNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'sku_crawler',
    label: 'SKU 抓取器',
    category: 'Processing',
    inputs: [
      { id: 'url', name: '商品链接', type: DataType.TEXT, description: '商品详情页 URL' },
      { id: 'platform', name: '平台', type: DataType.TEXT, description: '目标平台（Lazada/TikTok Shop/Shopee…）' },
    ],
    outputs: [
      { id: 'sku_list', name: 'SKU 列表', type: DataType.RESULT, description: '结构化的 SKU 数组（每个 SKU 含 name/image/layers）' },
      { id: 'skus_json', name: 'SKU JSON', type: DataType.TEXT, description: 'JSON 文本供上游槽位分配节点解析' },
      { id: 'main_sku_image', name: '主推款图', type: DataType.IMAGE, description: '主推款参考图 URL（缺图 SKU 代出用）' },
      { id: 'main_images', name: '主图列表', type: DataType.RESULT, description: '全量主图 URL 数组（注入路径下含下载后的本地资产）' },
      { id: 'title', name: '商品标题', type: DataType.TEXT, description: '1C/5A：商品 title（注入路径下从 providerPayload.title 取），供 SellPointTierNode 缓存键 + ProductIdentityNode 识别约束' },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'url', label: '商品链接', type: 'string', default: '', description: '不连线时在此填写商品详情页 URL，如 Lazada/TikTok/Shopee 链接' },
      { key: 'providerId', label: 'LLM Provider', type: 'select', default: '', options: [
        { label: '（请选择）', value: '' },
        { label: 'Agnes', value: 'agnes' },
        { label: 'GPT', value: 'openai' },
        { label: 'Qwen VL', value: 'qwen_image' },
        { label: 'Local Mock', value: 'localmock' },
      ]},
      { key: 'modelId', label: '模型', type: 'select', default: 'agnes-3.0-flash', options: [
        { label: 'agnes-3.0-flash', value: 'agnes-3.0-flash' },
        { label: 'agnes-2.5-flash', value: 'agnes-2.5-flash' },
        { label: 'gpt-4o', value: 'gpt-4o' },
        { label: 'qwen-vl-max-latest', value: 'qwen-vl-max-latest' },
      ]},
      { key: 'variantLayers', label: '参与组合的变体层', type: 'textarea', default: '颜色,尺码', description: '逗号分隔，如"颜色,尺码"或只填"颜色"' },
      { key: 'maxRetries', label: '最大重试次数', type: 'number', default: 3 },
      { key: 'manualSkus', label: '手动 SKU 列表', type: 'textarea', default: '', description: '当自动爬取失败时填入：每行一个 SKU，格式"name|image_url"，image_url 为空表示缺图' },
      { key: 'providerPayload', label: '外部注入载荷', type: 'textarea', default: '', description: '由浏览器插件/分享链接注入的 JSON 字符串，跳过自动爬取。格式: {"url","platform","title","mainSkuImage","mainImages":[],"skus":[{"name","image","isMain"}]}。注入时优先级最高。' },
    ],
    icon: '🔍',
    description: '爬取商品链接获取所有 SKU（颜色/尺码等变体），输出结构化列表供槽位分配使用',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'sku_crawler', SkuCrawlerNode.DEFINITION);
  }

  private async parseSkusViaLLM(html: string, url: string, providerId: string, modelId: string): Promise<SkuItem[]> {
    const prompt = `你是一位电商数据分析师。请从以下商品页面 HTML 中提取所有 SKU 变体信息。

商品链接：${url}

**输出要求**：
1. 找出所有变体维度（颜色、尺码、规格、口味等），以及每个维度的可选值
2. 按用户指定的组合逻辑生成 SKU 列表（如"颜色×尺码"做笛卡尔积）
3. 每个 SKU 尽量找到对应的图片 URL（通常是缩略图或变体图）
4. 第一个有图的 SKU 标记为"isMain":true（主推款）
5. 没有图的 SKU image 字段为 null，但 name 和 layers 必须保留

**输出格式**（严格的 JSON 数组，不要任何额外文字）：
\`\`\`json
[
  {
    "name": "白色 XL",
    "image": "https://example.com/image1.jpg",
    "layers": {"颜色": "白色", "尺码": "XL"},
    "isMain": true
  },
  {
    "name": "黑色 XL",
    "image": null,
    "layers": {"颜色": "黑色", "尺码": "XL"},
    "isMain": false
  }
]
\`\`\`

页面 HTML（截取关键部分，可能不完整）：
\`\`\`html
${html.slice(0, 8000)}
\`\`\`

注意：如果 HTML 中没有足够的 SKU 信息，请根据页面标题、元数据、可见文本尽可能推断 SKU 列表。返回严格的 JSON 数组。`;

    const result = await callLLM(providerId, modelId, prompt);
    // 提取 JSON 数组
    const jsonMatch = result.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error(`LLM 返回格式错误，未找到 JSON 数组：${result.slice(0, 200)}`);
    const parsed = JSON.parse(jsonMatch[0]) as any[];
    return parsed.map((item: any) => ({
      name: String(item.name || '未知'),
      image: item.image ? String(item.image) : null,
      price: item.price ? String(item.price) : undefined,
      isMain: !!item.isMain,
      layers: item.layers && typeof item.layers === 'object' ? item.layers : {},
    }));
  }

  private parseManualSkus(raw: string): SkuItem[] {
    return raw.split('\n').filter(Boolean).map(line => {
      const [name, img, ...rest] = line.split('|');
      const layers: Record<string, string> = {};
      // 尝试从 name 中解析变体层（简单启发：提取括号内容）
      const layerMatches = name.match(/\[(.+?)\]/g);
      if (layerMatches) {
        layerMatches.forEach(m => {
          const inner = m.slice(1, -1);
          const [k, v] = inner.split(':');
          if (k && v) layers[k.trim()] = v.trim();
        });
      }
      return {
        name: name.trim(),
        image: img?.trim() || null,
        layers,
        isMain: false,
      };
    }).filter(s => s.name);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const urlInput = String(ctx.inputs.get('url')?.value ?? '').trim();
    // url 优先取连线输入；为空时读 params.url（卖家在节点参数里手填商品链接）
    let url = urlInput || String(ctx.params.url ?? '').trim();
    const platformKey = String(ctx.inputs.get('platform')?.value ?? ctx.params.platform ?? '').trim();
    const providerId = String(ctx.params.providerId ?? '');
    const modelId = String(ctx.params.modelId ?? 'agnes-3.0-flash');
    const variantLayersRaw = String(ctx.params.variantLayers ?? '颜色,尺码').trim();
    const maxRetries = Number(ctx.params.maxRetries ?? 3) || 3;
    const manualSkusRaw = String(ctx.params.manualSkus ?? '').trim();

    // ── 步骤 0：外部注入载荷（最高优先级）────────────────────────
    // 浏览器插件把 1688 页面里已渲染好的图 URL + SKU 直接喂进来，
    // 跳过裸 fetch（国内平台动态渲染+反爬，裸 fetch 大概率拿空壳）。
    // providerPayload 是 JSON 字符串（textarea 参数），也兼容直接传对象。
    let providerPayload: any = null;
    let rawPayload: any = ctx.params.providerPayload;
    if (typeof rawPayload === 'string' && rawPayload.trim()) {
      try { rawPayload = JSON.parse(rawPayload); } catch { rawPayload = null; }
    }
    if (rawPayload && typeof rawPayload === 'object' && (rawPayload.mainSkuImage || (Array.isArray(rawPayload.mainImages) && rawPayload.mainImages.length > 0) || (Array.isArray(rawPayload.skus) && rawPayload.skus.length > 0))) {
      providerPayload = rawPayload;
      if (rawPayload.url) url = String(rawPayload.url);
      console.log(`[SkuCrawlerNode] 使用外部注入载荷（跳过爬取）: mainImages=${rawPayload.mainImages?.length ?? 0} skus=${rawPayload.skus?.length ?? 0} url=${url}`);
      // 诊断：注入载荷解析后为空（无图无 SKU）→ 明确记录原因，避免下游拿到空输入时无法定位
      if (!providerPayload?.mainSkuImage && !Array.isArray(providerPayload?.mainImages) || providerPayload.mainImages.length === 0) {
        console.warn(`[SkuCrawlerNode] 注入载荷未带 mainSkuImage/mainImages，下游 main_sku_image 将输出空（检查喂料 token 是否过期/浏览器插件未渲染完成）`);
      }
    }

    // url 为空时：不报错，直接走手动兜底（N5 设计：缺链接用 manualSkus）
    // url 非空时：正常 fetch + LLM 解析，失败再兜底
    let skus: SkuItem[] = [];
    let parseError: string | null = null;

    // ── 外部注入快车道：直接用载荷里的 SKU 列表，不走 LLM 解析 ──
    if (providerPayload) {
      // 载荷带 skus → 直接用（插件侧已从页面渲染 DOM 抠好）
      if (Array.isArray(providerPayload.skus) && providerPayload.skus.length > 0) {
        skus = providerPayload.skus.map((s: any) => ({
          name: String(s.name || s.label || '未知'),
          image: s.image ? String(s.image) : null,
          price: s.price ? String(s.price) : undefined,
          isMain: !!s.isMain,
          layers: s.layers && typeof s.layers === 'object' ? s.layers : {},
        }));
      }
      // 没带 skus 但带了 mainSkuImage → 构造一个单 SKU（主推）兜底
      if (skus.length === 0 && providerPayload.mainSkuImage) {
        skus = [{
          name: providerPayload.title ? String(providerPayload.title).slice(0, 40) : '主推款',
          image: String(providerPayload.mainSkuImage),
          layers: {},
          isMain: true,
        }];
      }
      parseError = null; // 注入路径成功时清掉自动解析错误
      console.log(`[SkuCrawlerNode] 注入路径产出 ${skus.length} 个 SKU`);
    }

    if (!providerPayload) {
      if (url) {
        // ── 步骤 1：fetch 页面 ──────────────────────────────────────
        console.log(`[SkuCrawlerNode] 开始爬取: ${url}（平台=${platformKey || '未指定'}，变体层=${variantLayersRaw}）`);
        const { html } = await fetchPage(url, maxRetries);

        // ── 步骤 2：LLM 解析 SKU ───────────────────────────────────
        if (providerId && modelId) {
          try {
            skus = await this.parseSkusViaLLM(html, url, providerId, modelId);
            console.log(`[SkuCrawlerNode] LLM 解析出 ${skus.length} 个 SKU`);
          } catch (e: any) {
            parseError = e?.message ?? String(e);
            console.warn(`[SkuCrawlerNode] LLM 解析失败: ${parseError}`);
          }
        } else {
          parseError = '未配置 LLM Provider/Model，跳过自动解析';
        }
      } else {
        parseError = '商品链接为空，跳过爬取';
        console.log('[SkuCrawlerNode] url 为空，跳过爬取，直接进入手动兜底');
      }

      // ── 步骤 3：兜底——手动输入 ─────────────────────────────────
      if ((!skus || skus.length === 0) && manualSkusRaw) {
        console.log('[SkuCrawlerNode] 使用手动 SKU 列表兜底（自动解析无结果或 url 为空）');
        skus = this.parseManualSkus(manualSkusRaw);
      }

      // url 和 manualSkus 都没有 → 空结果（status=empty，不报错）
      if (skus.length === 0 && !url && !manualSkusRaw) {
        parseError = '未提供商品链接，也未填写手动 SKU 列表';
      }
    }

    // ── 步骤 4：确定主推款（K1：第一个有图的 SKU）──────────────
    if (skus.length > 0) {
      const mainIdx = skus.findIndex(s => s.image);
      if (mainIdx >= 0) {
        skus = skus.map((s, i) => ({ ...s, isMain: i === mainIdx }));
      } else {
        // 全部无图，第一个当主推
        skus[0] = { ...skus[0], isMain: true };
      }
    }

    // ── 步骤 5：构建结果 ───────────────────────────────────────
    const nr = new Map<string, NodeResult>();

    // sku_list：结构化数组（RESULT 类型）
    nr.set('sku_list', {
      portId: 'sku_list',
      type: DataType.RESULT,
      value: skus,
      metadata: {
        url,
        platformKey,
        variantLayers: variantLayersRaw.split(',').map(s => s.trim()).filter(Boolean),
        total: skus.length,
        hasMain: skus.some(s => s.isMain),
        mainSkuName: skus.find(s => s.isMain)?.name,
      },
    });

    // skus_json：JSON 文本（TEXT 类型，供上游 PromptAllocNode / 槽位分配节点解析）
    const skusJson = JSON.stringify(skus, null, 2);
    nr.set('skus_json', {
      portId: 'skus_json',
      type: DataType.TEXT,
      value: skusJson,
    });

    // main_sku_image：主推款参考图 URL（注入路径下优先用 payload.mainSkuImage）
    // 阶段 1·断头兜底：主推款无图但 main_images 有备用图时，回填第一张有效备用图，
    // 避免下游 sellpoint_tier 拿到空图直接走"无图"路径（整条链路停摆）。
    const mainSku = skus.find(s => s.isMain);
    const mainSkuImageUrlDirect = (providerPayload?.mainSkuImage && skus.length > 0)
      ? String(providerPayload.mainSkuImage)
      : (mainSku?.image ?? '');
    // 备用图优先级：providerPayload.mainImages[0] → skus 里第一个有图的非主推款 → ''
    const backupFromPayload = (providerPayload?.mainImages?.length ?? 0) > 0
      ? String(providerPayload.mainImages[0]) : '';
    const backupFromSkus = skus.find(s => !s.isMain && s.image)?.image ?? '';
    const backupImage = backupFromPayload || backupFromSkus;

    let mainSkuImageUrl: string;
    let usedFallback = false;
    if (mainSkuImageUrlDirect) {
      mainSkuImageUrl = mainSkuImageUrlDirect;
    } else if (backupImage) {
      mainSkuImageUrl = backupImage;
      usedFallback = true;
      console.warn(`[SkuCrawlerNode] 主推款无图，使用备用图兜底: ${backupImage.slice(0, 60)}`);
    } else {
      mainSkuImageUrl = '';
    }
    nr.set('main_sku_image', {
      portId: 'main_sku_image',
      type: DataType.IMAGE,
      value: mainSkuImageUrl,
      metadata: {
        skuName: mainSku?.name,
        source: providerPayload ? 'injected' : 'crawl',
        usedFallback,
      },
    });

    // main_images：全量主图 URL 列表（注入路径下用 payload.mainImages，下游可多参考）
    const mainImagesList: string[] = providerPayload?.mainImages?.length
      ? providerPayload.mainImages.map(String)
      : skus.filter(s => s.image).map(s => s.image as string);
    nr.set('main_images', {
      portId: 'main_images',
      type: DataType.RESULT,
      value: mainImagesList,
      metadata: { count: mainImagesList.length, source: providerPayload ? 'injected' : 'crawl' },
    });

    // 1C/5A：商品标题（注入路径下从 providerPayload.title 取；爬取路径下暂为空，后续可从 HTML <title> 提取）
    const productTitle = String(providerPayload?.title ?? '').trim();
    nr.set('title', {
      portId: 'title',
      type: DataType.TEXT,
      value: productTitle,
      metadata: { source: productTitle ? 'injected' : 'none' },
    });

    // status
    const status = skus.length > 0
      ? `success:${skus.length}个SKU${mainSku ? `（主推:${mainSku.name}）` : ''}${parseError ? ` | 自动解析失败:${parseError?.slice(0, 60)}` : ''}`
      : `empty:未解析到SKU${parseError ? `(${parseError.slice(0, 80)})` : ''}，请在"手动SKU列表"参数中填写或检查链接`;
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: status });

    console.log(`[SkuCrawlerNode] 完成：${skus.length} 个 SKU，主推=${mainSku?.name ?? '无'}`);
    return nr;
  }
}
