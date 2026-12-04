import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Node, Edge } from "reactflow";
import { toast } from "../components/ToastContainer.tsx";

/** 从 App.tsx 抽出来的业务逻辑（v2 搬迁）：依赖由 App 传入。 */
export function useCanvasConnect(deps: any) {
  const { stripPortId } = deps as any;
  const { setEdgesWithHistory } = deps as any;
  const { setConnectSource } = deps as any;
  const finishClickConnect = useCallback(
    (sourceNode: string, sourceHandle: string, targetNode: string, targetHandle: string) => {
      if (sourceNode === targetNode) {
        toast.warning("不能连接到自身");
        setConnectSource(null);
        return;
      }
      const edgeId = `edge-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const sourcePortId = stripPortId(sourceHandle);
      const targetPortId = stripPortId(targetHandle);
      const newEdge = {
        id: edgeId,
        source: sourceNode,
        target: targetNode,
        sourceHandle: sourceHandle || undefined,
        targetHandle: targetHandle || undefined,
        type: 'smoothbezier',
        animated: false,
        style: { stroke: '#58a6ff', strokeWidth: 2 },
        markerEnd: { type: 'arrowclosed', color: '#58a6ff' },
        data: { sourcePortId, targetPortId },
      };
      setEdgesWithHistory(((eds) => [...eds, newEdge]) as any);
      toast.success("已连线");
      setConnectSource(null);
    },
    [toast, setEdgesWithHistory],

  );
  return { finishClickConnect };
}
