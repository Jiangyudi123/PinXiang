// 报错参考数据源
// 按"实际场景含义"编写（非 HTTP 教科书定义），覆盖三层：
//   HTTP = 通用 HTTP 状态码（本系统 + 上游中转站返回）
//   厂商 = 特定服务商的业务错误码
//   本地 = 本地引擎/前端自身抛出的错误

export interface ErrorReferenceItem {
  code: string;        // 错误码或错误文本关键字
  layer: "HTTP" | "厂商" | "本地";
  source?: string;     // 来源标注（如 agnes / apigoto / Atlas / 路由层 / 浏览器）
  meaning: string;     // 实际含义（大白话）
  advice: string;      // 建议操作
}

export const ERROR_REFERENCE: ErrorReferenceItem[] = [
  // ============ 组 1：通用 HTTP 状态码 ============
  { code: "400", layer: "HTTP", meaning: "请求参数不对", advice: "检查节点参数：prompt 是否为空、尺寸格式（如 1024x1024）、参数拼写" },
  { code: "401", layer: "HTTP", meaning: "身份验证失败", advice: "API Key 没填 / 填错 / 已过期——到「设置 → 通用」核对 Key" },
  { code: "402", layer: "HTTP", meaning: "余额不足", advice: "账户没钱或中转站额度用光——充值或换免费 key" },
  { code: "403", layer: "HTTP", meaning: "没有权限", advice: "key 未开通图像/视频权限，或 IP 被禁止——开通对应权限或更换出口" },
  { code: "404", layer: "HTTP", meaning: "找不到目标", advice: "模型名拼错或端点 URL 写错——对照「设置」里的模型列表核对" },
  { code: "408", layer: "HTTP", meaning: "请求超时", advice: "上游处理太慢，未在时限内返回——直接重试，或换更轻量的模型" },
  { code: "413", layer: "HTTP", meaning: "请求体过大", advice: "上传的图片/视频超过大小限制——压缩素材后再传" },
  { code: "418", layer: "HTTP", meaning: "不支持此操作（梗码）", advice: "极少数服务商用它表示不支持——换模型或换端点" },
  { code: "422", layer: "HTTP", meaning: "参数格式不对", advice: "参数类型传错（该给数字给了字符串）——检查参数类型" },
  { code: "429", layer: "HTTP", meaning: "被限流", advice: "免费额度用光或请求太频繁——等待（通常 1 小时窗口）后重试" },
  { code: "451", layer: "HTTP", meaning: "内容被审查拦截", advice: "prompt 触发了服务商安全策略——换措辞避开敏感词" },
  { code: "500", layer: "HTTP", meaning: "上游内部错误", advice: "服务商那边出了问题——等几分钟重试，持续报错则联系服务商" },
  { code: "501", layer: "HTTP", meaning: "功能不支持", advice: "该端点不具备此能力——换端点或换模型" },
  { code: "502", layer: "HTTP", meaning: "网关挂了", advice: "中转站/代理没把请求转发成功，上游没响应——检查中转站是否在线" },
  { code: "503", layer: "HTTP", meaning: "服务暂时不可用", advice: "上游正在维护——稍后再试" },
  { code: "504", layer: "HTTP", meaning: "网关超时", advice: "中转站转发到上游超时——重试，或换更稳的中转通道" },
  { code: "502/504", layer: "HTTP", meaning: "组合出现多为中转站问题", advice: "apigoto / Atlas 等中转站本身挂了——更换通道或等其恢复" },
  { code: "网络错误", layer: "HTTP", meaning: "完全连不上网络", advice: "本机断网、DNS 故障或防火墙拦了端口——检查本地网络" },

  // ============ 组 2：厂商业务码 ============
  { code: "42906", layer: "厂商", source: "agnes / Atlas", meaning: "周额度池打满（不是没钱，是免费池满了）", advice: "等下周一额度重置，或充值 Credits 后继续" },
  { code: "10404", layer: "厂商", source: "apigoto", meaning: "该模型不支持（上游没有此模型）", advice: "换个真实存在的模型名再试" },
  { code: "401 (agnes)", layer: "厂商", source: "agnes 官方", meaning: "key 无效或权限不足", advice: "更换有效 key，或开通对应权限；官方 key 不可用时改用中转通道" },
  { code: "xxx_API_KEY not configured", layer: "厂商", source: "各 provider", meaning: "本地没配这个服务的 key", advice: "到「设置 → 通用」填写对应 key，或改用已配置的服务" },
  { code: "Polling timeout", layer: "厂商", source: "视频轮询", meaning: "视频生成超过了等待上限", advice: "重试；视频生成耗时本就长，属正常现象" },
  { code: "unknown failure", layer: "厂商", source: "上游返回", meaning: "上游返回了无法解析的错误体", advice: "查看完整 error 原文，或换一个模型重试" },

  // ============ 组 3：本地 / 前端错误 ============
  { code: "CORS 错误", layer: "本地", source: "浏览器", meaning: "前端直连被跨域策略拦截", advice: "走后端代理（/api 前缀）发起请求，不要前端直连上游" },
  { code: "模型应由 provider 处理", layer: "本地", source: "路由层", meaning: "模型被路由到了未注册的 provider（通常缺对应 key）", advice: "配置该 provider 的 key，或改选已配置 provider 支持的模型" },
  { code: "工作流校验失败", layer: "本地", source: "引擎", meaning: "节点或连线存在问题，无法执行", advice: "查看校验提示的具体条目，逐一修正（缺 start/output 节点、连线断开等）" },
  { code: "SQLite 写入失败", layer: "本地", source: "本地存储", meaning: "数据库文件被占用或损坏", advice: "关闭其他占用该数据库的实例后重试" },
];
