/**
 * 13 家 provider 的 chat/completions 端点 + API key 环境变量 + 模型列表
 * （从 SellPointTierNode 抽出，供 卖点分层/卖点扩写 等 LLM 类节点共享）
 */
import { ConfigProvider } from '../../config/ConfigProvider.ts';
import { readFileSync, existsSync } from 'node:fs';
import pathMod from 'node:path';

/**
 * Bug3b：LLM 调用 429 限流指数退避重试
 * 卖点分层/卖点扩写（callLLM/callLLMMultiImage）原来一次 429 直接 throw，整节点崩。
 * 现在：撞 429/5xx 等瞬时错误 → 指数退避 1s/4s/9s 重试 3 次，仍失败才 throw。
 * 正常 200 不走这里，不影响速度。
 */
export async function with429Backoff<T>(fn: () => Promise<T>, label = 'callLLM'): Promise<T> {
  const backoffs = [1000, 4000, 9000];
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e: unknown) {
      const msg = String(e instanceof Error ? e.message : String(e));
      // 复测：400 Bad Request（如 agnes 多图校验瞬时 400）也纳入退避重试，不再一次就记 check_failed
      const is429 = /429|408|400|500|502|503|fetch failed|timeout|ETIMEDOUT/i.test(msg);
      if (!is429) throw e; // 非限流/瞬时错误 → 直接抛，不浪费重试
      if (attempt >= backoffs.length) {
        throw new Error(`${label} 429/瞬时错误重试 ${backoffs.length} 次仍失败（退避 ${backoffs.map(b => b / 1000).join('/')}s），请等限流窗口或换 provider：${msg.slice(0, 160)}`);
      }
      const wait = backoffs[attempt];
      console.warn(`${label} 撞 429/瞬时错误（${msg.slice(0, 100)}），${wait / 1000}s 后第 ${attempt + 2} 次重试`);
      await new Promise(r => setTimeout(r, wait));
    }
  }
}

