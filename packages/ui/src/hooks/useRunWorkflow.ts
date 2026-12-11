import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Node, Edge } from "reactflow";
import { toast } from "../components/ToastContainer.tsx";
import { materialUrlToDataUrl } from "./useWorkflowLibrary.ts";
import type { NodeDefinition } from "pinxiang-core";

/** 从 App.tsx 抽出来的业务逻辑（v2 搬迁）：依赖由 App 传入。 */
export function useRunWorkflow(deps: any) {
  const { wsRef } = deps as any;
  const { workflowName } = deps as any;
  const { stripPortId } = deps as any;
  const { setIsRunning } = deps as any;
  const { setExecutionStates } = deps as any;
  const { setExecutionResults } = deps as any;
  const { setCurrentWorkflowId } = deps as any;
  const { resetExecutions } = deps as any;
  const { nodes } = deps as any;
  const { nodeDefinitions } = deps as any;
  const { loadEngineSettings } = deps as any;
  const { lastExecutionIdRef } = deps as any;
  const { edges } = deps as any;
  const { currentWorkflowId } = deps as any;

/**
 * 估算这次运行会出多少张图、大概花多少钱。
 * 说明：单价是参考值（各家会调价），只用来让客户心里有数，不作为账单依据。
 */
const IMAGE_UNIT_PRICE: Array<[RegExp, number, number]> = [
  [/gpt-image/i, 0.15, 0.6],
  [/flux/i, 0.05, 0.2],
  [/qwen-image|qwen_image/i, 0.02, 0.1],
  [/seedream/i, 0.02, 0.1],
  [/agnes-image/i, 0.02, 0.08],
];

function estimateRun(nodes: any[]): { images: number; low: number; high: number; models: string[] } {
  let images = 0;
  const models: string[] = [];
  for (const n of nodes) {
    const d = n.data || {};
    const type = d.nodeType || n.type || "";
    const params = d.params || {};
    if (type === "batch_image") {
      const nCount = Number(params.n ?? params.count ?? 0);
      // 张数优先取本节点参数；否则跟上游「卖点分层」的平台规格（与执行期同源，避免估 5 张实际出 9 张）
      let platform = String(params.platformKey || "");
      if (!platform) {
        const up = (nodes as any[]).find(m => String((m.data || m)?.nodeType || m?.type) === "sellpoint_tier");
        platform = String(((up?.data || up)?.params || {}).platform || "");
      }
      const platformN: Record<string, number> = {
        "亚马逊": 9, "速卖通": 6, "Shopee": 9, "Temu": 10, "Lazada": 8,
        "TikTok Shop": 9, "eBay": 24, "Ozon": 15, "美客多": 10, "Daraz": 8,
      };
      images += nCount > 0 ? nCount : (platformN[platform] ?? 5);
      models.push(String(params.modelId || ""));
    } else if (type === "image_model" || type === "image_batch_gen" || type === "universal_image") {
      images += Number(params.count ?? 1) || 1;
      models.push(String(params.modelId || ""));
    }
  }
  if (images === 0) return { images: 0, low: 0, high: 0, models };
  const hits = IMAGE_UNIT_PRICE.filter(([re]) => models.some((m) => re.test(m)));
  const [lowUnit, highUnit] = hits.length
    ? [Math.min(...hits.map((h) => h[1])), Math.max(...hits.map((h) => h[2]))]
    : [0.03, 0.2]; // 认不出模型时给个保守区间
  return { images, low: images * lowUnit, high: images * highUnit, models };
}

  const handleRunWorkflow = useCallback(async () => {
    if (nodes.length === 0) {
      toast.warning("请先添加节点");
      return;
    }

    // 没有输出节点时不拦着，但要说清楚：跑完不会有汇总结果
    const hasOutputSink = (nodes as any[]).some((n) => {
      const t = String(n?.type || "");
      return t === "output" || t === "result_wall" || t.endsWith("_output");
    });
    if (!hasOutputSink) {
      toast.warning("这个流程没有「输出」或「结果墙」节点，跑完不会有汇总结果。已继续执行，方便你先验证中间步骤。");
    }

    // 运行前让客户心里有数：这次出几张、大概花多少钱
    try {
      const est = estimateRun(nodes as any[]);
      if (est.images > 0) {
        const money = `约 ¥${est.low.toFixed(2)} ~ ¥${est.high.toFixed(2)}`;
        const ok = window.confirm(
          `这次大约要出 ${est.images} 张图，参考花费 ${money}\n\n` +
          `（按常见单价估算，仅供参考；实际以各家账单为准）\n\n` +
          `点"确定"开始，点"取消"先去改参数。`
        );
        if (!ok) return;
      }
    } catch (_) { /* 估算失败不影响运行 */ }

    setIsRunning(true);
    resetExecutions();
    setExecutionStates({});
    toast.info(`开始运行工作流 (${nodes.length} 个节点)...`);

    // 序列化节点和边为后端格式
    const engine = loadEngineSettings();
    const wfNodes = nodes.map(n => {
      const d = n.data as any;
      const def = nodeDefinitions[n.type] || ({} as NodeDefinition);
      const nodeType = (def as any).backendType || n.type;
      const params: Record<string, unknown> = { ...(d?.params || {}) };
      // material_input：节点 data 里保存的上传图 imageData（画布当前预览）= 执行真源。
      // 画布预览总是优先：即使 params.materialUrl 残留旧 asset URL，也覆盖为新图，
      // 保证"贴哪张就执行哪张"（旧逻辑只在 materialUrl 为空时回填，会漏掉覆盖旧值）。
      if (nodeType === 'material_input' && d?.imageData) {
        params.materialUrl = d.imageData;
      } else if (nodeType === 'material_input' && !d?.imageData) {
        delete params.materialUrl; // 画布已清除素材 → 执行侧也清掉，避免残留旧 asset
      }
      // 引擎行为参数（mode/maxRetries）由 SettingsPanel 全局配置驱动，
      // 序列化时统一注入图像/视频模型节点，不作为节点参数单独维护
      if (['image_model', 'video_model', 'image_gen', 'video_gen'].includes(nodeType)) {
        params.mode = engine.mode;
        params.maxRetries = engine.maxRetries;
      }
      return {
        nodeId: n.id,
        x: n.position.x,
        y: n.position.y,
        label: d?.label || n.type,
      };
    });
    const wfEdges = edges.map(e => ({
      fromNodeId: e.source,
      // 前端 handle id 带节点实例前缀，后端引擎用纯端口 id 校验连线
      fromPortId: stripPortId(e.sourceHandle),
      toNodeId: e.target,
      toPortId: stripPortId(e.targetHandle),
    }));

    // 先保存工作流（若尚无 backend id）
    let workflowId = currentWorkflowId;
    if (!workflowId) {
      try {
        const saveResp = await fetch('/api/workflows', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: workflowName, nodes: wfNodes, edges: wfEdges }),
        });
        if (!saveResp.ok) throw new Error('保存失败');
        const saved = await saveResp.json();
        workflowId = saved.id;
        setCurrentWorkflowId(workflowId);
      } catch (err) {
        toast.error(`保存工作流失败: ${err instanceof Error ? err.message : String(err)}`);
        setIsRunning(false);
        return;
      }
    }

    // 启动 WebSocket 监听
    // 后端与 UI 同源部署：开发环境 Vite 把 /ws 代理到 api-server(4000)，
    // 生产环境由 api-server 直接提供静态文件 + WS，均走相对路径，不再硬编码 3001
    const wsProto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const wsUrl = `${wsProto}://${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'subscribe', workflowId }));
    };

    ws.onmessage = (event) => {
      let data: { event: string; data: any };
      try { data = JSON.parse(event.data as string); } catch { return; }

      const { event: eventType, data: payload } = data;
      if (!payload) return;

      if (eventType === 'node:started') {
        const nid = payload.nodeId;
        if (nid) setExecutionStates(prev => ({ ...prev, [nid]: { status: 'running', progress: 0 } }));
      } else if (eventType === 'node:completed') {
        const nid = payload.nodeId;
        if (nid) setExecutionStates(prev => ({ ...prev, [nid]: { status: 'success', progress: 100 } }));
      } else if (eventType === 'node:error') {
        const nid = payload.nodeId;
        if (nid) setExecutionStates(prev => ({ ...prev, [nid]: { status: 'error', progress: 100 } }));
      } else if (eventType === 'node:progress') {
        // P3.2: 批量出图逐张进度 → 实时冒出到结果墙（不用等全量完成）
        const nid = payload.nodeId;
        if (nid && payload.total > 0) {
          // 把已完成槽位写进 executionResults[nid].result，结果墙即时刷新
          setExecutionResults(prev => {
            const cur = prev[nid] || {};
            const existing: any = cur.result?.value || {};
            const images: any[] = Array.isArray(existing.images) ? existing.images.slice() : [];
            // 确保数组长度 = total（补齐未冒出的 pending 格）
            for (let i = images.length; i < payload.total; i++) {
              images.push({ slot: i, prompt: '', url: '', status: 'pending' });
            }
            if (payload.slot !== undefined && payload.slotStatus !== undefined) {
              // 合并写：保留该格已有字段（prompt/name），只更新 url/status/drift/consistency
              const prevSlot = images[payload.slot] || {};
              images[payload.slot] = {
                ...prevSlot,
                slot: payload.slot,
                url: payload.slotUrl !== undefined ? payload.slotUrl : (prevSlot.url || ''),
                status: payload.slotStatus === 'ok' ? 'ok' : 'failed',
                prompt: prevSlot.prompt || '',
                name: prevSlot.name,
              };
            }
            return {
              ...prev,
              [nid]: {
                ...cur,
                result: {
                  value: { ...existing, images, total: payload.total },
                  metadata: { ...(cur.result?.metadata || {}), done: payload.done },
                },
              },
            };
          });
          // 同步进度条（done/total → 0-100）
          setExecutionStates(prev => ({
            ...prev,
            [nid]: { status: 'running', progress: Math.round(((payload.done || 0) / payload.total) * 100) },
          }));
        }
      } else if (eventType === 'workflow:finished') {
        setIsRunning(false);
        const finishedSuccess = payload.success !== false; // payload.success 为 false 表示执行失败
        if (finishedSuccess) {
          toast.success(`工作流执行完成`);
        } else {
          toast.error(`工作流执行失败`);
        }
        // 找结果墙读的上游 batch_image（与注入 selfResult 同一逻辑），回填该节点 final 结果
        const batchNid = (() => {
          for (const wn of nodes as any[]) {
            if (wn.type !== 'result_wall') continue;
            const upEdge = (edges as any[]).find((e) => e.target === wn.id && /result|prompts|image/.test(e.targetHandle || ''));
            const upType = upEdge ? (nodes as any[]).find((nn) => nn.id === upEdge.source)?.type : undefined;
            if (upEdge && (upType === 'batch_image' || upType === 'image_batch_gen')) return upEdge.source;
          }
          return null;
        })();
        if (!batchNid) {
          // 没有结果墙的流程（单图 / 纯文本）：直接从执行记录回填全部节点结果，
          // 否则「结果」标签永远空白、图像节点也不显示预览。
          if (finishedSuccess) {
            const eid = (deps as any).lastExecutionIdRef?.current;
            if (eid) {
              fetch(`/api/executions/${eid}`)
                .then((r) => (r.ok ? r.json() : null))
                .then((rec) => {
                  const nr = rec?.nodeResults;
                  if (nr && typeof nr === "object") {
                    // 实时槽位结果优先级更高，保留它们
                    setExecutionResults((prev) => ({ ...nr, ...prev }));
                  }
                  // P5：无结果墙流程同样回填节点状态，否则「结果」标签全被 continue 掉
                  const ns = rec?.nodeIdStates;
                  if (ns && typeof ns === "object") setExecutionStates(ns);
                })
                .catch(() => { /* 回填失败不影响主流程 */ });
            }
          }
          return;
        }
        // ── 失败时：清空结果墙、不显示旧图（用户要求"失败就清空"）──
        // 注入带 executionFailed=true 标记的空结果，ResultWallNode 读到此标记后
        // 显示"执行失败"占位，且 rawSlots/upstreamMeta 全走清空路径，不残留任何旧图
        if (!finishedSuccess) {
          setExecutionResults(prev => {
            const next = { ...prev };
            next[batchNid] = {
              result: {
                value: { images: [], total: 0 },
                metadata: { executionFailed: true, error: payload.error || String(payload.errorMessage || '执行失败') },
              },
            };
            return next;
          });
          return;
        }
        // ── 成功时：回填 final 结果 ──
        // 回填用的 executionId：只用 lastExecutionIdRef（本次执行的 id），
        // 不再兜底查"最近一次 success"（那会把上一次成功的旧图拉出来显示，用户已要求失败清空）
        const resolveEid = async (): Promise<string | null> => {
          if (lastExecutionIdRef.current) return lastExecutionIdRef.current;
          return null;
        };
        resolveEid().then(eid => {
          if (!eid) return;
          fetch(`/api/executions/${eid}`)
            .then(r => (r.ok ? r.json() : null))
            .then(rec => {
              if (!rec?.nodeResults || typeof rec.nodeResults !== 'object') return;
              setExecutionResults(prev => {
                const next = { ...prev };
                const finNode = rec.nodeResults[batchNid];
                const finImages = finNode?.result?.value?.images;
                if (Array.isArray(finImages) && finImages.length > 0) {
                  next[batchNid] = finNode;
                }
                return next;
              });
            })
            .catch(() => { /* 拉取失败：保留 progress 阶段已写入的图 */ });
        });
      }
    };

    ws.onerror = () => {
      toast.error('WebSocket 连接失败，回退到模拟执行');
      // 回退：仍用模拟逻辑但标记失败
      setIsRunning(false);
      toast.warning('后端不可用，请在终端启动 api-server');
    };

    ws.onclose = () => {
      wsRef.current = null;
    };

    // 安全超时：出图后还要跑 P1.2 一致性校验 + P4.2 语言校验（VLM 逐张，可能 30~90s），
    // 60s 太短会把 WS 提前掐断导致 workflow:finished 收不到、结果墙回填不上（表现为"跑完图消失"）→ 放宽到 5 分钟
    const timeout = setTimeout(() => {
      ws.close();
      setIsRunning(false);
      toast.warning('执行超时，请检查后端日志');
    }, 300000);

    // 启动真实运行
    // 修复（挑刺 2.1）：执行请求 body 原来是空 {}，后端跑磁盘旧快照 → 卖家在 UI 改平台下拉不生效（以为 Ozon 实际跑 TikTok Shop）
    // 现在把 UI 当前 nodes 的最新 params 全量作为 overrides 带上，每个节点的最新参数覆盖旧快照
    try {
      const overrides: Record<string, Record<string, unknown>> = {};
      // P1：/api/assets/... 素材地址若在本地资产库已失效（重载工作流后常见），
      // 运行前先转 dataURL；转不了保留原值，由 ImageBgRemoveNode 报「素材已失效，请重新选图」。
      await Promise.all((nodes as any[]).map(async (n) => {
        if (n.data?.params && Object.keys(n.data.params).length > 0) {
          const params: Record<string, unknown> = { ...n.data.params };
          const materialUrl = String(params.materialUrl ?? '');
          if (/^\/api\/assets\//.test(materialUrl)) {
            params.materialUrl = await materialUrlToDataUrl(materialUrl);
          }
          overrides[n.id] = params;
        }
      }));
      const runResp = await fetch(`/api/workflows/${workflowId}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ overrides }),
      });
      if (!runResp.ok) {
        const errText = await runResp.text();
        throw new Error(errText);
      }
      const result = await runResp.json();
      clearTimeout(timeout);
      lastExecutionIdRef.current = result.executionId;
      toast.info(`执行已启动 (executionId: ${result.executionId})`);
    } catch (err) {
      clearTimeout(timeout);
      toast.error(`运行失败: ${err instanceof Error ? err.message : String(err)}`);
      setIsRunning(false);
      ws.close();
    }
  }, [nodes, edges, workflowName, currentWorkflowId, resetExecutions]);

  // ── 方案 C：从分享链接/token 喂料真跑（卖家入口）──────────────
  // 卖家在 1688 页面点插件 → 插件抓图下载本地资产 → POST /api/share 拿 token 链接。
  // 卖家把链接粘进这里 → GET /api/share/:token 取 payload（overrides.sku1.providerPayload）
  // → 触发一次 /run，overrides 注入 sku1 → 引擎真跑（跳过裸爬，直接用喂入的图）。

  return { handleRunWorkflow };
}
