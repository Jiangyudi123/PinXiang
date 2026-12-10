import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Node, Edge } from "reactflow";
import { toast } from "../components/ToastContainer.tsx";
import { fetchWorkflowById, mapServerWorkflow, type UiWorkflow } from "../utils/workflowApi.ts";

/**
 * P1：把素材的本地资产地址（/api/assets/<id>/file）固化成 dataURL。
 * 背景：资产库会被清理（重载工作流后再跑，相对地址读不到 → 抠图节点 400）。
 * 失败/非资产地址 → 原样返回（绝不阻断保存）。
 */
export async function materialUrlToDataUrl(url: string): Promise<string> {
  if (!/^\/api\/assets\//.test(url)) return url;
  try {
    const res = await fetch(url);
    if (!res.ok) return url;
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(typeof fr.result === 'string' && fr.result ? fr.result : url);
      fr.onerror = () => resolve(url);
      fr.readAsDataURL(blob);
    });
  } catch {
    return url; // fetch 失败兜底为原值
  }
}

/** 画布节点 → 服务端 nodes（params 拍平，避免 PUT 把 data 整包当 params） */
function toServerNodes(nodes: Node[]): any[] {
  return (nodes || []).map((n: any) => ({
    nodeId: n.id,
    nodeType: n.type,
    x: Number(n.position?.x) || 0,
    y: Number(n.position?.y) || 0,
    params: (n.data as any)?.params || {},
  }));
}

/** 画布边 → 服务端 connections（端口 id 去掉节点前缀，引擎用纯端口 id 校验） */
function toServerEdges(edges: Edge[], stripPortId: (h?: string | null) => string): any[] {
  return (edges || []).map((e: any) => ({
    id: e.id,
    fromNodeId: e.source,
    fromPortId: stripPortId(e.sourceHandle),
    toNodeId: e.target,
    toPortId: stripPortId(e.targetHandle),
  }));
}

/**
 * 从 App.tsx 抽出来的业务逻辑。
 * 依赖（状态、回调、工具）由 App 通过参数传进来，返回它自己产生的东西。
 */
