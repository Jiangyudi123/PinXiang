/**
 * 供应商目录 —— 唯一的一份清单
 * ------------------------------------------------------------------
 * 之前这套信息散在 4 个地方（服务端映射、设置面板列表、两个节点下拉列表），
 * 结果就是"加了一家供应商，某个界面没跟上"，或者名字/地址各处不一样。
 * 以后要加/改供应商，只改这个文件。
 *
 * 字段说明：
 *   id         供应商标识（界面、数据库、接口里统一用它）
 *   name       显示名（给客户看的短名字）
 *   keyEnv     存 API Key 用哪个环境变量
 *   urlEnv     存接口地址用哪个环境变量（没有就是空）
 *   probeBase  能用「列模型」接口验 key 的，填基础地址；测不了就留空
 * ------------------------------------------------------------------
 */
export type ProviderGroup = "text" | "image" | "video";

export interface ProviderCatalogEntry {
  id: string;
  name: string;
  /** 这家主要拿来干什么（界面按这个分组，客户才知道该填哪家） */
  group: ProviderGroup;
  keyEnv?: string;
  urlEnv?: string;
  probeBase?: string;
}

export const PROVIDER_CATALOG: ProviderCatalogEntry[] = [
  { id: "agnes", group: "text", name: "Agnes AI (通义)", keyEnv: "AGNES_API_KEY", urlEnv: "AGNES_ENDPOINT", probeBase: "https://apihub.agnes-ai.com/v1" },
  { id: "qwen", group: "text", name: "Qwen (通义千问)", keyEnv: "QWEN_API_KEY", urlEnv: "QWEN_ENDPOINT", probeBase: "https://dashscope.aliyuncs.com/compatible-mode/v1" },
  { id: "qwen_image", group: "image", name: "Qwen Image (通义万相)", keyEnv: "QWEN_API_KEY", urlEnv: "QWEN_ENDPOINT", probeBase: "https://dashscope.aliyuncs.com/compatible-mode/v1" },
  { id: "deepseek", group: "text", name: "DeepSeek (深度求索)", keyEnv: "DEEPSEEK_API_KEY", urlEnv: "DEEPSEEK_ENDPOINT", probeBase: "https://api.deepseek.com/v1" },
  { id: "openai", group: "image", name: "GPT (OpenAI)", keyEnv: "OPENAI_API_KEY", urlEnv: "OPENAI_ENDPOINT", probeBase: "https://api.openai.com/v1" },
  { id: "seedream", group: "image", name: "Seedream (火山方舟)", keyEnv: "SEEDREAM_API_KEY", probeBase: "https://ark.cn-beijing.volces.com/api/v3" },
  { id: "seedance", group: "video", name: "Seedance (火山方舟)", keyEnv: "SEEDANCE_API_KEY", probeBase: "https://ark.cn-beijing.volces.com/api/v3" },
  { id: "wan", group: "video", name: "Wan (阿里通义万相)", keyEnv: "WAN_API_KEY", probeBase: "https://dashscope.aliyuncs.com/compatible-mode/v1" },
  { id: "glm", group: "text", name: "GLM (智谱AI)", keyEnv: "ZHIPU_API_KEY", probeBase: "https://open.bigmodel.cn/api/paas/v4" },
  { id: "siliconflow", group: "text", name: "SiliconFlow (硅基流动)", keyEnv: "SILICONFLOW_API_KEY", probeBase: "https://api.siliconflow.cn/v1" },
  // 下面这几家没有通用的「列模型」接口，probeBase 留空表示"测不出来，直接跑任务更准"
  { id: "flux", group: "image", name: "FLUX / Stability AI", keyEnv: "FLUX_API_KEY" },
  { id: "hailuo", group: "video", name: "Hailuo (MiniMax)", keyEnv: "HAILUO_API_KEY" },
  { id: "luma", group: "video", name: "Luma AI", keyEnv: "LUMA_API_KEY" },
  { id: "runway", group: "video", name: "Runway", keyEnv: "RUNWAY_API_KEY" },
  { id: "vidu", group: "video", name: "Vidu (月之暗面)", keyEnv: "VIDU_API_KEY" },
];

/** 按 id 取一条；取不到返回 undefined */
export function getProviderEntry(id: string): ProviderCatalogEntry | undefined {
  return PROVIDER_CATALOG.find((p) => p.id === id);
}

/** 只取 id 和显示名，给下拉列表用 */
export function providerOptions(): Array<{ id: string; label: string; group: ProviderGroup }> {
  return PROVIDER_CATALOG.map((p) => ({ id: p.id, label: p.name, group: p.group }));
}
