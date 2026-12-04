import type { Workflow, Connection, NodeInstance } from '../types/workflow-types.ts';
import { DataType, isDataTypeCompatible } from '../types/data-types.ts';
import { DAGDetector } from '../connections/DAGDetector.ts';
import { ConnectionValidator } from '../connections/ConnectionValidator.ts';
import { NodeRegistry } from '../nodes/NodeRegistry.ts';

/**
 * 验证结果
 */
export interface ValidationIssue {
  type: "error" | "warning";
  code: string;
  message: string;
  nodeId?: string;
  connectionId?: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  warnings: ValidationIssue[];
  errors: ValidationIssue[];
}

/**
 * WorkflowValidator — 完整的工作流验证器
 * 
 * 验证维度：
 * 1. Node 存在性：所有 nodeType 必须在 NodeRegistry 中注册
 * 2. 连接合法性：端口 ID 必须存在于对应节点的定义中
 * 3. 数据类型兼容：源端口类型必须与目标端口类型兼容
 * 4. DAG 无循环：工作流不能有循环依赖
 * 5. 连通性：所有节点必须能从 start 节点到达
 */
export class WorkflowValidator {
  private registry: NodeRegistry;

  constructor(registry: NodeRegistry) {
    this.registry = registry;
  }

  /**
   * 验证工作流
   */
  validate(workflow: Workflow): ValidationResult {
    const issues: ValidationIssue[] = [];

    // 1. 检查节点类型是否存在
    this._validateNodeTypes(workflow, issues);

    // 2. 检查连接合法性
    this._validateConnections(workflow, issues);

    // 3. 检查端口类型兼容性
    this._validatePortTypes(workflow, issues);

    // 4. 检查循环依赖
    this._validateNoCycles(workflow, issues);

    // 5. 检查连通性
    this._validateConnectivity(workflow, issues);

    const errors = issues.filter((i) => i.type === "error");
    const warnings = issues.filter((i) => i.type === "warning");

    return {
      valid: errors.length === 0,
      issues,
      warnings,
      errors,
    };
  }

  /** 检查所有 nodeType 是否在注册表中 */
  private _validateNodeTypes(workflow: Workflow, issues: ValidationIssue[]): void {
    for (const node of workflow.nodes) {
      const def = this.registry.getDefinition(node.nodeType);
      if (!def) {
        issues.push({
          type: "error",
          code: "UNKNOWN_NODE_TYPE",
          message: `未知的节点类型: "${node.nodeType}"`,
          nodeId: node.nodeId,
        });
      }
    }
  }

  /** 检查连接的目标端口是否存在 */
  private _validateConnections(workflow: Workflow, issues: ValidationIssue[]): void {
    const nodeMap = new Map(workflow.nodes.map((n) => [n.nodeId, n.nodeType]));

    for (const conn of workflow.connections) {
      const sourceType = nodeMap.get(conn.fromNodeId);
      const targetType = nodeMap.get(conn.toNodeId);

      if (!sourceType) {
        issues.push({
          type: "error",
          code: "MISSING_SOURCE_NODE",
          message: `源节点 "${conn.fromNodeId}" 不存在`,
          connectionId: conn.id,
        });
        continue;
      }
      if (!targetType) {
        issues.push({
          type: "error",
          code: "MISSING_TARGET_NODE",
          message: `目标节点 "${conn.toNodeId}" 不存在`,
          connectionId: conn.id,
        });
        continue;
      }

      const sourceDef = this.registry.getDefinition(sourceType);
      const targetDef = this.registry.getDefinition(targetType);

      if (!sourceDef) {
        issues.push({
          type: "error",
          code: "UNKNOWN_SOURCE_TYPE",
          message: `源节点类型 "${sourceType}" 未注册`,
          nodeId: conn.fromNodeId,
        });
        continue;
      }
      if (!targetDef) {
        issues.push({
          type: "error",
          code: "UNKNOWN_TARGET_TYPE",
          message: `目标节点类型 "${targetType}" 未注册`,
          nodeId: conn.toNodeId,
        });
        continue;
      }

      // 检查源端口是否存在
      const sourcePort = sourceDef.outputs.find((p) => p.id === conn.fromPortId);
      if (!sourcePort) {
        issues.push({
          type: "error",
          code: "MISSING_SOURCE_PORT",
          message: `节点 "${conn.fromNodeId}" 不存在输出端口 "${conn.fromPortId}"`,
          nodeId: conn.fromNodeId,
          connectionId: conn.id,
        });
      }

      // 检查目标端口是否存在
      const targetPort = targetDef.inputs.find((p) => p.id === conn.toPortId);
      if (!targetPort) {
        issues.push({
          type: "error",
          code: "MISSING_TARGET_PORT",
          message: `节点 "${conn.toNodeId}" 不存在输入端口 "${conn.toPortId}"`,
          nodeId: conn.toNodeId,
          connectionId: conn.id,
        });
      }
    }
  }

