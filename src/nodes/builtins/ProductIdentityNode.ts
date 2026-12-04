import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { callLLM, LLM_PROVIDER_OPTIONS, VLM_MODELS, mockVlmIdentity } from './llmCommon.ts';

/**
 * ProductIdentityNode — 产品特征向量化（二期 P1 · 画得准）
 *
 * 定位：一期 prompt_expand 已有"身份锚点"（LLM 一次性自由写的 20-40 字自然语言），
 *       但那是自由文本、无结构化校验。本节点更进一步：
 *       VLM 一次性提取产品特征向量（5 类结构化字段），输出结构化 identity，
 *       供下游 prompt_expand / batch_image 强制拼接，锁死 N 张图外观不漂移。
 *
 * 5 类特征字段（VLM 提取，JSON 输出，可逐字段校验）：
 *   color     主色 + 渐变方向（如"蓝绿渐变，上浅下深"）
 *   shape     几何形态（如"圆柱金属罐，高径比 3:1"）
 *   material  表面材质（如"金属光泽，磨砂质感"）
 *   ratio     比例特征（如"细长罐身，顶部塑料瓶盖占 1/4"）
 *   logo      品牌标识位置（如"罐身中下雪花印花，右下角品牌字"）
 *
 * 解析兜底：VLM 提取失败 / 格式不对 → 降级用一期 prompt_expand 的
 *           product_identity 锚点（自然语言），不阻塞链路（status=fallback）。
 *
 * 入参：
 *   - image          产品图（IMAGE，必连）
 *   - fallback_anchor 一期 prompt_expand 的 product_identity（TEXT，可选，VLM 失败时兜底）
 * 参数：
 *   - providerId / modelId：13 家 LLM 下拉（不默认，未配 key 直接报错）
 *   - use_vlm          启用 VLM 提取（默认 true；false 时直接走 fallback）
 *   - manual_identity  手动身份锚点（可选，优先于 VLM/fallback，完全确定产品特征）
 * 输出：
 *   - identity      RESULT，5 类结构化 {color,shape,material,ratio,logo} + source
 *   - anchor_text   TEXT，自然语言锚点（供 N4/N5/N7 直接拼接）
 *   - status        TEXT，success(vlm) / success(fallback) / failed
 */
