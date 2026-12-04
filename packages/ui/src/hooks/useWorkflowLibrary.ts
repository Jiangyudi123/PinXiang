import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Node, Edge } from "reactflow";
import { toast } from "../components/ToastContainer.tsx";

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
  const { nodes } = deps as any;
  const { migrateNodes } = deps as any;
  const { lastExecutionIdRef } = deps as any;
  const { edges } = deps as any;
  const { CANONICAL_PORTS_BY_TYPE } = deps as any;
  const handleSaveWorkflow = useCallback(() => {
    const existing = workflows.find(w => w.name === workflowName);
    const workflowData = {
      name: workflowName,
      version: "1.0",
      updatedAt: new Date().toLocaleString("zh-CN"),
      nodeCount: nodes.length,
      data: {
        nodes: nodes,
        edges: edges,
      },
    };

    if (existing) {
      setWorkflows(workflows.map(w => w.id === existing.id ? { ...w, ...workflowData } : w));
    } else {
      const newWorkflow = { ...workflowData, id: `wf-${Date.now()}` };
      setWorkflows([...workflows, newWorkflow]);
    }
    toast.success("工作流已保存");
  }, [workflows, workflowName, nodes, edges]);

  // 加载工作流
  const handleLoadWorkflow = useCallback((id: string) => {
    const workflow = workflows.find(w => w.id === id);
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
  const handleDeleteWorkflow = useCallback((id: string) => {
    setWorkflows(workflows.filter(w => w.id !== id));
    toast.info("工作流已删除");
  }, [workflows]);

  // 自动载入已保存工作流到画布（避免"打开就是空白未命名"）
  // 放在 handleLoadWorkflow 声明之后，渲染期已能安全访问它

  return { handleSaveWorkflow, handleLoadWorkflow, handleDeleteWorkflow };
}