  /** 检查连接的数据类型兼容性 */
  private _validatePortTypes(workflow: Workflow, issues: ValidationIssue[]): void {
    const nodeMap = new Map(workflow.nodes.map((n) => [n.nodeId, n.nodeType]));

    for (const conn of workflow.connections) {
      const sourceType = nodeMap.get(conn.fromNodeId);
      const targetType = nodeMap.get(conn.toNodeId);
      if (!sourceType || !targetType) continue;

      const sourceDef = this.registry.getDefinition(sourceType);
      const targetDef = this.registry.getDefinition(targetType);
      if (!sourceDef || !targetDef) continue;

      const sourcePort = sourceDef.outputs.find((p) => p.id === conn.fromPortId);
      const targetPort = targetDef.inputs.find((p) => p.id === conn.toPortId);
      if (!sourcePort || !targetPort) continue;

      if (!isDataTypeCompatible(sourcePort.type, targetPort.type)) {
        issues.push({
          type: "warning",
          code: "TYPE_MISMATCH",
          message: `端口类型不兼容: "${sourcePort.type}"  "${targetPort.type}"`,
          nodeId: conn.fromNodeId,
          connectionId: conn.id,
        });
      }
    }
  }

  /** 检查是否有循环依赖 */
  private _validateNoCycles(workflow: Workflow, issues: ValidationIssue[]): void {
    const nodeIds = workflow.nodes.map((n) => n.nodeId);
    const cycle = DAGDetector.detectCycle(nodeIds, workflow.connections);
    if (cycle) {
      issues.push({
        type: "error",
        code: "CYCLE_DETECTED",
        message: `检测到循环依赖: ${cycle.join("  ")}`,
      });
    }
  }

  /** 检查所有节点是否可从 start 节点到达 */
  private _validateConnectivity(workflow: Workflow, issues: ValidationIssue[]): void {
    if (workflow.nodes.length === 0) return;

    const reachable = new Set<string>();
    const queue: string[] = [];

    // 找到所有入度为 0 的节点作为起点
    const allTargets = new Set(workflow.connections.map((c) => c.toNodeId));
    const startNodes = workflow.nodes.filter((n) => !allTargets.has(n.nodeId));

    if (startNodes.length === 0) {
      issues.push({
        type: "error",
        code: "NO_START_NODE",
        message: "没有找到起始节点（入度为 0 的节点）",
      });
      return;
    }

    for (const sn of startNodes) {
      queue.push(sn.nodeId);
      reachable.add(sn.nodeId);
    }

    while (queue.length > 0) {
      const current = queue.shift()!;
      const outgoing = workflow.connections.filter((c) => c.fromNodeId === current);
      for (const conn of outgoing) {
        if (!reachable.has(conn.toNodeId)) {
          reachable.add(conn.toNodeId);
          queue.push(conn.toNodeId);
        }
      }
    }

    const unreachable = workflow.nodes.filter((n) => !reachable.has(n.nodeId));
    if (unreachable.length > 0) {
      issues.push({
        type: "warning",
        code: "UNREACHABLE_NODES",
        message: `以下节点不可达: ${unreachable.map((n) => `"${n.nodeId}"`).join(", ")}`,
      });
    }
  }
}
