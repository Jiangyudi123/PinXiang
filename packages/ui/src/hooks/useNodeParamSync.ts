import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Node, Edge } from "reactflow";
import { toast } from "../components/ToastContainer.tsx";

/**
 * 从 App.tsx 抽出来的业务逻辑。
 * 依赖（状态、回调、工具）由 App 通过参数传进来，返回它自己产生的东西。
 */
export function useNodeParamSync(deps: any) {
  const { triggerCanvasActivity } = deps as any;
  const { setNodesWithHistory } = deps as any;
  const { currentWorkflowId } = deps as any;
  // 其余节点/边原样带回去（避免用画布内存态冲掉 4000 侧更完整的结构）。
  // 这样 n3 选平台/选模型等任何节点参数改动都即时落 4000，喂料运行/普通运行都能拿到，不用手动保存。
  const paramSyncTimerRef = useRef<number | null>(null);
  const pendingParamNodeRef = useRef<string | null>(null);
  const pendingParamValuesRef = useRef<Record<string, string>>({});

  const persistNodeParamsToBackend = useCallback(
    async (wfId: string, nodeId: string, params: Record<string, string>) => {
      try {
        const cur = await fetch(`/api/workflows/${wfId}`).then((r) => (r.ok ? r.json() : null));
        if (!cur || !Array.isArray(cur.nodes)) return;
        const updated = {
          ...cur,
          nodes: cur.nodes.map((n: any) =>
            (n.nodeId ?? n.id) === nodeId
              ? { ...n, params: { ...(n.params ?? {}), ...params } }
              : n
          ),
        };
        const resp = await fetch(`/api/workflows/${wfId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nodes: updated.nodes }),
        });
        if (resp.ok) {
          console.log(`[paramSync] 节点 ${nodeId} 参数已自动保存 4000：`, Object.keys(params).join(","));
        } else {
          console.warn(`[paramSync] 自动保存节点 ${nodeId} 失败: HTTP ${resp.status}`);
        }
      } catch (e) {
        console.warn("[paramSync] 自动保存失败（不影响画布编辑）:", e);
      }
    },
    []
  );

  const scheduleNodeParamsSync = useCallback(
    (nodeId: string, params: Record<string, string>) => {
      // 合并同一节点短时间内的多次变更（下拉连切只发最后一次）
      pendingParamNodeRef.current = nodeId;
      pendingParamValuesRef.current = { ...pendingParamValuesRef.current, ...params };
      if (paramSyncTimerRef.current != null) window.clearTimeout(paramSyncTimerRef.current);
      paramSyncTimerRef.current = window.setTimeout(async () => {
        const wfId = currentWorkflowId;
        if (!wfId) return; // 未保存过的工作流，等首次「运行」时全量落盘即可
        const target = pendingParamNodeRef.current;
        const values = pendingParamValuesRef.current;
        pendingParamNodeRef.current = null;
        pendingParamValuesRef.current = {};
        if (!target) return;
        await persistNodeParamsToBackend(wfId, target, values);
      }, 800);
    },
    [currentWorkflowId, persistNodeParamsToBackend]
  );

  // 供自定义节点（image_model / video_model）更新节点 params 的受控通道
  const updateNodeParams = useCallback(
    (nodeId: string, params: Record<string, string>) => {
      setNodesWithHistory((nds) =>
        nds.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  params: { ...(n.data as any)?.params, ...params },
                  // 同步执行状态字段，让节点标题的 provider/model 显示保持最新
                  ...(params.providerId ? { executedProviderId: params.providerId } : {}),
                  ...(params.modelId ? { executedModelId: params.modelId } : {}),
                },
              }
            : n
        )
      );
      triggerCanvasActivity();
      // B：参数改动防抖自动 PUT 回 4000（选完平台立即生效，无需手动保存）
      scheduleNodeParamsSync(nodeId, params);
    },
    [scheduleNodeParamsSync]
  );

  return { paramSyncTimerRef, pendingParamNodeRef, pendingParamValuesRef, persistNodeParamsToBackend, scheduleNodeParamsSync, updateNodeParams };
}
