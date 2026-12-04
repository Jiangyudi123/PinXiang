/**
 * ProviderConfigStore — 服务端 Provider API Key 存储（XOR 混淆，非加密）
 *
 * 设计目标：
 * - 多用户商品化：每个用户可独立配置各 Provider 的 API Key
 * - 本地部署安全：XOR 混淆防泄露，配合 .env 密钥做二次混淆
 * - 与 ConfigProvider 并行：优先级 env > provider_configs 表
 *
 * XOR 密钥从环境变量 PROVIDER_XOR_KEY 读取，未设置则使用固定默认值（本地工具够用）
 */
import type { IDatabase } from "./Database.ts";

interface ProviderConfigRow {
  id: string;
  name: string;
  api_key: string;
  api_url: string;
  extra_config: string;
  updated_at: number;
}

export interface ProviderConfig {
  id: string;
  name: string;
  apiKey: string | null;    // null 表示未配置
  apiUrl: string | null;
  extraConfig: Record<string, unknown>;
  updatedAt: number;
}

const XOR_DEFAULT_KEY = "AIWorkFlow2024SecretKey!";

function xorEncode(plain: string, key: string): string {
  if (!plain) return "";
  const k = key || XOR_DEFAULT_KEY;
  let result = "";
  for (let i = 0; i < plain.length; i++) {
    result += String.fromCharCode(plain.charCodeAt(i) ^ k.charCodeAt(i % k.length));
  }
  // 转 base64 避免不可见字符
  return Buffer.from(result).toString("base64");
}

function xorDecode(encoded: string, key: string): string {
  if (!encoded) return "";
  const k = key || XOR_DEFAULT_KEY;
  const raw = Buffer.from(encoded, "base64").toString("utf8");
  let result = "";
  for (let i = 0; i < raw.length; i++) {
    result += String.fromCharCode(raw.charCodeAt(i) ^ k.charCodeAt(i % k.length));
  }
  return result;
}

export class ProviderConfigStore {
  private db: IDatabase | null;
  private xorKey: string;

  constructor(db: IDatabase | null, xorKey?: string) {
    this.db = db;
    this.xorKey = xorKey || process.env.PROVIDER_XOR_KEY || XOR_DEFAULT_KEY;
  }

  /** 获取所有已配置的 Provider */
  list(): ProviderConfig[] {
    if (!this.db || !this.db.rawDb) return [];
    try {
      // 注意：这里必须用 node:sqlite 的 prepare().all()，
      // 老的 db.exec(sql, params).results 写法在当前驱动上永远返回空（曾被 try/catch 静默吞掉，
      // 导致"填了 Key 却不生效"）。别再改回去。
      const rows = this.db.rawDb
        .prepare("SELECT id, name, api_key, api_url, extra_config, updated_at FROM provider_configs ORDER BY id")
        .all() as ProviderConfigRow[];
      if (!rows) return [];
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        apiKey: xorDecode(r.api_key, this.xorKey) || null,
        apiUrl: xorDecode(r.api_url, this.xorKey) || null,
        extraConfig: JSON.parse(r.extra_config || "{}"),
        updatedAt: Number(r.updated_at) || 0,
      }));
    } catch {
      return [];
    }
  }

  /** 获取单个 Provider 配置 */
  get(id: string): ProviderConfig | null {
    if (!this.db || !this.db.rawDb) return null;
    try {
      const row = this.db.rawDb
        .prepare("SELECT id, name, api_key, api_url, extra_config, updated_at FROM provider_configs WHERE id = ?")
        .get(id) as ProviderConfigRow | undefined;
      if (!row) return null;
      const r = row;
      return {
        id: r.id,
        name: r.name,
        apiKey: xorDecode(r.api_key, this.xorKey) || null,
        apiUrl: xorDecode(r.api_url, this.xorKey) || null,
        extraConfig: JSON.parse(r.extra_config || "{}"),
        updatedAt: Number(r.updated_at) || 0,
      };
    } catch {
      return null;
    }
  }

  /** 保存 Provider 配置 */
  save(config: Omit<ProviderConfig, "id"> & { id: string }): void {
    if (!this.db || !this.db.rawDb) return;
    const now = Date.now();
    this.db.rawDb.prepare(
      `INSERT INTO provider_configs (id, name, api_key, api_url, extra_config, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name=excluded.name,
         api_key=excluded.api_key,
         api_url=excluded.api_url,
         extra_config=excluded.extra_config,
         updated_at=excluded.updated_at`
    ).run(
        config.id,
        // NOT NULL 列兜底：undefined 会触发 "NOT NULL constraint failed"（SQLite 显式传参时 DEFAULT 不生效）
        String(config.name || config.id || ""),
        xorEncode(config.apiKey || "", this.xorKey),
        xorEncode(config.apiUrl || "", this.xorKey),
        JSON.stringify(config.extraConfig || {}),
        now
    );
  }

  /** 删除 Provider 配置 */
  delete(id: string): void {
    if (!this.db || !this.db.rawDb) return;
    this.db.rawDb.prepare("DELETE FROM provider_configs WHERE id = ?").run(id);
  }

  /** 检查某个 Provider 是否已配置 API Key */
  isConfigured(id: string): boolean {
    const cfg = this.get(id);
    return cfg !== null && cfg.apiKey !== null && cfg.apiKey.length > 0;
  }

  /** 批量获取所有已配置的 Provider ID */
  getConfiguredIds(): string[] {
    return this.list()
      .filter((c) => c.apiKey !== null && c.apiKey.length > 0)
      .map((c) => c.id);
  }
}