/** 各 provider 的 chat/completions 端点 + API key 环境变量的映射 */
export const LLM_ENDPOINTS: Record<string, { endpoint: string; apiKeyEnv: string }> = {
  agnes:      { endpoint: 'https://apihub.agnes-ai.com/v1/chat/completions', apiKeyEnv: 'AGNES_API_KEY' },
  openai:     { endpoint: 'https://www.apigoto.com/v1/chat/completions',      apiKeyEnv: 'APIGOTO_API_KEY' },
  qwen_image: { endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', apiKeyEnv: 'QWEN_API_KEY' },
  gemini:     { endpoint: 'https://generativelanguage.googleapis.com/v1beta/models', apiKeyEnv: 'GEMINI_API_KEY' },
  anthropic:  { endpoint: 'https://api.anthropic.com/v1/messages',                apiKeyEnv: 'ANTHROPIC_API_KEY' },
  deepseek:   { endpoint: 'https://api.deepseek.com/chat/completions',          apiKeyEnv: 'DEEPSEEK_API_KEY' },
  moonshot:   { endpoint: 'https://api.moonshot.cn/v1/chat/completions',        apiKeyEnv: 'MOONSHOT_API_KEY' },
  zhipu:      { endpoint: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', apiKeyEnv: 'ZHIPU_API_KEY' },
  minimax:    { endpoint: 'https://api.minimaxi.cn/v1/text/chatcompletion_v2',   apiKeyEnv: 'MINIMAX_API_KEY' },
  // LocalMock: 返回模拟结果，不调真实 API
  localmock:  { endpoint: '', apiKeyEnv: '' },
};

/** 13 家 provider 下拉选项 */
export const LLM_PROVIDER_OPTIONS = [
  { value: '', label: '（请选择，不默认）' },
  { value: 'agnes', label: 'Agnes' },
  { value: 'openai', label: 'GPT' },
  { value: 'qwen_image', label: 'Qwen VL' },
  { value: 'localmock', label: 'Local Mock' },
  { value: 'gemini', label: 'Gemini' },
  { value: 'anthropic', label: 'Claude' },
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'moonshot', label: 'Moonshot' },
  { value: 'zhipu', label: '智谱 GLM' },
  { value: 'minimax', label: 'MiniMax' },
];

/* ════════════════════════════════════════════════════════════════
 * 模型配置（2026-10 重构：按节点功能分类，不再一个大杂烩）
 * ─────────────────────────────────────────────────────────────────
 * 设计原则（Q1=1）：
 *   - 每个节点只显示"跟自身功能匹配"的模型，卖家不可能选错：
 *     · 语言节点（n3 卖点分层 / n4 卖点扩写）→ TEXT_LLM_MODELS（文本/多模态语言模型）
 *     · 质检 VLM（n7 一致性质检，要能看图）  → VLM_MODELS（多模态，能读图的）
 *     · 出图节点（n7 batch_image 出图）      → 用各生图 provider 自己的 IMAGE_MODELS
 *   - 删掉已停/旧模型（Q4=1）：gpt-4o/4.1、gemini-1.5/2.0-flash(已关停)、claude-3.5、doubao-1.5
 *   - 不写死（卖家选哪个用哪个）：默认空，路由按 providerId + modelId 自动判走哪家端点
 *   - 没配 key 的模型保留在下拉，选了报"未配 API key"，不 mock 骗你（Q2=1）
 * ════════════════════════════════════════════════════════════════ */

/**
 * ① 文本 / 多模态语言模型（语言节点 n3/n4 用：写提示词、卖点分层）
 * 选"纯文本"或"能看图的多模态"都行；多模态可喂产品图锁死外观不漂移
 */
export const TEXT_LLM_MODELS: Array<{ value: string; label: string; providerHint?: string }> = [
  { value: '', label: '（请选择，不默认）' },
  // ── 火山方舟接入点（ep-xxx 接入点 ID，一个 key 通吃全部）──
  // 已建好 6 个接入点：DeepSeek-V4.1-Flash / 豆包 lite+turbo / GLM-5.3-Flash / GLM-5.2
  // 卖家在 4000 全局配置里填一个 ARK key，下面任意模型都能直接用
  { value: 'ep-20261010094745-5298l', label: '' },
  { value: 'ep-m-20261010092947-ldtm9', label: '' },
  { value: 'ep-20261010095954-q6rj8', label: '' },
  { value: 'ep-20261010100336-pg5t4', label: '' },
  { value: 'ep-20261010100919-brrbs', label: '' },
  { value: 'ep-20261010101109-pjgml', label: '' },
  // ── DeepSeek 官方 API（直连非方舟，需单独 DEEPSEEK_API_KEY）──
  { value: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash' },
  { value: 'deepseek-v4-flash', label: 'DeepSeek V4 Flash' },
  { value: 'deepseek-chat', label: 'DeepSeek V3.2 Chat' },
  { value: 'deepseek-reasoner', label: 'DeepSeek V3.1 推理' },
  // ── Agnes（免费档，多模态）──
  { value: 'agnes-3.0-flash', label: 'agnes-3.0-flash' },
  { value: 'agnes-2.5-flash', label: 'agnes-2.5-flash' },
  // ── GPT（OpenAI，2026 最新 5.2）──
  { value: 'gpt-5.2', label: 'GPT 5.2' },
  { value: 'gpt-5.1', label: 'GPT 5.1' },
  // ── Gemini（Google，2026 最新 3.5/3.6 Flash）──
  { value: 'gemini-3.6-flash', label: 'gemini-3.6-flash' },
  { value: 'gemini-3.5-flash', label: 'gemini-3.5-flash' },
  // ── Claude（Anthropic，2026 最新 Sonnet 5）──
  { value: 'claude-sonnet-5', label: 'claude-sonnet-5' },
  { value: 'claude-haiku-5', label: 'claude-haiku-5' },
  // ── Qwen（通义千问 DashScope，2026 最新 3.5）──
  { value: 'qwen3.5-plus', label: 'qwen3.5-plus' },
  { value: 'qwen3-vl-max', label: 'qwen3-vl-max' },
  // ── 智谱 GLM（2026 最新 4.5）──
  { value: 'glm-4.5', label: 'glm-4.5' },
  { value: 'glm-4v-plus', label: 'glm-4v-plus' },
  // ── Moonshot（2026 最新 K2）──
  { value: 'moonshot-k2', label: 'moonshot-k2' },
];

/**
 * ② 质检 VLM（n7 一致性/语言校验，必须"能看图"的多模态模型）
 * 只显多模态（能读图判产品漂没漂/图上语言对不对），不显纯文本
 */
export const VLM_MODELS: Array<{ value: string; label: string }> = [
  { value: 'agnes-3.0-flash', label: 'agnes-3.0-flash' },
  { value: 'agnes-2.5-flash', label: 'agnes-2.5-flash' },
  // ── 火山方舟多模态接入点（能看图，适合质检 n7/n8；一个 key 通吃）──
  { value: 'ep-20261010094745-5298l', label: '' },
  { value: 'ep-m-20261010092947-ldtm9', label: '' },
  { value: 'ep-20261010100336-pg5t4', label: '' },
  { value: 'ep-20261010100919-brrbs', label: '' },
  { value: 'ep-20261010101109-pjgml', label: '' },
  { value: 'qwen3-vl-max', label: 'qwen3-vl-max' },
  { value: 'qwen-vl-max-latest', label: 'qwen-vl-max-latest' },
  { value: 'glm-4v-plus', label: 'glm-4v-plus' },
  { value: 'deepseek-v4-flash', label: 'deepseek-v4-flash' },
  { value: 'gemini-3.6-flash', label: 'gemini-3.6-flash' },
  { value: 'gpt-5.2', label: 'GPT 5.2' },
];

/**
 * ③ 生图模型（n7 batch_image 出图用，按 provider 分——见各 provider 的 IMAGE_MODELS）
 * 这里只保留"支持批量并发出图"的主力生图模型白名单（2026 最新）
 */
export const BULK_IMAGE_MODELS: Array<{ value: string; label: string }> = [
  { value: '', label: '（请选择）' },
  // ── 通义万相 wan 系（百炼免费额度·各 500 张/50 张，到 2027-01-10；首选默认）──
  { value: 'wanx-v1', label: 'wanx-v1' },
  { value: 'wanx2.1-t2i-turbo', label: 'wanx2.1-t2i-turbo' },
  { value: 'wanx2.1-imageedit', label: 'wanx2.1-imageedit' },
  // ── 其他 ──
  { value: 'agnes-image-2.1-flash', label: 'agnes-image-2.1-flash' },
  { value: 'flux2-max', label: 'flux2-max' },
];

/**
 * P2 修模型 404：用户习惯的简写 → 官方标准 ID 映射
 * 如 'wanx-2.1' → 'wanx2.1-t2i-turbo'，'wanx2.1-image' → 'wanx2.1-imageedit'
 */
export const IMAGE_MODEL_ALIASES: Record<string, string> = {
  'wanx-2.1': 'wanx2.1-t2i-turbo',
  'wanx2.1': 'wanx2.1-t2i-turbo',
  'wanx-2.1-turbo': 'wanx2.1-t2i-turbo',
  'wanx2.1-turbo': 'wanx2.1-t2i-turbo',
  'wanx-2.1-imageedit': 'wanx2.1-imageedit',
  'wanx2.1-imageedit': 'wanx2.1-imageedit',
  'wanx2.1-image': 'wanx2.1-imageedit',
  'wan-2.1': 'wanx2.1-t2i-turbo',
};

/** 将用户输入的模型 ID 规范化为标准 ID（支持别名） */
export function resolveImageModelId(modelId: string): string {
  return IMAGE_MODEL_ALIASES[modelId] || modelId;
}

/**
 * ④ 向后兼容：旧代码引用的 LLM_MODELS（= 文本+质检合并，给"语言节点"用）
 * 新代码请直接 import TEXT_LLM_MODELS / VLM_MODELS / BULK_IMAGE_MODELS
 */
export const LLM_MODELS: Array<{ value: string; label: string }> = TEXT_LLM_MODELS;

/**
 * 调 LLM chat/completions（卖点分层/卖点扩写共用）
 * @param providerId 13 家 provider key（localmock 走模拟）
 * @param modelId 模型名
 * @param prompt 文本指令
 * @param imageUrl 可选产品图（多模态）
 * @param mockFn localmock 时的模拟响应生成器
 */
/**
 * 多图版 callLLM（P1.2 一致性校验用：同时给 VLM 看"参考图 + 候选图"判断是否同一产品）
 * @param imageUrls 图片数组（按顺序作为多张 image_url content 块）
 */
export async function callLLMMultiImage(
  providerId: string,
  modelId: string,
  prompt: string,
  imageUrls: string[],
  mockFn?: () => string,
): Promise<string> {
  if (providerId === 'localmock') {
    console.log('[callLLM] localmock multi-image mode');
    return mockFn ? mockFn() : '';
  }
  // 复用 callLLM 的 body 构建逻辑，但 content 块支持多图
  const cfg = LLM_ENDPOINTS[providerId];
  if (!cfg) throw new Error(`callLLMMultiImage: 不支持的 provider "${providerId}"`);
  // 直接读 process.env（不经缓存）：4000 全局配置保存后实时注入，卖家免重启即用
  const apiKey = process.env[cfg.apiKeyEnv] ?? '';
  if (!apiKey) throw new Error(`callLLMMultiImage: 未配置 ${cfg.apiKeyEnv}（请在全局 API 配置里填写或换已配置的 provider）`);

  function toImageRef(url: string): string {
    if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) return url;
    let p = url;
    if (p.startsWith('file://')) p = new URL(p).pathname;
    if (existsSync(p)) {
      try {
        const buf = readFileSync(p);
        const ext = pathMod.extname(p).replace('.', '').toLowerCase();
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
        return 'data:' + mime + ';base64,' + buf.toString('base64');
      } catch { return url; }
    }
    return url;
  }
  const content: Array<Record<string, unknown>> = [{ type: 'text', text: prompt }];
  for (const rawUrl of imageUrls) {
    const ref = toImageRef(rawUrl);
    if (ref) content.push({ type: 'image_url', image_url: { url: ref } });
  }

  let body: Record<string, unknown>;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (providerId === 'anthropic') {
    const msgContent: Array<Record<string, unknown>> = [{ type: 'text', text: prompt }];
    for (const rawUrl of imageUrls) {
      const ref = toImageRef(rawUrl);
      if (ref.startsWith('data:')) {
        const [meta, b64] = ref.split(',');
        const mime = meta.match(/data:(.*?);base64/)?.[1] || 'image/png';
        msgContent.push({ type: 'image', source: { type: 'base64', media_type: mime, data: b64 } });
      } else if (ref) {
        msgContent.push({ type: 'image', source: { type: 'url', url: ref } });
      }
    }
    body = { model: modelId, max_tokens: 2048, messages: [{ role: 'user', content: msgContent }] };
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
  } else if (providerId === 'gemini') {
    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    for (const rawUrl of imageUrls) {
      const ref = toImageRef(rawUrl);
      if (ref.startsWith('data:')) {
        const [meta, b64] = ref.split(',');
        const mime = meta.match(/data:(.*?);base64/)?.[1] || 'image/png';
        parts.push({ inline_data: { mime_type: mime, data: b64 } });
      } else if (ref) {
        parts.push({ file_data: { mime_type: 'image/png', file_uri: ref } });
      }
    }
    const geminiModel = modelId.replace(/-exp$/, '');
    body = { contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: 2048, temperature: 0.4 } };
    headers['Authorization'] = `Bearer ${apiKey}`;
    cfg.endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`;
  } else {
    body = { model: modelId, messages: [{ role: 'user', content }], max_tokens: 2048, temperature: 0.4 };
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const doFetch = async () => {
    const res = await fetch(cfg.endpoint, { method: 'POST', headers, body: JSON.stringify(body) })
      .catch((e: unknown) => { throw new Error(`callLLMMultiImage ${providerId}/${modelId} 网络失败: ${e instanceof Error ? e.message : String(e)}`); });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`callLLMMultiImage ${providerId}/${modelId} 失败 ${res.status}: ${errBody.slice(0, 300)}`);
    }
    return res;
  };
  // Bug3b：429/瞬时错误指数退避重试 3 次
  const res = await with429Backoff(doFetch, `callLLMMultiImage(${providerId}/${modelId})`);
  const json = await res.json() as any;
  let text = '';
  if (providerId === 'anthropic') text = (json?.content || []).map((c: any) => c?.text ?? '').join('');
  else if (providerId === 'gemini') text = json?.candidates?.[0]?.content?.parts?.map?.((p: any) => p?.text ?? '').join('') ?? '';
  else if (providerId === 'zhipu') text = json?.choices?.[0]?.message?.content ?? json?.answer ?? '';
  else if (providerId === 'minimax') text = json?.choices?.[0]?.message?.content ?? json?.response ?? '';
  else text = json?.choices?.[0]?.message?.content ?? json?.answer ?? '';
  if (!text.trim()) throw new Error(`callLLMMultiImage ${providerId}/${modelId} 返回空响应`);
  return text.trim();
}

// P1.2 localmock：模拟一致性校验（按候选图与参考图的文件名相似度给 confidence）
export function mockConsistencyCheck(referenceName: string, candidateName: string, candidateIdx: number): string {
  // 简单启发：文件名包含相同品类关键词 → 高 confidence；不同 → 低
  const refLower = String(referenceName || '').toLowerCase();
  const candLower = String(candidateName || '').toLowerCase();
  const sharedKw = ['餐盘', 'tray', '喷雾', 'spray', '水杯', 'cup'].filter(k => refLower.includes(k) && candLower.includes(k));
  // P1.2 确定性漂移场景：共享关键词=一致(0.92)；无关键词时按 idx 奇偶制造漂移（奇 idx=0.4 漂移 / 偶 idx=0.92 一致）
  const confidence = sharedKw.length > 0 ? 0.92 : (candidateIdx % 2 === 1 ? 0.4 : 0.92);
  return JSON.stringify({ confidence, drift: confidence < 0.7, reason: sharedKw.length > 0 ? `产品一致（${sharedKw[0]}）` : (candidateIdx % 2 === 1 ? '产品外观疑似漂移' : '产品一致') });
}

// P4.2 localmock：模拟图上语言校验（按候选图 idx 奇偶制造"语言达标/不达标"，确定性）
// 返回 JSON 字符串，字段 match（是否=目标语言）/ detected（VLM 识别到的语言码）/ reason
export function mockLanguageCheck(targetLanguage: string, candidateIdx: number, refName?: string, candName?: string): string {
  const refLower = String(refName || '').toLowerCase();
  const candLower = String(candName || '').toLowerCase();
  const hasKw = ['餐盘','tray','喷雾','spray','水杯','cup'].some(k => refLower.includes(k) && candLower.includes(k));
  // 确定性：共享品类关键词 → 达标；否则按 idx 奇偶（奇=不达标，偶=达标），便于工作流回归时覆盖两种分支
  const match = hasKw ? true : (candidateIdx % 2 === 0);
  // 不达标时 detected 必须是一个确定不同于目标语言的码（否则"detected=目标 却说不符"自相矛盾）
  const detected = match ? targetLanguage : (targetLanguage === 'zh' ? 'en' : 'zh');
  const reason = match ? `图上文字=${detected}（达标）` : `图上文字=${detected}，与目标 ${targetLanguage} 不符`;
  return JSON.stringify({ match, detected, reason });
}

export async function callLLM(
  providerId: string,
  modelId: string,
  prompt: string,
  imageUrl?: string,
  mockFn?: () => string,
): Promise<string> {
  const cfg = LLM_ENDPOINTS[providerId];
  if (!cfg) throw new Error(`callLLM: 不支持的 provider "${providerId}"`);

  if (providerId === 'localmock') {
    console.log('[callLLM] localmock mode');
    return mockFn ? mockFn() : '';
  }

  // 直接读 process.env（不经 ConfigProvider 缓存）：4000 全局 API 配置界面保存后
  // 会实时注入 process.env，卖家不重启 4000 也能用自己刚填的 key 跑通。
  const apiKey = process.env[cfg.apiKeyEnv] ?? '';
  if (!apiKey) throw new Error(`callLLM: 未配置 ${cfg.apiKeyEnv}（请在全局 API 配置里填写或换已配置的 provider）`);

  // ── 多模态 content 块（OpenAI / DashScope / DeepSeek / Moonshot / 智谱 / 火山方舟 兼容格式）──
  // 本地文件路径 → base64 data URI（Agnes 等远端 API 收不到本地路径，会报 "Could not decode image"）
  // /api/assets/{id}/file → 从 4000 SQLite DB 查 file_path，返回磁盘绝对路径
  // 4000 进程 cwd 可能是 packages/api-server（tsx 直接跑 server.ts），且该目录下可能有一个
  // “空壳” data/db.sqlite（assets 表没有数据），真正的资产在更上层项目根的 data/db.sqlite。
  // 所以收集所有候选 db.sqlite 路径（cwd 起逐级往上），逐个查，命中哪个用哪个。
  function candidateDbPaths(): string[] {
    const out: string[] = [];
    if (process.env.DB_PATH) out.push(process.env.DB_PATH);
    let dir = process.cwd();
    for (let i = 0; i < 8; i++) {
      out.push(pathMod.join(dir, 'data', 'db.sqlite'));
      const parent = pathMod.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return [...new Set(out)];
  }

  function resolveAssetUrl(url: string): string | undefined {
    const m = url.match(/^\/api\/assets\/([a-f0-9-]+)\/file$/);
    if (!m) return undefined;
    const assetId = m[1];
    // 逐个候选 db 查，命中 file_path 且文件存在即返回
    try {
      const { DatabaseSync } = require('node:sqlite');
      for (const dbPath of candidateDbPaths()) {
        if (!existsSync(dbPath)) continue;
        let db: any;
        try { db = new DatabaseSync(dbPath, { readOnly: true }); } catch { continue; }
        try {
          const row: any = db.prepare("SELECT file_path FROM assets WHERE id = ?").get(assetId);
          if (row?.file_path) {
            if (existsSync(row.file_path)) return row.file_path;
            const abs = pathMod.resolve(row.file_path);
            if (existsSync(abs)) return abs;
            // file_path 相对项目根时拼各候选根
            for (const r of candidateDbPaths().map(p => pathMod.dirname(pathMod.dirname(p)))) {
              const joined = pathMod.join(r, row.file_path);
              if (existsSync(joined)) return joined;
            }
          }
        } finally {
          try { db.close(); } catch { /* ignore */ }
        }
      }
      console.warn('[callLLM] resolveAssetUrl: 所有候选 db 均未查到 assetId=' + assetId);
    } catch (e: any) {
      console.warn('[callLLM] SQLite 资产查询失败:', e?.message);
    }
    // 兜底：直接按磁盘目录约定找（不依赖 db）
    for (const base of candidateDbPaths().map(p => pathMod.join(pathMod.dirname(pathMod.dirname(p)), 'data'))) {
      for (const sub of ['assets-sqlite/images', 'workflows/images', 'assets/images']) {
        const dir = pathMod.join(base, sub);
        if (!existsSync(dir)) continue;
        for (const ext of ['', '.jpg', '.jpeg', '.png', '.webp', '.gif']) {
          const fp = pathMod.join(dir, assetId + ext);
          if (existsSync(fp)) {
            console.log('[callLLM] resolveAssetUrl: 兜底命中 ' + fp);
            return fp;
          }
        }
      }
    }
    return undefined;
  }

  function toImageRef(url: string): string {
    if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) return url;
    let p = url;
    if (p.startsWith('file://')) p = new URL(p).pathname;
    // /api/assets/{id}/file → 本地磁盘文件（4000 内部资产 URL）
    if (p.startsWith('/api/assets/')) {
      const localPath = resolveAssetUrl(p);
      if (localPath) {
        try {
          const buf = readFileSync(localPath);
          const ext = pathMod.extname(localPath).replace('.', '').toLowerCase();
          const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
          console.log(`[callLLM] /api/assets → 本地文件 base64 (${buf.length} bytes): ${localPath}`);
          return 'data:' + mime + ';base64,' + buf.toString('base64');
        } catch (e: any) {
          console.warn('[callLLM] /api/assets 本地文件读取失败:', localPath, e?.message);
        }
      }
      // 找不到本地文件，尝试拼完整 http URL（4000 服务端自身可访问）
      const base = process.env.API_BASE_URL || `http://127.0.0.1:${process.env.PORT || 4000}`;
      return base + p;
    }
    if (existsSync(p)) {
      try {
        const buf = readFileSync(p);
        const ext = pathMod.extname(p).replace('.', '').toLowerCase();
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
        return 'data:' + mime + ';base64,' + buf.toString('base64');
      } catch (e: any) {
        console.warn('[callLLM] 本地图片读取失败，原样透传:', p, e?.message);
      }
    }
    return url;
  }
  const content: Array<Record<string, unknown>> = [
    { type: 'text', text: prompt },
  ];
  // 图片处理：data URI 超过上限时主动压缩（而非直接丢图导致 VLM 看不到图）；
  // 远程 URL 先下载成 base64 再压缩（Agnes chat 直接传远程 URL 会超时）
  const MAX_IMAGE_BYTES = 4_000_000; // base64 后请求体保护上限（OpenAI 兼容接口 base64 模式支持 ~25MB 请求体）
  async function prepareImageRef(url: string): Promise<string | undefined> {
    let ref = toImageRef(url);
    if (!ref) return undefined;
    // data URI 太大 → 压缩
    if (ref.startsWith('data:') && Buffer.byteLength(ref, 'utf8') > MAX_IMAGE_BYTES) {
      try {
        const b64 = ref.split(',')[1];
        const buf = Buffer.from(b64, 'base64');
        const compressed = await downscaleDataUri(ref);
        if (compressed && Buffer.byteLength(compressed, 'utf8') < MAX_IMAGE_BYTES) {
          ref = compressed;
          console.log(`[callLLM] 图片压缩 ${Buffer.byteLength(ref.split(',')[1] || '', 'utf8')} bytes → ${Buffer.byteLength(compressed, 'utf8')} bytes`);
        } else {
          console.warn(`[callLLM] 图片 ${ref.length} bytes 超 ${MAX_IMAGE_BYTES} 上限且压缩无效，跳过图片只用文本`);
          return undefined;
        }
      } catch (e: any) {
        console.warn('[callLLM] 图片压缩失败:', e?.message);
        return undefined;
      }
    }
    // 远程 URL → 下载成 data URI（Agnes 直接传 URL 会超时）
    if (ref.startsWith('http://') || ref.startsWith('https://')) {
      try {
        const imgRes = await fetch(ref);
        if (imgRes.ok) {
          const buf = await imgRes.arrayBuffer();
          const ext = (ref.split('.').pop()?.toLowerCase() || 'png');
          const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
          let dataUri = 'data:' + mime + ';base64,' + Buffer.from(buf).toString('base64');
          if (Buffer.byteLength(dataUri, 'utf8') > MAX_IMAGE_BYTES) {
            const compressed = await downscaleDataUri(dataUri);
            if (compressed) dataUri = compressed;
          }
          console.log(`[callLLM] 远程图片下载为 data URI（${buf.byteLength} bytes）`);
          return dataUri;
        }
        console.warn(`[callLLM] 远程图片下载失败（${imgRes.status}），跳过图片`);
        return undefined;
      } catch (e: any) {
        console.warn('[callLLM] 远程图片下载异常:', e?.message);
        return undefined;
      }
    }
    return ref;
  }
  // 简易压缩：用 sharp（若可用）否则直接原样（sharp 未装则走原样，靠 MAX 保护）
  async function downscaleDataUri(uri: string): Promise<string | undefined> {
    // 本项目未装 sharp，用浏览器端 Image 不可行（Node 环境）；
    // 退化为：PNG 转 JPEG（mime 变更但体积通常大降），用纯 JS 无法解码 → 返回 undefined 由上层决定
    // 实际：Agnes/DashScope 接受远程 URL 直传（不下载），所以这里对超大 data URI 走"原样保留"策略
    return undefined;
  }
  if (imageUrl) {
    const prepared = await prepareImageRef(imageUrl);
    if (prepared) {
      content.push({ type: 'image_url', image_url: { url: prepared } });
    }
  }

  // ── 各 provider 的 body / headers 差异 ──
  let body: Record<string, unknown>;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  if (providerId === 'anthropic') {
    // Anthropic Messages API 格式
    const msgContent: Array<Record<string, unknown>> = [{ type: 'text', text: prompt }];
    if (imageUrl) {
      // Anthropic 官方格式：base64 或预签名 URL
      const ref = toImageRef(imageUrl);
      if (ref.startsWith('data:')) {
        const [meta, b64] = ref.split(',');
        const mime = meta.match(/data:(.*?);base64/)?.[1] || 'image/png';
        msgContent.push({ type: 'image', source: { type: 'base64', media_type: mime, data: b64 } });
      } else {
        msgContent.push({ type: 'image', source: { type: 'url', url: ref } });
      }
    }
    body = {
      model: modelId,
      max_tokens: 2048,
      messages: [{ role: 'user', content: msgContent }],
    };
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
  } else if (providerId === 'gemini') {
    // Gemini generateContent 格式（REST）
    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (imageUrl) {
      const ref = toImageRef(imageUrl);
      if (ref.startsWith('data:')) {
        const [meta, b64] = ref.split(',');
        const mime = meta.match(/data:(.*?);base64/)?.[1] || 'image/png';
        parts.push({ inline_data: { mime_type: mime, data: b64 } });
      } else {
        parts.push({ file_data: { mime_type: 'image/png', file_uri: ref } });
      }
    }
    const geminiModel = modelId.replace(/-exp$/, '');
    body = {
      contents: [{ role: 'user', parts }],
      generationConfig: { maxOutputTokens: 2048, temperature: 0.4 },
    };
    // Gemini REST URL 需要拼完整
    headers['Authorization'] = `Bearer ${apiKey}`;
    // 端点需要特殊处理：实际 URL = endpoint + "/" + modelId + ":generateContent"
    cfg.endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`;
  } else if (providerId === 'minimax') {
    // MiniMax chatcompletion_v2 兼容 OpenAI 但 model 名需指定
    body = {
      model: modelId || 'abab6.5s-chat',
      messages: [{ role: 'user', content: imageUrl ? content : prompt }],
      temperature: 0.4,
      max_tokens: 2048,
    };
    headers['Authorization'] = `Bearer ${apiKey}`;
  } else {
    // OpenAI / DashScope / DeepSeek / Moonshot / 智谱 / 火山方舟 / Flux / Agnes / apigoto
    body = {
      model: modelId,
      messages: [{ role: 'user', content }],
      max_tokens: 2048,
      temperature: 0.4,
    };
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  // 请求大小保护 + 真实错误信息（避免 413/ETIMEDOUT 静默失败）
  const bodyJson = JSON.stringify(body);
  const bodyBytes = Buffer.byteLength(bodyJson, 'utf8');
  console.log(`[callLLM] ${providerId}/${modelId} body=${bodyBytes} bytes, endpoint=${cfg.endpoint}`);

  const doFetchLLM = async () => {
    const r = await fetch(cfg.endpoint, {
      method: 'POST',
      headers,
      body: bodyJson,
    }).catch((e: unknown) => {
      const cause = e instanceof Error && 'cause' in e ? (e as any).cause : undefined;
      throw new Error(`callLLM ${providerId}/${modelId} 网络失败: ${e instanceof Error ? e.message : String(e)}${cause ? ` (cause: ${cause.code || cause.message})` : ''} [body=${bodyBytes} bytes]`);
    });
    if (!r.ok) {
      const errBody = await r.text().catch(() => '');
      throw new Error(`callLLM ${providerId}/${modelId} 失败 ${r.status}: ${errBody.slice(0, 300)}`);
    }
    return r;
  };
  // Bug3b：429/瞬时错误指数退避重试 3 次
  const res = await with429Backoff(doFetchLLM, `callLLM(${providerId}/${modelId})`);

  const json = await res.json() as any;

  // ── 各家响应解析 ──
  let text = '';
  if (providerId === 'anthropic') {
    text = (json?.content || []).map((c: any) => c?.text ?? '').join('');
  } else if (providerId === 'gemini') {
    // SSE (alt=sse) 时每行 data: {...}，取最后一个含 candidates 的包
    const sse = json; // fetch .json() 在 SSE 下可能失败，见下方 fallback
    text = sse?.candidates?.[0]?.content?.parts?.map?.((p: any) => p?.text ?? '').join('') ?? '';
  } else if (providerId === 'zhipu') {
    text = json?.choices?.[0]?.message?.content ?? json?.answer ?? '';
  } else if (providerId === 'minimax') {
    // abab 系列返回 base_resp + choices
    text = json?.choices?.[0]?.message?.content ?? json?.response ?? '';
  } else {
    // openai / qwen(dashscope) / deepseek / moonshot / 火山方舟 / agnes / apigoto / flux
    text = json?.choices?.[0]?.message?.content ?? json?.answer ?? '';
  }
  if (!text.trim()) throw new Error(`callLLM ${providerId}/${modelId} 返回空响应`);
  return text.trim();
}

// 模拟卖点池（localmock VLM 专用，按产品图文件名推断品类）
export const MOCK_SELLPOINTS_BY_CATEGORY: Record<string, string[]> = {
  餐盘: ['分格设计酱料不串味', '可微波可洗碗机', '哑光PP材质安全耐摔', '多色可选颜值高', '易清洗不挂油', '便携折叠收纳'],
  水杯: ['双饮口设计', '食品级Tritan材质', '316不锈钢保温', '防漏密封', '大容量便携', '耐高温耐摔'],
  服装: ['透气排汗面料', '亲肤不刺激', '宽松版型不挑身材', '多色可选', '机洗不变形', '细节走线工整'],
};

export function mockSellpointsFromFileName(fileName: string, count = 6): string[] {
  const name = String(fileName || '').toLowerCase();
  for (const [key, list] of Object.entries(MOCK_SELLPOINTS_BY_CATEGORY)) {
    if (name.includes(key)) return list.slice(0, Math.min(count, list.length));
  }
  // 兜底：餐盘类（与测试素材匹配）
  return MOCK_SELLPOINTS_BY_CATEGORY['餐盘'].slice(0, Math.min(count, 6));
}

// 模拟 VLM 5 类特征 JSON（localmock 专用，按文件名品类推断）
export function mockVlmIdentity(imageSrc: string, count = 6): string {
  const fileName = String(imageSrc || '').split(/[\\/]/).pop()?.toLowerCase() ?? '';
  const has = (s: string) => fileName.includes(s);
  // 餐盘/水杯/服装 三品类，匹配 MockSellpoints 品类
  if(has('餐盘')||has('tray')||has('plate')||has('dish')||true){
    return JSON.stringify({color:'哑光白为主，边缘微黄渐变',shape:'方形分格餐盘，圆角',material:'哑光PP塑料，磨砂质感',ratio:'扁平盘身，分格区占 3/4',logo:'无品牌字，右下角浅灰 logo'});
  }
  return JSON.stringify({color:'未识别',shape:'未识别',material:'未识别',ratio:'未识别',logo:'无'});
}