export class ProductIdentityNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'product_identity',
    label: '产品特征向量化',
    category: 'Processing',
    inputs: [
      { id: 'image', name: '产品图', type: DataType.IMAGE, description: '产品主体图（VLM 多模态识别）' },
      { id: 'title', name: '商品标题', type: DataType.TEXT, optional: true, description: '5A：商品 title（sku1/providerPayload 注入），非空时加入 VLM prompt 约束，确保按新商品识别不走旧 identity' },
      { id: 'fallback_anchor', name: '兜底锚点', type: DataType.TEXT, optional: true, description: '一期 prompt_expand 的 product_identity（VLM 失败时兜底）' },
    ],
    outputs: [
      { id: 'identity', name: '结构化特征', type: DataType.RESULT, description: '5 类特征向量 {color,shape,material,ratio,logo} + source' },
      { id: 'anchor_text', name: '自然语言锚点', type: DataType.TEXT, description: '拼接好的产品身份锚点（供 prompt_expand/batch_image 强制前置）' },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'providerId', label: 'VLM 识别 Provider', type: 'select', default: '', options: LLM_PROVIDER_OPTIONS },
      { key: 'modelId', label: 'VLM 识别模型', type: 'select', default: '', options: [
        { label: '（请选多模态模型）', value: '' },
        ...VLM_MODELS,
      ]},
      { key: 'use_vlm', label: '启用 VLM 提取', type: 'boolean', default: true },
      { key: 'manual_identity', label: '手动身份锚点', type: 'textarea', default: '', description: '完全确定产品特征时填写，绕过 VLM' },
    ],
    icon: '',
    description: 'VLM 提取产品 5 类特征向量（颜色/形状/材质/比例/Logo），输出结构化 identity 锁死 N 张图外观不漂移',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'product_identity', ProductIdentityNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const p = ctx.params as Record<string, unknown>;
    const providerId = String(p.providerId ?? '');
    const modelId = String(p.modelId ?? '');
    const useVlm = p.use_vlm !== false;
    const manualIdentity = String(p.manual_identity ?? '').trim();

    const nr = new Map<string, NodeResult>();

    // image 输入
    const imageIn = ctx.inputs.get('image');
    const imageSrc = (() => {
      const v = imageIn?.value;
      if (typeof v === 'string') return v || undefined;
      if (v && typeof v === 'object') return String((v as any).url ?? (v as any).image ?? '') || undefined;
      return undefined;
    })();

    // 手动锚点优先（完全确定，绕过 VLM/fallback）
    if (manualIdentity) {
      const fields = this.splitManualToFields(manualIdentity);
      nr.set('identity', {
        portId: 'identity',
        type: DataType.RESULT,
        value: { ...fields, source: 'manual' },
        metadata: { source: 'manual', fields: Object.keys(fields).filter(k => fields[k]) },
      });
      nr.set('anchor_text', { portId: 'anchor_text', type: DataType.TEXT, value: manualIdentity });
      nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'success (manual)' });
      console.log(`[ProductIdentityNode] 使用手动锚点（${manualIdentity.length} 字）`);
      return nr;
    }

    // VLM 提取
    let vlmFields: Record<string, string> | null = null;
    if (useVlm) {
      if (!providerId || !modelId) {
        // 未选 provider/model：不阻塞，直接走 fallback（一期锚点）
        console.warn('[ProductIdentityNode] 未选 VLM Provider/Model，走 fallback 兜底');
      } else {
        try {
          // 5A：title 非空时注入 VLM prompt，按新商品 title + 图重新识别，不走旧 identity
          const titleIn = ctx.inputs.get('title');
          const productTitle = String(titleIn?.value ?? '').trim();
          const vlmPrompt = [
            '你是产品视觉分析器。观察产品图片，提取 5 类特征，严格 JSON 输出（无其他文本、无代码块包裹）：',
            '{',
            '  "color": "主色 + 渐变方向（20 字内）",',
            '  "shape": "几何形态（20 字内）",',
            '  "material": "表面材质（15 字内）",',
            '  "ratio": "比例特征（15 字内）",',
            '  "logo": "品牌标识位置（20 字内，无则写"无"）"',
            '}',
            '要求：基于图中实际产品描述，不要臆测；看不清的字段写"未识别"。',
            productTitle ? `\n注意：该商品标题为「${productTitle}」，必须基于此商品识别特征，不要套用其他品类。` : '',
          ].filter(Boolean).join('\n');

          let llmText: string;
          if (providerId === 'localmock') {
            // localmock：用文件名推断模拟 5 类特征
            llmText = mockVlmIdentity(imageSrc ?? '', 6);
            console.log(`[ProductIdentityNode] localmock 模拟 VLM 返回：${llmText.slice(0, 120)}`);
          } else {
            llmText = await callLLM(providerId, modelId, vlmPrompt, imageSrc);
            console.log(`[ProductIdentityNode] VLM ${providerId}/${modelId} 原始返回：${llmText.slice(0, 300)}`);
          }

          vlmFields = this.parseVlm(llmText);
          if (vlmFields && vlmFields.color && vlmFields.shape) {
            console.log(`[ProductIdentityNode] VLM 提取成功：${Object.entries(vlmFields).map(([k, v]) => `${k}=${v}`).join(' | ')}`);
          } else {
            console.warn('[ProductIdentityNode] VLM 返回格式不完整，降级到 fallback 兜底');
            vlmFields = null;
          }
        } catch (e: unknown) {
          const errMsg = e instanceof Error ? e.message : String(e);
          console.warn(`[ProductIdentityNode] VLM 提取失败（${errMsg}），降级到 fallback 兜底`);
        }
      }
    }

    // fallback：用一期 prompt_expand 的 product_identity
    let anchorText = '';
    let source = 'none';
    let outFields: Record<string, string> = { color: '', shape: '', material: '', ratio: '', logo: '' };

    if (vlmFields) {
      outFields = vlmFields;
      anchorText = this.fieldsToAnchor(vlmFields);
      source = 'vlm';
    } else {
      const fbIn = ctx.inputs.get('fallback_anchor');
      anchorText = String(fbIn?.value ?? '').trim();
      if (anchorText) {
        // 从自然语言兜底锚点反推 5 类字段（无法精确拆分就整体放 color 字段作主锚）
        outFields = this.splitManualToFields(anchorText);
        source = 'fallback';
        console.log(`[ProductIdentityNode] 使用 fallback 锚点（${anchorText.length} 字）`);
      } else {
        console.warn('[ProductIdentityNode] 无 VLM 结果且无 fallback 锚点，identity 为空（下游按无锚点处理）');
      }
    }

    nr.set('identity', {
      portId: 'identity',
      type: DataType.RESULT,
      value: { ...outFields, source },
      metadata: { source, fields: Object.keys(outFields).filter(k => outFields[k] && outFields[k] !== '未识别') },
    });
    nr.set('anchor_text', { portId: 'anchor_text', type: DataType.TEXT, value: anchorText });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: `success (${source})` });
    console.log(`[ProductIdentityNode] 完成 source=${source} 锚点=${anchorText.slice(0, 60)}`);
    return nr;
  }

  /** 解析 VLM 返回的 JSON（容错：带代码块、带杂质都能解） */
  private parseVlm(text: string): Record<string, string> | null {
    try {
      let raw = String(text).trim();
      raw = raw.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
      const s = raw.indexOf('{');
      const e = raw.lastIndexOf('}');
      if (s < 0 || e < 0 || e <= s) return null;
      const j = JSON.parse(raw.slice(s, e + 1));
      const keys = ['color', 'shape', 'material', 'ratio', 'logo'];
      const out: Record<string, string> = {};
      for (const k of keys) out[k] = String(j[k] ?? '').trim();
      return out;
    } catch {
      return null;
    }
  }

  /** 5 类字段 → 自然语言锚点（过滤空/未识别） */
  private fieldsToAnchor(fields: Record<string, string>): string {
    const order = ['color', 'shape', 'material', 'ratio', 'logo'];
    return order
      .map(k => fields[k])
      .filter(v => v && v !== '未识别' && v !== '无')
      .join('，');
  }

  /** 手动/fallback 锚点 → 拆 5 类字段（按中文逗号切，最多 5 段填 5 槽，其余并入末槽） */
  private splitManualToFields(text: string): Record<string, string> {
    const order = ['color', 'shape', 'material', 'ratio', 'logo'];
    const out: Record<string, string> = { color: '', shape: '', material: '', ratio: '', logo: '' };
    const segs = text.split(/[,，、;；]\s*/).map(s => s.trim()).filter(Boolean);
    if (segs.length === 0) return out;
    // 简单策略：按出现顺序前 4 段填 color/shape/material/ratio，第 5+ 段并入 logo
    segs.forEach((seg, i) => {
      if (i < 4) out[order[i]] = seg;
      else out['logo'] = out['logo'] ? `${out['logo']}，${seg}` : seg;
    });
    return out;
  }
}
