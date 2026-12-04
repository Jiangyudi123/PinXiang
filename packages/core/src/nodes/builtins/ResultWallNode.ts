import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * ResultWallNode — 结果墙节点（方案 B）
 *
 * 定位：替代 15 个独立输出节点。收集上游"图像批量生成"（或任意图像产出）
 * 的结果集，按 3×5 格子排好，支持：
 *   - 点哪张放大看哪张（UI 侧弹窗预览）
 *   - 想保存哪张保存哪张（UI 侧单张下载）
 *   - 每张标注槽位号 / 对应提示词 / 平台
 *
 * 核心约束：
 *   - 纯收集 + 排格，不调模型、不出图
 *   - 输入 = 上游 result（图像批量生成的结果集）或多路 image
 *   - 输出 = 排好格子的结果集（透传，供下游/审计）
 */
export class ResultWallNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'result_wall',
    label: '结果墙',
    category: 'Output',
    inputs: [
      { id: 'result', name: '结果集', type: DataType.RESULT, description: '图像批量生成的 {images:[{slot,prompt,url,status}],total,failed,...}' },
      { id: 'image', name: '单图', type: DataType.IMAGE, optional: true, description: '单张图（兼容旧形态，1 节点 = 1 张）' },
    ],
    outputs: [
      { id: 'result', name: '结果集', type: DataType.RESULT, description: '排好格子的 {grid:[[..]],total,platform,...}（3×5）' },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'cols', label: '每行格子数', type: 'number', default: 5 },
      { key: 'maxSlots', label: '最大槽位数', type: 'number', default: 15 },
      { key: 'showPrompt', label: '显示提示词标签', type: 'boolean', default: true },
      { key: 'showSlotIndex', label: '显示槽位号', type: 'boolean', default: true },
    ],
    icon: '',
    description: '结果墙：把 15 张主图排成 3×5 格子，点哪张放大看哪张，想保存哪张保存哪张',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'result_wall', ResultWallNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    // 1. 收集上游结果（优先 result 结果集，其次单图 image）
    const resultIn = ctx.inputs.get('result');
    const imageIn = ctx.inputs.get('image');

    type SlotRec = { slot?: number; prompt?: string; url?: string; status?: string; name?: string; thumbUrl?: string; originalUrl?: string; drift?: boolean; consistency?: { confidence?: number; retried?: boolean; reason?: string }; language?: { target?: string; detected?: string; match?: boolean; checked?: boolean; reason?: string }; error?: string; skuName?: string };

    let rawImages: SlotRec[] = [];

    if (resultIn && resultIn.value) {
      const v: any = resultIn.value;
      // 图像批量生成节点的结果集：{ images: [{slot,prompt,url,status,...}] }
      if (Array.isArray(v.images)) {
        rawImages = v.images.map((im: any, i: number) => ({
          slot: typeof im.slot === 'number' ? im.slot : i,
          prompt: String(im.prompt ?? ''),
          url: String(im.url ?? ''),
          status: String(im.status ?? 'ok'),
          name: String(im.name ?? ''),
          // P5: 本地缓存缩略图 / 原图 URL 透传（结果墙秒开 + lightbox 用原图）
          thumbUrl: im.thumbUrl ? String(im.thumbUrl) : undefined,
          originalUrl: im.originalUrl ? String(im.originalUrl) : undefined,
          drift: im.drift,
          consistency: im.consistency,
          language: im.language,
          error: im.error ? String(im.error) : undefined,
          skuName: im.skuName ? String(im.skuName) : undefined,
        }));
      } else if (Array.isArray(v)) {
        // 兼容：直接是图片数组
        rawImages = v.map((u: any, i: number) => ({ slot: i, prompt: '', url: String(u ?? ''), status: 'ok', name: '' }));
      }
    }

    if (rawImages.length === 0 && imageIn) {
      const u = String(imageIn.value ?? '');
      if (u) rawImages = [{ slot: 0, prompt: '', url: u, status: 'ok', name: '单图' }];
    }

    // 2. 截断到 maxSlots（默认 15 = 3×5）
    const cols = Math.max(1, Number(ctx.params.cols ?? 5));
    const maxSlots = Math.max(1, Number(ctx.params.maxSlots ?? 15));
    const showPrompt = String(ctx.params.showPrompt ?? 'true') !== 'false';
    const showSlotIndex = String(ctx.params.showSlotIndex ?? 'true') !== 'false';

    // 归一化：字段全部落到必填（缺省兜底），保证格子数据一致
    const normalized: Array<Required<Pick<SlotRec, 'slot' | 'prompt' | 'url' | 'status' | 'name'>> & SlotRec> = rawImages.map((r, i) => ({
      slot: typeof r.slot === 'number' ? r.slot : i,
      prompt: String(r.prompt ?? ''),
      url: String(r.url ?? ''),
      status: String(r.status ?? 'ok'),
      name: String(r.name ?? ''),
      thumbUrl: r.thumbUrl,
      originalUrl: r.originalUrl,
      drift: r.drift,
      consistency: r.consistency,
      language: r.language,
      error: r.error,
      skuName: r.skuName,
    }));

    const clipped = normalized.slice(0, maxSlots);
    const total = clipped.length;
    const failed = clipped.filter((c) => c.status === 'failed').length;

    // 3. 排 3×5 格子（按 cols 切行）
    const grid: Array<Array<Required<Pick<SlotRec, 'slot' | 'prompt' | 'url' | 'status' | 'name'>> & SlotRec>> = [];
    for (let r = 0; r < Math.ceil(total / cols); r++) {
      grid.push(clipped.slice(r * cols, (r + 1) * cols));
    }

    const nr = new Map<string, NodeResult>();
    nr.set('result', {
      portId: 'result',
      type: DataType.RESULT,
      value: {
        grid,
        total,
        failed,
        cols,
        rows: grid.length,
        slots: clipped.map((c) => ({
          slot: c.slot,
          prompt: showPrompt ? c.prompt : '',
          url: c.url,
          status: c.status,
          name: showSlotIndex ? c.name : '',
          // P5: 本地缓存缩略图 / 原图 URL 透传
          thumbUrl: c.thumbUrl,
          originalUrl: c.originalUrl,
          // P1.2 漂移标记透传（结果墙黄标 + 单张重试消费）
          drift: c.drift,
          consistency: c.consistency,
          language: c.language,
          error: c.error,
          skuName: c.skuName,
        })),
      },
      metadata: { total, failed, cols, rows: grid.length },
    });
    nr.set('status', {
      portId: 'status',
      type: DataType.TEXT,
      value: failed === 0 ? 'success' : failed === total && total > 0 ? 'all_failed' : 'partial',
    });

    console.log(`[ResultWallNode] 格子=${grid.length}×${cols} 总=${total} 失败=${failed}`);
    return nr;
  }
}
