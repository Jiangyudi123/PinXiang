import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Node, Edge } from "reactflow";
import { toast } from "../components/ToastContainer.tsx";
import dagre from "dagre";

/** 从 App.tsx 抽出来的业务逻辑（v2 搬迁）：依赖由 App 传入。 */
export function useContextMenu(deps: any) {
  const { setSidebarCollapsed } = deps as any;
  const { setSelectedNodeId } = deps as any;
  const { setNodesWithHistory } = deps as any;
  const { setEdgesWithHistory } = deps as any;
  const { setContextMenu } = deps as any;
  const { selectedNodeIds } = deps as any;
  const { selectedNode } = deps as any;
  const { nodes } = deps as any;
  const { groups } = deps as any;
  const { edges } = deps as any;
  const { duplicateSelectedNode } = deps as any;
  const { deleteSelectedNode } = deps as any;
  const { createGroup } = deps as any;
  const { addNode } = deps as any;
  const handleContextMenu = useCallback((event: React.MouseEvent) => {
    event.preventDefault();
    // 检查是否点击在节点上
    const target = event.target as HTMLElement;
    const nodeElement = target.closest('.react-flow__node');
    
    if (nodeElement) {
      const nodeId = nodeElement.getAttribute('data-id');
      if (nodeId) {
        setSelectedNodeId(nodeId);
        const group = groups.find(g => g.nodeIds.includes(nodeId));
        const items = [
          { id: "duplicate", label: "复制节点", icon: "📋", shortcut: "Ctrl+D", action: duplicateSelectedNode },
          { id: "delete", label: "删除节点", icon: "🗑", shortcut: "Del", action: deleteSelectedNode },
          { id: "separator1", separator: true },
          { id: "create_group", label: group ? "添加到分组" : "创建分组", icon: "◈", action: () => {
            const nodeIds = selectedNodeIds.size > 0 ? Array.from(selectedNodeIds) : [nodeId];
            createGroup(nodeIds, nodes);
          }},
          { id: "separator2", separator: true },
          { id: "properties", label: "属性面板", icon: "⚙", action: () => setSidebarCollapsed(false) },
        ];
        setContextMenu({ x: event.clientX, y: event.clientY, items });
        return;
      }
    }
    
    // 检查是否点击在连线上
    const edgeElement = target.closest('.react-flow__edge');
    if (edgeElement) {
      const edgeId = edgeElement.getAttribute('data-edge-id');
      if (edgeId) {
        const items = [
          { id: "delete_edge", label: "删除连线", icon: "🗑", action: () => setEdgesWithHistory(eds => eds.filter(e => e.id !== edgeId)) },
          { id: "separator1", separator: true },
          { id: "edit_edge", label: "编辑连线", icon: "✏️", action: () => toast.info("编辑连线功能开发中") },
        ];
        setContextMenu({ x: event.clientX, y: event.clientY, items });
        return;
      }
    }
    
    // 画布空白处
    const items = [
      { id: "add_start", label: "添加开始节点", icon: "▶", action: () => addNode("start") },
      { id: "add_prompt", label: "添加提示词", icon: "Aa", action: () => addNode("prompt_receiver") },
      { id: "add_prompt_expand", label: "添加提示词生成", icon: "✍", action: () => addNode("prompt_expand") },
      { id: "add_image_model", label: "添加图像模型", icon: "◆", action: () => addNode("image_model") },
      { id: "add_video_model", label: "添加视频模型", icon: "◆", action: () => addNode("video_model") },
      { id: "add_output", label: "添加结果输出", icon: "⊞", action: () => addNode("output") },
      { id: "add_review", label: "添加人工审核", icon: "⊞", action: () => addNode("review") },
      { id: "add_material", label: "添加素材输入", icon: "▣", action: () => addNode("material_input") },
      { id: "separator1", separator: true },
      { id: "auto_layout", label: "自动排列", icon: "⊞", action: () => {
        // 使用 dagre 自动排列画布上的节点
        try {
          if (nodes.length === 0) {
            toast.info("画布为空，无需排列");
            return;
          }
          const g = new dagre.graphlib.Graph();
          g.setDefaultEdgeLabel(() => ({}));
          g.setGraph({ rankdir: "LR", nodesep: 30, ranksep: 60, marginx: 20, marginy: 20 });
          nodes.forEach(n => {
            g.setNode(n.id, { width: 240, height: 80 });
          });
          edges.forEach(e => {
            g.setEdge(e.source, e.target);
          });
          dagre.layout(g);
          const newNodes = nodes.map(n => {
            const nodePos = g.node(n.id);
            return {
              ...n,
              position: { x: nodePos.x, y: nodePos.y },
            };
          });
          setNodesWithHistory(newNodes);
          toast.success("节点已自动排列");
        } catch (err) {
          console.error("自动排列失败:", err);
          toast.error("自动排列失败，请重试");
        }
      } },
      { id: "clear", label: "清空画布", icon: "🗑", action: () => { setNodesWithHistory([]); setEdgesWithHistory([]); setSelectedNodeId(null); } },
    ];
    setContextMenu({ x: event.clientX, y: event.clientY, items });
  }, [selectedNode, nodes, edges, selectedNodeIds, groups, createGroup]);


  return { handleContextMenu };
}
