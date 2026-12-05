import React, { useState, useEffect, useRef } from "react";
import { EmojiIcon } from "./Icon.tsx";
import { THEME } from "../theme/index.ts";
import { ErrorReferenceTable } from "./ErrorReferenceTable.tsx";
import { providerOptions } from "pinxiang-core";

// 全局 Provider 列表（与 prompt-models.ts / image-models.ts / video-models.ts 保持一致）
const GLOBAL_PROVIDERS = providerOptions();

// 按"拿来干什么"分组：客户才知道自己该填哪家
const GROUP_ORDER: Array<{ key: string; title: string; hint: string }> = [
  { key: "text", title: "① 写文案的（写卖点、扩写提示词）", hint: "这类管「说什么」。先填一家就够，推荐最上面那家。" },
  { key: "image", title: "② 出图的（把描述变成商品图）", hint: "这类管「长什么样」。出图主要靠它，至少要有一家能用。" },
  { key: "video", title: "③ 出视频的（可选）", hint: "不做短视频可以不填。" },
];

// localStorage key 前缀
const LS_PREFIX = "aiwf_";

function loadGlobalConfigs(): Record<string, { apiKey: string; baseUrl: string }> {
  try {
    const raw = localStorage.getItem(LS_PREFIX + "providers");
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveGlobalConfigs(configs: Record<string, { apiKey: string; baseUrl: string }>) {
  localStorage.setItem(LS_PREFIX + "providers", JSON.stringify(configs));
}

// 启动时一次性清理已废弃 provider（火山方舟 seedream）残留的全局配置
function purgeLegacyProviderConfigs() {
  try {
    const raw = localStorage.getItem(LS_PREFIX + "providers");
    if (!raw) return;
    const cfgs = JSON.parse(raw);
    if (cfgs && "seedream" in cfgs) {
      delete cfgs.seedream;
      localStorage.setItem(LS_PREFIX + "providers", JSON.stringify(cfgs));
    }
  } catch { /* ignore */ }
}
purgeLegacyProviderConfigs();

// ========== 引擎行为全局配置（执行模式 / 最大重试）==========
// 这些参数属于引擎行为，不作为节点参数出现；
// 工作流执行序列化时由 App.tsx 统一注入到图像/视频模型节点。
export interface EngineSettings {
  mode: "sync" | "async_poll";
  maxRetries: number;
}

const ENGINE_DEFAULTS: EngineSettings = { mode: "sync", maxRetries: 3 };

export function loadEngineSettings(): EngineSettings {
  try {
    const raw = localStorage.getItem(LS_PREFIX + "engine");
    if (raw) {
      const p = JSON.parse(raw);
      return {
        mode: p.mode === "async_poll" ? "async_poll" : "sync",
        maxRetries: Number(p.maxRetries) > 0 ? Number(p.maxRetries) : 3,
      };
    }
  } catch { /* ignore */ }
  return { ...ENGINE_DEFAULTS };
}

function saveEngineSettings(settings: EngineSettings) {
  try {
    localStorage.setItem(LS_PREFIX + "engine", JSON.stringify({ mode: settings.mode, maxRetries: settings.maxRetries }));
  } catch { /* ignore */ }
}

interface Props {
  onClose: () => void;
  /** 打开时默认激活的 tab（如 "errors" 直接进报错参考） */
  activeTab?: "general" | "about" | "errors";
}

export function SettingsPanel({ onClose, activeTab: initialTab }: Props) {
  const [activeTab, setActiveTab] = useState<string>(initialTab || "general");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [configs, setConfigs] = useState<Record<string, { apiKey: string; baseUrl: string }>>(() => loadGlobalConfigs() as Record<string, { apiKey: string; baseUrl: string }>);
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [engine, setEngine] = useState<EngineSettings>(() => loadEngineSettings());
  // 用户是否在 input 里做过任何编辑（含 Backspace 删到空）——一旦动过就不再让异步回填覆盖
  const userTouched = useRef(false);

  // 配置文件导入（换了电脑不用重填十几家 Key）
  const importRef = useRef<HTMLInputElement>(null);

  const exportConfig = () => {
    const data = {
      app: "品相",
      version: "0.9.0",
      exportedAt: new Date().toISOString(),
      providers: configs,
      engine,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `品相配置-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importConfig = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      const provs = (data.providers || {}) as Record<string, { apiKey?: string; baseUrl?: string }>;
      const merged = { ...configs, ...provs };
      setConfigs(merged as any);
      saveGlobalConfigs(merged as any);
      if (data.engine) {
        const eng = { mode: data.engine.mode === "async_poll" ? "async_poll" : "sync",
                      maxRetries: Number(data.engine.maxRetries) > 0 ? Number(data.engine.maxRetries) : 3 };
        setEngine(eng as any);
        saveEngineSettings(eng as any);
      }
      for (const [pid, cfg] of Object.entries(provs)) {
        if (cfg?.apiKey || cfg?.baseUrl) {
          await fetch("/api/providers/save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ provider: pid, apiKey: cfg.apiKey, baseUrl: cfg.baseUrl }),
          });
        }
      }
      alert("配置已导入。建议点一次「测试」确认 Key 还能用。");
    } catch (e: any) {
      alert("导入失败：" + (e?.message || e));
    }
  };

  // 检查更新：没有官方服务器时，退化为"告诉你当前版本 + 去哪拿新版"
  const checkUpdate = async () => {
    const cur = (window as any).appVersion || "0.9.0";
    const url = localStorage.getItem("aiwf_update_url") || "";
    if (!url) {
      alert(`当前版本：${cur}\n\n还没配置更新地址。\n请联系客服获取新版本，或直接替换整个程序文件夹。`);
      return;
    }
    try {
      const res = await fetch(url, { cache: "no-store" });
      const j = await res.json();
      const latest = String(j.version || "");
      if (latest && latest !== cur) {
        alert(`发现新版本：${latest}\n当前版本：${cur}\n\n${j.notes || ""}\n\n下载地址：${j.download || "(未提供)"}`);
      } else {
        alert(`已经是最新版（${cur}）。`);
      }
    } catch (e: any) {
      alert("检查更新失败：" + (e?.message || e));
    }
  };

  const doOpenLog = async () => {
    const api = (window as any).electronAPI;
    if (!api?.openLogFolder) return alert("当前环境不支持（浏览器里打开时没有这个功能）");
    const r = await api.openLogFolder();
    if (!r?.ok) alert("打不开日志文件夹：" + (r?.error || "未知原因"));
  };

  const doCopyDiag = async () => {
    const api = (window as any).electronAPI;
    if (!api?.copyDiagnostics) return alert("当前环境不支持");
    const r = await api.copyDiagnostics();
    alert(r?.ok ? `已复制诊断信息（${r.length} 字），直接粘给客服即可。` : "复制失败：" + (r?.error || ""));
  };
  // 每个供应商的"测试连接"结果
  const [testState, setTestState] = useState<Record<string, { ok?: boolean; untested?: boolean; msg: string; busy?: boolean }>>({});

  useEffect(() => {
    // 打开面板时，从后端拉取已保存的 provider 明文 key，回填到输入框。
    // 密码框 type=password 默认打码(•••)，点 👁 变 type=text 即可看到完整 key。
    // 注意：若用户已在本地改过（localStorage 有值，哪怕是被删到空串），不再覆盖，
    // 否则异步 fetch 回来会把用户刚按 Backspace 删掉的字又写回去。
    (async () => {
      if (userTouched.current) return;
      try {
        const res = await fetch("/api/provider-configs");
        if (!res.ok) return;
        const data = await res.json();
        if (!data.configs) return;
        const ls = loadGlobalConfigs() as Record<string, { apiKey: string; baseUrl: string }>;
        let changed = false;
        for (const c of data.configs as Array<{ id: string; hasKey: boolean; hasUrl: boolean }>) {
          // 本地已有明文 key（含被删到空串的情况都算"用户动过"）就不用再拉
          if (c.hasKey && !ls[c.id]?.apiKey) {
            try {
              const fullRes = await fetch("/api/provider-configs/" + c.id + "/full");
              if (userTouched.current) return; // fetch 期间用户已动手，放弃回填
              if (fullRes.ok) {
                const full = await fullRes.json();
                if (full.apiKey) {
                  ls[c.id] = {
                    apiKey: full.apiKey,
                    baseUrl: full.apiUrl || ls[c.id]?.baseUrl || "",
                  };
                  changed = true;
                }
              }
            } catch { /* 单条失败不影响其它 */ }
          }
        }
        if (changed && !userTouched.current) {
          saveGlobalConfigs(ls);
          setConfigs(ls);
        }
      } catch { /* 后端不可用时忽略 */ }
    })();
  }, []);

  const handleProviderChange = (providerId: string, field: "apiKey" | "baseUrl", value: string) => {
    userTouched.current = true;
    setConfigs(prev => ({
      ...prev,
      [providerId]: {
        apiKey: prev[providerId]?.apiKey || "",
        baseUrl: prev[providerId]?.baseUrl || "",
        [field]: value,
      },
    }));
  };

  // 保存：localStorage（前端全局）+ 调用后端 /api/providers/save（SQLite 持久化）
  const handleSave = async () => {
    setSaveStatus("saving");
    try {
      // 1. 存 localStorage（前端直接可用）
      saveGlobalConfigs(configs);
      saveEngineSettings(engine);
      // 2. 存 SQLite（后端持久化）—— 有 key 或 url 的 provider 一律重传（key 现在是明文回填的，重传不会丢数据）
      const promises: Promise<any>[] = [];
      for (const [pid, cfg] of Object.entries(configs)) {
        if (cfg.apiKey || cfg.baseUrl) {
          promises.push(
            fetch("/api/providers/save", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ provider: pid, apiKey: cfg.apiKey, baseUrl: cfg.baseUrl }),
            })
          );
        }
      }
      await Promise.all(promises);
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
    }
  };

  const hasConfig = (pid: string) => !!(configs[pid]?.apiKey || configs[pid]?.baseUrl);

  /** 测试连接：先把这家存进后端，再让后端真的发一次请求 */
  const testProvider = async (pid: string) => {
    const cfg = configs[pid] || { apiKey: "", baseUrl: "" };
    if (!cfg.apiKey) {
      setTestState((prev) => ({ ...prev, [pid]: { ok: false, msg: "还没填 Key" } }));
      return;
    }
    setTestState((prev) => ({ ...prev, [pid]: { msg: "测试中…", busy: true } }));
    try {
      await fetch("/api/providers/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: pid, apiKey: cfg.apiKey, baseUrl: cfg.baseUrl }),
      });
      const res = await fetch(`/api/providers/${pid}/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json().catch(() => ({}));
      setTestState((prev) => ({
        ...prev,
        [pid]: {
          ok: !!data.success,
          untested: !!data.untested,
          msg: data.message || (res.ok ? "已发送" : `请求失败 ${res.status}`),
        },
      }));
    } catch (e: any) {
      setTestState((prev) => ({ ...prev, [pid]: { ok: false, msg: "请求失败：" + (e?.message || e) } }));
    }
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.container} onClick={e => e.stopPropagation()}>
        <div style={styles.header}>
          <span style={styles.title}>设置</span>
          <button onClick={onClose} style={styles.closeBtn}>×</button>
        </div>

        {/* Tabs */}
        <div style={styles.tabs}>
          {(["general", "about", "errors"] as const).map(tab => (
            <button
              key={tab}
              style={{ ...styles.tab, ...(activeTab === tab ? styles.tabActive : {}) }}
              onClick={() => setActiveTab(tab)}
            >
              {tab === "general" ? "通用" : tab === "about" ? "关于" : "报错参考"}
            </button>
          ))}
        </div>

        {/* Content */}
        <div style={styles.content}>
          {activeTab === "general" && (
            <div style={styles.generalSection}>
              <div style={styles.sectionTitle}>API Key 配置</div>
              <div style={{ fontSize: 12, color: THEME.color.info, lineHeight: 1.7, marginBottom: 10,
                            background: "rgba(59,130,246,0.08)", border: `1px solid ${THEME.color.info}33`,
                            borderRadius: 8, padding: "8px 10px" }}>
                三步搞定：<b>①</b> 选一家（推荐最上面那家）&nbsp;
                <b>②</b> 把 Key 粘进去&nbsp;
                <b>③</b> 点右边的「测试」看结果<br />
                <span style={{ color: THEME.text.muted }}>
                  Key 由你自己在对应平台申请；填完点保存即可，不用重启软件。
                </span>
              </div>
              <div style={{ fontSize: THEME.fontSize.xs, color: THEME.text.muted, lineHeight: 1.6, marginBottom: 8 }}>
                此处保存的全局配置会作为 fallback，当节点内 API Key 留空时自动使用。
              </div>

              {GROUP_ORDER.map(({ key, title, hint }) => {
                const list = GLOBAL_PROVIDERS.filter((x) => (x as any).group === key);
                if (list.length === 0) return null;
                return (
                  <div key={key} style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: THEME.text.primary, margin: "10px 0 2px" }}>{title}</div>
                    <div style={{ fontSize: 11, color: THEME.text.muted, marginBottom: 6, lineHeight: 1.6 }}>{hint}</div>
                    {list.map(p => {
                      const cfg = configs[p.id] || { apiKey: "", baseUrl: "" };
                      const show = showKey[p.id] ?? false;
                      const configured = hasConfig(p.id);
                      return (
                        <div key={p.id} style={styles.providerCard}>
                          <div style={styles.providerHeader}>
                            <span style={{ ...styles.statusDot, background: configured ? THEME.color.success : THEME.border.default }} />
                            <span style={styles.providerName}>{p.label}</span>
                          </div>
                          <div style={styles.inputGroup}>
                            <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                              <input
                                type={show ? "text" : "password"}
                                style={{ ...styles.input, flex: 1 }}
                                placeholder="API Key (留空跳过)"
                                value={cfg.apiKey}
                                onChange={e => handleProviderChange(p.id, "apiKey", e.target.value)}
                              />
                              <button
                                onClick={() => setShowKey(prev => ({ ...prev, [p.id]: !show }))}
                                style={{ ...styles.saveBtn, padding: "4px 8px", background: THEME.bg.secondary, border: `1px solid ${THEME.border.default}`, fontSize: 12 }}
                                title={show ? "隐藏" : "显示"}
                              >
                                {show ? "🙈" : "👁"}
                              </button>
                              <button
                                onClick={() => testProvider(p.id)}
                                disabled={testState[p.id]?.busy}
                                style={{ ...styles.saveBtn, padding: "4px 10px", fontSize: 12,
                                         background: THEME.color.info + "22", color: THEME.color.info,
                                         border: `1px solid ${THEME.color.info}66`,
                                         opacity: testState[p.id]?.busy ? 0.6 : 1 }}
                                title="用填好的 Key 真的发一次请求"
                              >
                                {testState[p.id]?.busy ? "测试中" : "测试"}
                              </button>
                            </div>
                            <input
                              type="text"
                              style={styles.input}
                              placeholder="Base URL (可选，不填就用内置地址)"
                              value={cfg.baseUrl}
                              onChange={e => handleProviderChange(p.id, "baseUrl", e.target.value)}
                            />
                            {testState[p.id] && !testState[p.id].busy && (
                              <div style={{ fontSize: 12, marginTop: 2,
                                            color: testState[p.id].ok ? THEME.color.success
                                                 : testState[p.id].untested ? THEME.color.warning
                                                 : THEME.color.error }}>
                                {testState[p.id].ok ? <EmojiIcon name="✅" size={12} /> : testState[p.id].untested ? <EmojiIcon name="⚠" size={12} /> : <EmojiIcon name="❌" size={12} />}{" "}{testState[p.id].msg}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              <div style={{ marginTop: 8 }}>
                <div style={styles.sectionTitle}>执行模式（引擎行为，全局生效）</div>
                <div style={{ fontSize: THEME.fontSize.xs, color: THEME.text.muted, lineHeight: 1.6, marginBottom: 8 }}>
                  图像/视频生成节点的执行模式与失败重试次数。运行工作流时自动注入到模型节点，不作为节点参数。
                </div>
                <div style={styles.settingItem}>
                  <span style={styles.settingLabel}>执行模式</span>
                  <select
                    style={styles.select}
                    value={engine.mode}
                    onChange={e => setEngine(prev => ({ ...prev, mode: e.target.value === "async_poll" ? "async_poll" : "sync" }))}
                  >
                    <option value="sync">同步（等待结果返回）</option>
                    <option value="async_poll">异步轮询（提交后轮询任务状态）</option>
                  </select>
                </div>
                <div style={styles.settingItem}>
                  <span style={styles.settingLabel}>最大重试</span>
                  <select
                    style={styles.select}
                    value={String(engine.maxRetries)}
                    onChange={e => setEngine(prev => ({ ...prev, maxRetries: Number(e.target.value) }))}
                  >
                    {[1, 2, 3, 5, 8].map(n => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ marginTop: 8 }}>
                <div style={styles.settingItem}>
                  <span style={styles.settingLabel}>语言</span>
                  <select style={styles.select}>
                    <option value="zh">简体中文</option>
                    <option value="en">English</option>
                  </select>
                </div>
                <div style={styles.settingItem}>
                  <span style={styles.settingLabel}>主题</span>
                  <select style={styles.select}>
                    <option value="dark">深色</option>
                    <option value="light">浅色</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {activeTab === "about" && (
            <div style={styles.aboutSection}>
              <div style={styles.sectionTitle}>关于</div>
              <div style={styles.version}>品相 · AI 商品图生成器　v0.9.0</div>
              <div style={styles.desc}>
                一张商品图，自动生成能上架的卖货图。</div>
              <div style={{ marginTop: 16, display: "flex", flexWrap: "wrap", gap: 8 }}>
                <button onClick={doCopyDiag} style={{ ...styles.saveBtn, background: THEME.color.info + "22", color: THEME.color.info, border: `1px solid ${THEME.color.info}66` }}>
                  复制诊断信息（发给客服）
                </button>
                <button onClick={doOpenLog} style={{ ...styles.saveBtn, background: THEME.bg.secondary, color: THEME.text.primary, border: `1px solid ${THEME.border.default}` }}>
                  打开日志文件夹
                </button>
                <button onClick={exportConfig} style={{ ...styles.saveBtn, background: THEME.bg.secondary, color: THEME.text.primary, border: `1px solid ${THEME.border.default}` }}>
                  导出配置（换电脑用）
                </button>
                <button onClick={checkUpdate} style={{ ...styles.saveBtn, background: THEME.bg.secondary, color: THEME.text.primary, border: `1px solid ${THEME.border.default}` }}>
                  检查更新
                </button>
                <button onClick={() => importRef.current?.click()} style={{ ...styles.saveBtn, background: THEME.bg.secondary, color: THEME.text.primary, border: `1px solid ${THEME.border.default}` }}>
                  导入配置
                </button>
                <input ref={importRef} type="file" accept=".json" style={{ display: "none" }}
                       onChange={(e) => { const f = e.target.files?.[0]; if (f) importConfig(f); e.target.value = ""; }} />
              </div>
              <div style={{ marginTop: 8, fontSize: 11, color: THEME.text.muted, lineHeight: 1.7 }}>
                导出的配置文件里【包含 API Key 明文】，只发给你自己的另一台电脑，别发给别人。
              </div>
              <div style={styles.copyright}>© 2026</div>
            </div>
          )}


          {activeTab === "errors" && (
            <ErrorReferenceTable />
          )}
        </div>

        {/* Footer */}
        <div style={styles.footer}>
          <span style={{
            fontSize: THEME.fontSize.xs,
            color: saveStatus === "saved" ? THEME.color.success : saveStatus === "error" ? THEME.color.error : THEME.text.muted,
          }}>
            {saveStatus === "saving" ? "保存中..." : saveStatus === "saved" ? "已保存" : saveStatus === "error" ? "保存失败" : ""}
          </span>
          <button
            onClick={handleSave}
            style={{
              ...styles.saveBtn,
              background: saveStatus === "saving" ? THEME.text.muted : THEME.color.success,
            }}
            disabled={saveStatus === "saving"}
          >
            保存设置
          </button>
        </div>
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: "fixed" as const,
    inset: 0,
    background: "rgba(0,0,0,0.75)",
    backdropFilter: "blur(4px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
  } as React.CSSProperties,
  body: {
    flex: "1 1 auto",
    overflow: "auto",
    padding: "16px 18px 20px",
  } as React.CSSProperties,
  container: {
    background: THEME.bg.card,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: 10,
    padding: 0,
    width: 760,
    maxWidth: "92vw",
    height: "min(720px, 88vh)",
    display: "flex",
    flexDirection: "column" as const,
    overflow: "hidden",
    boxShadow: "0 24px 64px rgba(0,0,0,0.55)",
  } as React.CSSProperties,
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "12px 18px",
    background: "#0d1117",
    borderBottom: `1px solid ${THEME.border.default}`,
    flex: "0 0 auto",
  } as React.CSSProperties,
  title: {
    fontSize: 18,
    fontWeight: 700,
    color: THEME.text.primary,
  } as React.CSSProperties,
  closeBtn: {
    background: "transparent",
    border: "none",
    color: THEME.text.muted,
    fontSize: 24,
    cursor: "pointer",
  } as React.CSSProperties,
  tabs: {
    display: "flex",
    gap: 4,
    borderBottom: `1px solid ${THEME.border.default}`,
    marginBottom: 20,
  } as React.CSSProperties,
  tab: {
    padding: "8px 16px",
    borderRadius: THEME.radius.md,
    border: "none",
    background: "transparent",
    color: THEME.text.secondary,
    fontSize: THEME.fontSize.sm,
    cursor: "pointer",
    transition: "all 0.15s",
  } as React.CSSProperties,
  tabActive: {
    background: THEME.color.accent + "22",
    color: THEME.color.accent,
  } as React.CSSProperties,
  content: {
    flex: "1 1 auto",
    overflow: "auto",
    padding: "16px 18px 22px",
    minHeight: 0,
  } as React.CSSProperties,
  providerSection: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 12,
  } as React.CSSProperties,
  sectionTitle: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.muted,
    fontWeight: 600,
    textTransform: "uppercase" as const,
    letterSpacing: 1,
    marginBottom: 12,
  } as React.CSSProperties,
  providerCard: {
    background: THEME.bg.secondary,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.md,
    padding: 12,
  } as React.CSSProperties,
  providerHeader: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  } as React.CSSProperties,
  providerName: {
    fontSize: THEME.fontSize.sm,
    fontWeight: 600,
    color: THEME.text.primary,
  } as React.CSSProperties,
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    transition: "background 0.15s",
  } as React.CSSProperties,
  inputGroup: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 8,
  } as React.CSSProperties,
  input: {
    background: THEME.bg.card,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.md,
    padding: "8px 10px",
    color: THEME.text.primary,
    fontSize: THEME.fontSize.sm,
    outline: "none",
    width: "100%",
  } as React.CSSProperties,
  generalSection: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 12,
  } as React.CSSProperties,
  settingItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  } as React.CSSProperties,
  settingLabel: {
    fontSize: THEME.fontSize.sm,
    color: THEME.text.secondary,
  } as React.CSSProperties,
  select: {
    background: THEME.bg.secondary,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.md,
    padding: "6px 10px",
    color: THEME.text.primary,
    fontSize: THEME.fontSize.sm,
    outline: "none",
  } as React.CSSProperties,
  aboutSection: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 12,
  } as React.CSSProperties,
  info: {
    color: THEME.text.secondary,
    lineHeight: 1.8,
  } as React.CSSProperties,
  version: {
    fontSize: THEME.fontSize.lg,
    fontWeight: 600,
    color: THEME.text.primary,
  } as React.CSSProperties,
  desc: {
    fontSize: THEME.fontSize.sm,
  } as React.CSSProperties,
  copyright: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.muted,
  } as React.CSSProperties,
  footer: {
    marginTop: 20,
    paddingTop: 16,
    borderTop: `1px solid ${THEME.border.default}`,
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  } as React.CSSProperties,
  saveBtn: {
    padding: "8px 20px",
    border: "none",
    borderRadius: THEME.radius.md,
    color: "#fff",
    fontSize: THEME.fontSize.sm,
    fontWeight: 600,
    cursor: "pointer",
    transition: "opacity 0.15s",
  } as React.CSSProperties,
};
