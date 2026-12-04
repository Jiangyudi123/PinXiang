import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Node, Edge, OnEdgesChange } from "reactflow";
import { toast } from "../components/ToastContainer.tsx";

/** 从 App.tsx 抽出来的业务逻辑（v2 搬迁）：依赖由 App 传入。 */
export function useEdgesChange(deps: any) {
  const { triggerCanvasActivity } = deps as any;
  const { setNodesWithHistory } = deps as any;
  const { setEdgesWithHistory } = deps as any;
  const { nodes } = deps as any;
  const { modelEdgeIdsRef } = deps as any;
  const { applyEdgeChanges } = deps as any;
  const onEdgesChange: OnEdgesChange = useCallback(
    (changes) => {
      // 检测是否有 model-propagation 边被删除，并清除目标节点的模型传播信息
      const removedEdges = changes
        .filter((c) => c.type === 'remove')
        .map((c) => (c as any).item)
        .filter(Boolean);

      if (removedEdges.length > 0) {
        removedEdges.forEach((edge: any) => {
          if (modelEdgeIdsRef.current.has(edge.id)) {
            modelEdgeIdsRef.current.delete(edge.id);
            // 通过 nodes 数组查找节点类型，判断是否为模型传播边
            const sourceNode = nodes.find((n) => n.id === edge.source);
            const targetNode = nodes.find((n) => n.id === edge.target);
            const isModelEdge =
              (sourceNode?.type === 'image_model' && targetNode?.type === 'image_gen') ||
              (sourceNode?.type === 'video_model' && targetNode?.type === 'video_gen');
            if (isModelEdge) {
              setNodesWithHistory((nds) =>
                nds.map((n) =>
                  n.id === edge.target
                    ? {
                        ...n,
                        data: {
                          ...n.data,
                          executedProviderId: undefined,
                          executedModelId: undefined,
                        },
                      }
                    : n,
                ),
              );
            }
          }
        });
      }

      setEdgesWithHistory((eds) => applyEdgeChanges(changes, eds));
      triggerCanvasActivity();
    },
    [],

  );
  return { onEdgesChange };
}
