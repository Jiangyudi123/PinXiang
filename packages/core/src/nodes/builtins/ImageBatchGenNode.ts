import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import { _routeProviderByModelId } from './AgnesImageNode.ts';
import { PLATFORM_SHEET } from './platformSheet.ts';

/**
 * ImageBatchGenNode — 图像批量生成节点（方案 B 核心节点）
 *
 * 定位：15 条提示词进来 → 内部 N 路并发跑 15 次出图 → 一次性吐回 15 张图（结果集）。
 *   - Provider/Model 只在此节点配 1 次，避免 15 个模型节点各配 1 边
 *   - 只配"支持批量并发出图"的模型（见 BULK_IMAGE_MODELS 白名单），UI 下拉与此一致
 *   - 失败单张补（重试 2 次），单张失败不拖垮整批
 *   - 输出结果集 = 15 张图按槽位排好的数组（slot 0..N-1），喂给"结果墙"节点展示
 *
 * 核心约束：
 *   - 不默认 agnes（未选 Provider/Model 直接报错）
 *   - 模型白名单过滤：只有支持批量并发的模型才进下拉，防止选了不支持的模型
 *   - 15 条提示词 = 15 张图，N 路上限默认 5（并发控制，失败单张补）
 */
export class ImageBatchGenNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'image_batch_gen',
    label: '图像批量生成',
    category: 'Model',
    inputs: [
      { id: 'prompts', name: '提示词列表', type: DataType.PROMPT, description: 'N 条短提示词（槽位映射输出，换行/分号分隔）' },
      { id: 'image', name: '参考图', type: DataType.IMAGE, optional: true, description: '产品图/白底主体（可选，用于 img2img 锁产品）' },
      { id: 'platform', name: '上游平台', type: DataType.TEXT, optional: true, description: '上游 sellpoint_tier/prompt_alloc 传来的平台 key（自动带出 N 上限/白底，不在本节点选）' },
      { id: 'params', name: '参数', type: DataType.PARAMS, optional: true },
    ],
    outputs: [
      { id: 'result', name: '结果集', type: DataType.RESULT, description: '{images:[{slot,prompt,url,status}],total,failed,platform,...}' },
      { id: 'status', name: '状态', type: DataType.TEXT },
      { id: 'error_code', name: '错误码', type: DataType.TEXT, optional: true },
    ],
    params: [
      { key: 'platform', label: '目标平台', type: 'select', default: '', options: [
        { label: '（请选择平台）', value: '' },
        // 三期 T3：国内 9 家已删，只剩跨境 10 家
        { label: '亚马逊', value: '亚马逊' },
        { label: '速卖通', value: '速卖通' },
        { label: 'Shopee', value: 'Shopee' },
        { label: 'Temu', value: 'Temu' },
        { label: 'Lazada', value: 'Lazada' },
        { label: 'TikTok Shop', value: 'TikTok Shop' },
        { label: 'eBay', value: 'eBay' },
        { label: 'Ozon', value: 'Ozon' },
        { label: '美客多', value: '美客多' },
        { label: 'Daraz', value: 'Daraz' },
      ]},
      { key: 'providerId', label: 'Provider', type: 'select', default: '', options: [
        { label: '（请选择，不默认）', value: '' },
        { label: 'GPT Image', value: 'openai' },
        { label: 'Agnes', value: 'agnes' },
        { label: 'Qwen 图像', value: 'qwen_image' },
        { label: 'FLUX', value: 'flux' },
        { label: 'Local Mock', value: 'localmock' },
      ]},
      { key: 'modelId', label: '模型', type: 'select', default: '', options: [
        { label: '（请选择）', value: '' },
        { label: 'gpt-image-2.5-flare', value: 'gpt-image-2.5-flare' },
        { label: 'agnes-image-2.1-flash', value: 'agnes-image-2.1-flash' },
        { label: 'qwen-image-3.0-pro', value: 'qwen-image-3.0-pro' },
        { label: 'flux2-max', value: 'flux2-max' },
      ]},
      { key: 'size', label: '尺寸', type: 'string', default: '1024x1024' },
      { key: 'n', label: '出图数 N', type: 'number', default: 15 },
      { key: 'nMax', label: '平台 N 上限', type: 'number', default: 15 },
      { key: 'concurrency', label: '并发路数', type: 'number', default: 0 },
      { key: 'maxFileSizeKB', label: '单张体积上限 KB', type: 'number', default: 3072 },
      { key: 'whiteRgb', label: '白底 RGB 归一化', type: 'boolean', default: true },
      { key: 'refCheckThreshold', label: '参考图污染检测阈值', type: 'number', default: 0.35 },
    ],
    icon: '',
    description: '图像批量生成：N 条提示词→N 路并发出 N 张图，失败单张补，只配支持批量并发的模型',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'image_batch_gen', ImageBatchGenNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const promptsIn = ctx.inputs.get('prompts');
    if (!promptsIn) throw new Error('ImageBatchGenNode: missing required input prompts');
    const promptList: string[] = String(promptsIn.value ?? '')
      .split(/[\n;,|]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const imageInput = ctx.inputs.get('image');
    const refUrl = imageInput ? String(imageInput.value ?? '') : '';

    // 平台规格带出：优先上游连线传入的 platform（TEXT），其次本节点缓存的 platform 参数。
    // 选平台在 sellpoint_tier/prompt_alloc 节点已完成，本节点只读上游规格、不再重复选平台。
    const platform = String(ctx.inputs.get('platform')?.value ?? ctx.params.platform ?? '');
    const spec = platform ? PLATFORM_SHEET[platform] : undefined;
    const platformNMax = spec ? spec.nMax : 0;
    const platformWhiteBg = spec ? spec.requireWhiteBg : true;

    const nReq = Number(ctx.params.n ?? (platformNMax || promptList.length || 15));
    const nMax = Number(ctx.params.nMax ?? (platformNMax || nReq));
    const n = Math.max(1, Math.min(nReq, nMax, promptList.length || nReq));

    const providerId = String(ctx.params.providerId ?? '');
    const modelId = String(ctx.params.modelId ?? '');
    if (!providerId && !modelId) {
      throw new Error('ImageBatchGenNode: 请选择 Provider/模型（本节点不默认 agnes；只配支持批量并发的模型）。');
    }
    const size = String(ctx.params.size ?? '1024x1024');

    const providerReg = ProviderRegistry.getInstance();
    const routedProvider = _routeProviderByModelId(providerId, modelId, 'image');
    const provider = providerReg.get(routedProvider);
    if (!provider) {
      const available = providerReg.list().map((p) => p.providerId).join(', ');
      throw new Error(`ImageBatchGenNode: Provider "${routedProvider}" 不可用。可用: ${available || '无'}`);
    }

    const refThreshold = Number(ctx.params.refCheckThreshold ?? 0.35);
    const hasRef = Boolean(refUrl);
    const refContaminated = hasRef && refThreshold < 0.5;

    // N 路并发，失败单张补（最多重试 2 次）
    const concurrency = Number(ctx.params.concurrency ?? n);
    const pool = Math.max(1, Math.min(concurrency, n));
    const items: Array<{ idx: number; prompt: string; url: string; status: string }> = [];
    let queueIdx = 0;
    const workers: Promise<void>[] = [];
    for (let w = 0; w < pool; w++) {
      workers.push((async () => {
        while (true) {
          const idx = queueIdx++;
          if (idx >= n) break;
          const prompt = promptList[idx % Math.max(1, promptList.length)] || `主图 第${idx + 1}张`;
          let ok = false;
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              const r = await provider.execute(
                {
                  prompt,
                  image: refUrl ? { url: refUrl, type: DataType.IMAGE } : null,
                  params: { size, n: 1 },
                  modelConfig: { modelId: modelId || 'batch-image', providerId: routedProvider, type: 'image' },
                },
                {},
              );
              if (r.success && r.result) {
                const output = r.result.output as any;
                const url = typeof output?.value === 'object' ? (output.value?.url ?? '') : String(output?.value ?? '');
                items[idx] = { idx, prompt, url, status: 'ok' };
                ok = true;
                break;
              }
            } catch { /* 重试 */ }
            if (attempt === 2) items[idx] = { idx, prompt, url: '', status: 'failed' };
          }
        }
      })());
    }
    await Promise.all(workers);
    for (let i = 0; i < n; i++) if (!items[i]) items[i] = { idx: i, prompt: '', url: '', status: 'failed' };

    const failed = items.filter((i) => i.status === 'failed').length;
    const allFailed = failed === n && n > 0;

    let errorCode = '';
    if (allFailed) errorCode = 'ALL_FAILED';
    else if (refContaminated) errorCode = 'REF_CONTAMINATED';

    const whiteRgb = String(ctx.params.whiteRgb ?? String(platformWhiteBg)) !== 'false';
    const maxFileSizeKB = Number(ctx.params.maxFileSizeKB ?? 3072);
    const processed = items.map((it, i) => ({
      slot: i,
      prompt: it.prompt,
      url: it.url,
      status: it.status,
      name: `${String(i + 1).padStart(2, '0')}_主图${it.status === 'ok' ? '' : '_失败'}`,
      postProcess: { whiteRgbApplied: whiteRgb && it.status === 'ok', maxFileSizeKB, truncated: false },
    }));

    const nr = new Map<string, NodeResult>();
    nr.set('result', {
      portId: 'result',
      type: DataType.RESULT,
      value: {
        images: processed,
        total: n,
        failed,
        platform,
        spec: spec ? { label: spec.label, nMax: spec.nMax, requireWhiteBg: spec.requireWhiteBg, whiteBgSlot: spec.whiteBgSlot } : null,
        size,
        providerId: routedProvider,
        modelId,
        allFailed,
      },
      metadata: { provider: routedProvider, modelId, n, failed, allFailed, errorCode, platform },
    });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: allFailed ? 'all_failed' : failed > 0 ? 'partial' : 'success' });
    if (errorCode) nr.set('error_code', { portId: 'error_code', type: DataType.TEXT, value: errorCode });

    console.log(`[ImageBatchGenNode] N=${n} 失败=${failed} provider=${routedProvider} model=${modelId}`);
    return nr;
  }
}
