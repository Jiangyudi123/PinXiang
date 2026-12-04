import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Node, Edge } from "reactflow";
import { toast } from "../components/ToastContainer.tsx";

/**
 * 从 App.tsx 抽出来的业务逻辑。
 * 依赖（状态、回调、工具）由 App 通过参数传进来，返回它自己产生的东西。
 */
export function useNodeActions(deps: any) {
  const { setSelectedNodeId } = deps as any;
  const { setNodesWithHistory } = deps as any;
  const { setEdgesWithHistory } = deps as any;
  const { selectedNodeIds } = deps as any;
  const { selectedNodeId } = deps as any;
  const { nodes } = deps as any;
  const { createNode } = deps as any;
  const { clearSelection } = deps as any;
  const { clearNodeCredentials } = deps as any;

  const onDropNode = useCallback((event: React.DragEvent) => {
    const type = event.dataTransfer.getData("application/workflow-node");
    if (!type) return;
    
    // 直接使用鼠标位置（已经是 flow 坐标）
    const flowX = event.clientX;
    const flowY = event.clientY;
    
    setNodesWithHistory((nds) => [...nds, createNode(type, flowX, flowY)]);
  }, []);

  const addNode = useCallback((type: string) => {
    const centerX = nodes.length > 0 ? Math.max(...nodes.map((n) => n.position.x)) + 260 : 100;
    const centerY = nodes.length > 0 ? Math.min(...nodes.map((n) => n.position.y)) + 80 : 200;
    setNodesWithHistory((nds) => [...nds, createNode(type, centerX, centerY)]);
  }, [nodes]);

  const deleteSelectedNode = useCallback(() => {
    if (!selectedNodeId) return;
    clearNodeCredentials(selectedNodeId);
    setNodesWithHistory((nds) => nds.filter((n) => n.id !== selectedNodeId));
    setEdgesWithHistory((eds) => eds.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId));
    setSelectedNodeId(null);
    clearSelection();
  }, [selectedNodeId]);

  const deleteSelectedNodes = useCallback(() => {
    if (selectedNodeIds.size === 0) return;
    const idsToDelete = Array.from(selectedNodeIds);
    idsToDelete.forEach((id) => clearNodeCredentials(id));
    setNodesWithHistory((nds) => nds.filter((n) => !idsToDelete.includes(n.id)));
    setEdgesWithHistory((eds) => eds.filter((e) => !idsToDelete.includes(e.source) && !idsToDelete.includes(e.target)));
    clearSelection();
    toast.info(`已删除 ${idsToDelete.length} 个节点`);
  }, [selectedNodeIds]);

  const duplicateSelectedNode = useCallback(() => {
    if (!selectedNodeId) return;
    const node = nodes.find((n) => n.id === selectedNodeId);
    if (!node) return;
    const newNode = createNode(node.type ?? "start", node.position.x + 40, node.position.y + 40);
    setNodesWithHistory((nds) => [...nds, newNode]);
    setSelectedNodeId(newNode.id);
  }, [selectedNodeId, nodes]);


  return { onDropNode, addNode, deleteSelectedNode, deleteSelectedNodes, duplicateSelectedNode };
}