export function useWorkflowLibrary(deps: any) {
  const { workflows } = deps as any;
  const { workflowName } = deps as any;
  const { setWorkflows } = deps as any;
  const { setWorkflowName } = deps as any;
  const { setShowWorkflowManager } = deps as any;
  const { setNodesWithHistory } = deps as any;
  const { setExecutionStates } = deps as any;
  const { setExecutionResults } = deps as any;
  const { setEdgesWithHistory } = deps as any;
  const { setCurrentWorkflowId } = deps as any;
  const { currentWorkflowId } = deps as any;
  const { nodes } = deps as any;
  const { migrateNodes } = deps as any;
  const { lastExecutionIdRef } = deps as any;
  const { edges } = deps as any;
  const { CANONICAL_PORTS_BY_TYPE } = deps as any;
  const { stripPortId } = deps as any;
  const { refreshWorkflows } = deps as any;
  const handleSaveWorkflow = useCallback(async () => {
    // P1：保存前把 material_input 的 /api/assets/... 素材地址转成 dataURL 写入，
    // 让素材跟着工作流走（资产库被清理后重载再运行仍可用）；转换失败保留原值，不影响保存。
    const serializedNodes = await Promise.all((nodes as any[]).map(async (n: any) => {
      const params = (n?.data as any)?.params;
      const materialUrl = String(params?.materialUrl ?? '');
      if (!/^\/api\/assets\//.test(materialUrl)) return n;
      const fixed = await materialUrlToDataUrl(materialUrl);
      if (fixed === materialUrl) return n;
      return { ...n, data: { ...(n.data as any), params: { ...params, materialUrl: fixed } } };
    }));
    // 优先按「当前打开的工作流 id」认领（改名保存时不至于新建一份重复的），其次按名称
    const existing = workflows.find((w: any) => w.id === currentWorkflowId)
      || workflows.find((w: any) => w.name === workflowName);
    let savedId: string | null = existing?.id || currentWorkflowId || null;

    // 落盘到服务端（否则刷新列表会拿回旧快照 / 本地新工作流直接消失）
    if (typeof fetch === 'function') {
      const body = JSON.stringify({
        name: workflowName,
        version: 1,
        nodes: toServerNodes(serializedNodes as any[]),
        edges: toServerEdges(edges as any[], stripPortId || ((h: any) => String(h ?? ''))),
      });
      const doPost = async () => {
        const r = await fetch('/api/workflows', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
        });
        return r.ok ? r.json().catch(() => null) : null;
      };
      try {
        let saved: any = null;
        if (savedId) {
          const r = await fetch(`/api/workflows/${savedId}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body,
          });
          if (r.ok) saved = (await r.json().catch(() => null)) || { id: savedId };
          else if (r.status === 404) savedId = null; // 本地临时 id（后端不可用时建的）→ 改走新建
        }
        if (!saved && !savedId) saved = await doPost();
        if (saved?.id) savedId = String(saved.id);
        else if (savedId && !saved) {
          // PUT 失败但本地/inline 有 id：回退新建，至少别把改动丢掉
          const created = await doPost().catch(() => null);
          if (created?.id) savedId = String(created.id);
        }
      } catch {
        // 后端不可用：仅本地保留，刷新列表时会以服务端为准
      }
    }

    const workflowData = {
      name: workflowName,
      version: "1.0",
      updatedAt: new Date().toLocaleString("zh-CN"),
      nodeCount: serializedNodes.length,
      data: {
        nodes: serializedNodes,
        edges: edges,
      },
    };

    setWorkflows((prev: any[]) => {
      const list = Array.isArray(prev) ? prev : [];
      const targetId = savedId || existing?.id;
      if (targetId && list.some((w) => w.id === targetId)) {
        return list.map((w) => (w.id === targetId ? { ...w, ...workflowData } : w));
      }
      return [...list, { ...workflowData, id: targetId || `wf-${Date.now()}` }];
    });
    if (savedId) setCurrentWorkflowId?.(savedId);
    toast.success("工作流已保存");
    // 保存成功后刷新列表：更新时间/节点数跟服务端保持一致
    try { await refreshWorkflows?.(); } catch { /* 刷新失败不影响保存结果 */ }
  }, [workflows, workflowName, nodes, edges, currentWorkflowId, stripPortId, refreshWorkflows]);

  // 加载工作流
  const handleLoadWorkflow = useCallback(async (id: string) => {
    // 快照只作为兜底：优先按 id 重新 GET，避免拿到启动时的旧参数（问题：平台/张数显示不同步）
    const cached = workflows.find((w: any) => w.id === id);
    let workflow: UiWorkflow | any = cached;
    try {
      const fresh = await fetchWorkflowById(id);
      if (fresh) {
        workflow = fresh;
        // 顺带把最新数据写回列表缓存，下次不加载也能看到新名字/新更新时间
        setWorkflows((prev: any[]) =>
          (Array.isArray(prev) ? prev : []).map((w) => (w.id === id ? { ...w, ...fresh } : w)));
      }
    } catch {
      // 网络/后端异常 → 回退到列表缓存 data
    }
    if (workflow?.data) {
      setNodesWithHistory(migrateNodes(workflow.data.nodes || []));
      // 后端来源的 edge 若 sourceHandle 缺失前缀（纯端口 id），按
      // `${nodeId}-out-${portId}` 规则重建，保证 ReactFlow 能附着到 Handle
      const nodeIds = new Set((workflow.data.nodes || []).map((n: any) => n.id));
      // 单进单出模式：每个节点只渲染 1 个输入 + 1 个输出断点（该节点的首选端口）。
      // 把旧边的 sourceHandle/targetHandle 重映射到目标节点的首选端口，保证边能附着。
      // 首选端口解析顺序：CANONICAL_PORTS_BY_TYPE[nodeType] 首个非 metadata 端口
      // → 节点 data.inputs[0] / data.outputs[0]（过滤 status/error_code）。
      const firstPortsOf = (n: any, dir: 'in' | 'out'): string => {
        const type: string = String(n.type || n.nodeType || n.data?.nodeType || '');
        const META = new Set(['status', 'error_code']);
        const canonical = (CANONICAL_PORTS_BY_TYPE as any)[type];
        let arr: Array<{ name: string; dataType?: string }> | undefined;
        if (canonical) {
          arr = dir === 'in' ? canonical.inputs : canonical.outputs;
        }
        if (!arr || arr.length === 0) {
          const dataArr = dir === 'in' ? n.data?.inputs : n.data?.outputs;
          if (Array.isArray(dataArr) && dataArr.length > 0) arr = dataArr;
        }
        if (!arr || arr.length === 0) return '';
        const picked = arr.find((p) => !META.has(p.name)) || arr[0];
        return picked ? String(picked.name) : '';
      };
      setEdgesWithHistory((workflow.data.edges || []).map((e: any) => {
        const srcNode = (workflow.data.nodes || []).find((nn: any) => nn.id === e.source);
        const tgtNode = (workflow.data.nodes || []).find((nn: any) => nn.id === e.target);
        const srcPort = firstPortsOf(srcNode || {}, 'out');
        const tgtPort = firstPortsOf(tgtNode || {}, 'in');
        return {
          ...e,
          sourceHandle: srcPort ? `${e.source}-out-${srcPort}` : undefined,
          targetHandle: tgtPort ? `${e.target}-in-${tgtPort}` : undefined,
        };
      }));
      setWorkflowName(workflow.name);
      // 切换工作流时清空上一工作的执行结果与节点状态，避免输出节点显示旧工作流的图/视频
      setExecutionResults({});
      setExecutionStates({});
      lastExecutionIdRef.current = null;
      setCurrentWorkflowId(workflow.id);
      setShowWorkflowManager(false);
      toast.info(`已加载: ${workflow.name}`);
    }
  }, [workflows, migrateNodes]);

  // 删除工作流
  const handleDeleteWorkflow = useCallback(async (id: string) => {
    setWorkflows((prev: any[]) => (Array.isArray(prev) ? prev : []).filter((w) => w.id !== id));
    try {
      await fetch(`/api/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      // 后端不可用：仅本地移除
    }
    toast.info("工作流已删除");
    try { await refreshWorkflows?.(); } catch { /* 刷新失败不影响删除结果 */ }
  }, [refreshWorkflows]);

  // 自动载入已保存工作流到画布（避免"打开就是空白未命名"）
  // 放在 handleLoadWorkflow 声明之后，渲染期已能安全访问它

  return { handleSaveWorkflow, handleLoadWorkflow, handleDeleteWorkflow };
}
