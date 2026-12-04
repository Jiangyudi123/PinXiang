import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Node, Edge } from "reactflow";
import { toast } from "../components/ToastContainer.tsx";
import { apiOrigin } from "../utils/api.ts";

/** 从 App.tsx 抽出来的业务逻辑（v2 搬迁）：依赖由 App 传入。 */
export function useShareRun(deps: any) {
  const { wsRef } = deps as any;
  const { shareInput } = deps as any;
  const { setShareInput } = deps as any;
  const { setShareBusy } = deps as any;
  const { setIsRunning } = deps as any;
  const { setExecutionStates } = deps as any;
  const { setExecutionResults } = deps as any;
  const { setCurrentWorkflowId } = deps as any;
  const { setClearCacheFlash } = deps as any;
  const { setClearCacheBusy } = deps as any;
  const { resetExecutions } = deps as any;
  const { nodes } = deps as any;
  const { lastExecutionIdRef } = deps as any;
  const { isRunning } = deps as any;
  const { currentWorkflowId } = deps as any;
  const { clearCacheBusy } = deps as any;
  const handleClearSellPointCache = useCallback(async () => {
    if (clearCacheBusy) return;
    setClearCacheBusy(true);
    setClearCacheFlash(null);
    try {
      const apiBase = apiOrigin();
      // 4000 路由是 DELETE /api/sellpoint-cache（无 /clear 后缀），多写 /clear 会 404
      const res = await fetch(apiBase + "/api/sellpoint-cache", { method: "DELETE" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = (await res.json()) as { cleared?: number };
      const n = data.cleared ?? 0;
      // 补全前端数据源清理（1.2）：旧图串进结果墙的根因是浏览器残留
      //  - localStorage: aiwf_providers / aiwf_engine / onboarding-seen（SettingsPanel 的 LS_PREFIX="aiwf_"）
      //  - executionResults: App 层结果墙 state（SidePanel/BottomPanel 的 executionHistory 是 mock，无需清）
      try {
        localStorage.removeItem("aiwf_providers");
        localStorage.removeItem("aiwf_engine");
        localStorage.removeItem("onboarding-seen");
      } catch (e) {
        console.warn("[App] 清 localStorage 失败（不影响后端缓存已清）", e);
      }
      try {
        setExecutionResults({});
      } catch (e) {
        console.warn("[App] 清 executionResults 失败", e);
      }
      setClearCacheFlash("ok");
      toast.success(`已清空旧卖点小抄 ${n} 条，前端缓存/生成历史已清，下次喂料将强制重新识别`);
      window.setTimeout(() => setClearCacheFlash(null), 2000);
    } catch (e) {
      console.error("[App] 清卖点缓存失败", e);
      setClearCacheFlash("err");
      toast.error(`清卖点缓存失败：${e instanceof Error ? e.message : String(e)}`);
      window.setTimeout(() => setClearCacheFlash(null), 3000);
    } finally {
      setClearCacheBusy(false);
    }
  }, [clearCacheBusy]);
  // 方案 C 轮询兜底的停止句柄（组件卸载 / 再次启动前清理）
  const sharePollRef = useRef<null | (() => void)>(null);
  React.useEffect(() => () => { sharePollRef.current?.(); }, []);

  // 一键开 5173：读 URL 参数 ?shareToken=xxx（Chrome 插件 chrome.tabs.create 传入），
  // 自动填入喂料框并触发喂料运行。彻底绕开剪贴板（MV3 popup 写不进系统剪贴板）。
  // 直接把 token 作为 overrideToken 传给 handleRunFromShare，不依赖 state 更新时序。
  // ⚠️ 临时断开：不再自动触发喂料，只填入框（用户手动点"喂料运行"才跑），避免插件一开就自动执行
  const shareAutoRunRef = useRef(false);
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const st = params.get("shareToken");
    if (st && !shareAutoRunRef.current) {
      shareAutoRunRef.current = true;
      setShareInput(st);
      // 不再 setTimeout(handleRunFromShare)——只填值，用户手动点按钮才喂料
    }
  }, []); // 启动时跑一次

  const handleRunFromShare = useCallback(async (overrideToken?: string) => {
    const raw = (overrideToken ?? shareInput).trim();
    if (!raw || isRunning) return;
    setShareBusy(true);
    try {
      const apiBase = apiOrigin();
      const tokenPart = raw.includes("/share/") ? raw.split("/share/").pop()! : raw;
      const resp = await fetch(`${apiBase}/api/share/${encodeURIComponent(tokenPart)}`);
      if (!resp.ok) {
        const j = await resp.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${resp.status}`);
      }
      const payload = await resp.json();
      if (payload.workflowId && payload.workflowId !== currentWorkflowId) {
        toast.info(`切换到分享指向的工作流 ${payload.workflowId.slice(0, 8)}…`);
        setCurrentWorkflowId(payload.workflowId);
      }
      const targetWfId = payload.workflowId || currentWorkflowId;
      if (!targetWfId) throw new Error("当前画布无工作流，无法运行");

      // 启动 WS 监听（复用与 handleRunWorkflow 相同的订阅逻辑，简化为最小集）
      const wsProto = window.location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${wsProto}://${window.location.host}/ws`);
      wsRef.current = ws;
      setIsRunning(true);
      resetExecutions();
      setExecutionStates({});
      toast.info(`喂料运行：${payload.summary?.title || payload.summary?.platform || "卖家数据"} → ${payload.summary?.mainImageCount ?? "?"} 张图`);

      ws.onopen = () => ws.send(JSON.stringify({ type: "subscribe", workflowId: targetWfId }));
      ws.onmessage = (event) => {
        let data: any; try { data = JSON.parse(event.data as string); } catch { return; }
        const { event: et, data: pl } = data;
        if (!pl) return;
        if (et === "node:started") setExecutionStates(p => ({ ...p, [pl.nodeId]: { status: "running", progress: 0 } }));
        else if (et === "node:completed") setExecutionStates(p => ({ ...p, [pl.nodeId]: { status: "success", progress: 100 } }));
        else if (et === "node:error") setExecutionStates(p => ({ ...p, [pl.nodeId]: { status: "error", progress: 100 } }));
        else if (et === "node:progress") {
          // P3.2 结果墙逐张实时冒出（喂料运行路径）：每出一张更新 executionResults[nid]，
          // 与 handleRunWorkflow 的 node:progress 处理同一逻辑（补齐 pending 格 + 写 slot url/status）
          const nid = pl.nodeId;
          if (nid && pl.total > 0) {
            setExecutionResults(prev => {
              const cur = prev[nid] || {};
              const existing: any = cur.result?.value || {};
              const imgs: any[] = Array.isArray(existing.images) ? existing.images.slice() : [];
              for (let i = imgs.length; i < pl.total; i++) imgs.push({ slot: i, prompt: "", url: "", status: "pending" });
              if (pl.slot !== undefined && pl.slotStatus !== undefined) {
                const prevSlot = imgs[pl.slot] || {};
                imgs[pl.slot] = { ...prevSlot, slot: pl.slot, url: pl.slotUrl !== undefined ? pl.slotUrl : (prevSlot.url || ""), status: pl.slotStatus === "ok" ? "ok" : "failed", prompt: prevSlot.prompt || "", name: prevSlot.name };
              }
              return { ...prev, [nid]: { ...cur, result: { value: { ...existing, images: imgs, total: pl.total }, metadata: { ...(cur.result?.metadata || {}), done: pl.done } } } };
            });
            setExecutionStates(prev => ({ ...prev, [nid]: { status: "running", progress: Math.round(((pl.done || 0) / pl.total) * 100) } }));
          }
        }
        else if (et === "workflow:finished") {
          setIsRunning(false);
          toast.success("喂料运行完成");
          // 拉结果回填（与 handleRunWorkflow 同逻辑，简化：直接拉最近 execution）
          fetch(`/api/executions`)
            .then(r => r.ok ? r.json() : null)
            .then(list => {
              const rec = (Array.isArray(list) ? list : [])
                .filter((e: any) => e.status === "success")
                .sort((a: any, b: any) => (b.startedAt || 0) - (a.startedAt || 0))[0];
              if (rec?.executionId) fetch(`/api/executions/${rec.executionId}`)
                .then(r => r.ok ? r.json() : null)
                .then(r => r?.nodeResults && setExecutionResults(r.nodeResults))
                .catch(() => {});
            })
            .catch(() => {});
        }
      };
      ws.onerror = () => { setIsRunning(false); toast.error("WS 连接失败"); };
      ws.onclose = () => { wsRef.current = null; };

      const runResp = await fetch(`/api/workflows/${targetWfId}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // 喂料 overrides 优先，再叠 UI 当前节点 params（UI 参数仍可覆盖出图 provider/类目等）
        // 修复：画布手选参数（如 n3 平台）必须随喂料传 4000——
        // 原来只发 payload.overrides，n3.platform 等画布改动全丢了 → 报"未选平台"
        body: JSON.stringify({
          overrides: {
            // 画布当前最新 params 打底（与 handleRunWorkflow 同逻辑，保证手选平台/模型即时生效）
            ...(() => {
              const canvas: Record<string, Record<string, unknown>> = {};
              (nodes as any[]).forEach((n) => {
                if (n.data?.params && Object.keys(n.data.params).length > 0) canvas[n.id] = { ...n.data.params };
              });
              return canvas;
            })(),
            // 分享数据注入（sku1 providerPayload 等）最后叠，保持喂料数据优先
            ...(payload.overrides || {}),
          },
        }),
      });
      if (!runResp.ok) throw new Error(await runResp.text());
      const runResult = await runResp.json();
      lastExecutionIdRef.current = runResult.executionId;
      setShareInput("");
      toast.info(`已启动 (executionId: ${runResult.executionId})，出图约需 2-3 分钟，节点将逐个变绿`);

      // ── 轮询兜底（方案 C）：agnès 出图慢（~3min），WS 若没收到进度也要能看着跑完 ──
      // 每 3s 查一次 /api/executions/{id}，实时刷 nodeIdStates（节点逐个变绿）+ 结果墙；
      // status 离开 pending 即回填结果并收尾。上限 300s。
      const eid = runResult.executionId;
      if (eid) {
        const startedAt = Date.now();
        const POLL_MS = 3000;
        const POLL_LIMIT_MS = 300000;
        const stopRef = { stopped: false };
        (sharePollRef.current as unknown as (() => void))?.();
        const poll = async () => {
          if (stopRef.stopped) return;
          try {
            const r = await fetch(`/api/executions/${eid}`);
            const rec = r.ok ? await r.json() : null;
            if (!rec) { stopRef.stopped = true; return; }
            // 实时刷节点状态（n2..n8 逐个 success）
            if (rec.nodeIdStates && typeof rec.nodeIdStates === "object") {
              setExecutionStates(prev => {
                const next = { ...prev };
                for (const [nid, st] of Object.entries(rec.nodeIdStates as Record<string, any>)) {
                  const status = st?.status === "error" ? "error" : st?.status === "success" ? "success" : "running";
                  next[nid] = { status, progress: status === "success" ? 100 : 50 };
                }
                return next;
              });
            }
            if (rec.nodeResults && typeof rec.nodeResults === "object") {
              setExecutionResults(prev => ({ ...prev, ...rec.nodeResults }));
            }
            // 终态：回填结果墙并收尾（success / failed）
            if (rec.status && rec.status !== "pending") {
              stopRef.stopped = true;
              setIsRunning(false);
              if (rec.nodeResults) setExecutionResults(prev => ({ ...prev, ...rec.nodeResults }));
              if (rec.status === "success") toast.success("喂料运行完成，结果已回填");
              else toast.error(`喂料运行结束: ${rec.error || rec.status}`);
              return;
            }
            if (Date.now() - startedAt > POLL_LIMIT_MS) {
              stopRef.stopped = true;
              toast.error("轮询超时（300s），请点历史 tab 查该 execution 终态");
              return;
            }
            setTimeout(poll, POLL_MS);
          } catch { /* 网络抖动跳过本轮 */ }
        };
        sharePollRef.current = () => { stopRef.stopped = true; };
        setTimeout(poll, POLL_MS);
      }
    } catch (e: any) {
      toast.error(`喂料失败: ${e.message}`);
      setIsRunning(false);
    } finally {
      setShareBusy(false);
    }
  }, [shareInput, isRunning, currentWorkflowId, resetExecutions]);

  // P3.2: 结果墙单张重试成功后，重新拉取该执行结果并回填 executionResults（结果墙即时刷新）

  return { sharePollRef, shareAutoRunRef, handleRunFromShare, handleClearSellPointCache };
}
