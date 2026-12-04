import { DataType, isDataTypeCompatible, dataTypeLabel } from '../types/data-types.ts';
import { NodeRegistry } from '../nodes/NodeRegistry.ts';
import type { Connection } from '../types/workflow-types.ts';

/**
 * 连接合法性校验器
 */
export class ConnectionValidator {
  private registry: NodeRegistry;

  constructor(registry: NodeRegistry) {
    this.registry = registry;
  }

  /**
   * 校验单个连接是否合法
   * 检查：1. 源/目标节点存在 2. 端口存在 3. 类型兼容 4. 非自连接
   */
  validate(connection: Connection): string[] {
    const errors: string[] = [];

    // 检查源节点
    const sourceDef = this.registry.getDefinition(
      this._findNodeType(connection.fromNodeId),
    );
    if (!sourceDef) {
      errors.push(`源节点 "${connection.fromNodeId}" 类型未注册`);
      return errors;
    }
    const sourcePort = sourceDef.outputs.find((p) => p.id === connection.fromPortId);
    if (!sourcePort) {
      errors.push(
        `节点 "${connection.fromNodeId}" 不存在输出端口 "${connection.fromPortId}"`,
      );
    }

    // 检查目标节点
    const targetDef = this.registry.getDefinition(
      this._findNodeType(connection.toNodeId),
    );
    if (!targetDef) {
      errors.push(`目标节点 "${connection.toNodeId}" 类型未注册`);
      return errors;
    }
    const targetPort = targetDef.inputs.find((p) => p.id === connection.toPortId);
    if (!targetPort) {
      errors.push(
        `节点 "${connection.toNodeId}" 不存在输入端口 "${connection.toPortId}"`,
      );
    }

    // 检查类型兼容
    if (sourcePort && targetPort) {
      if (!isDataTypeCompatible(sourcePort.type, targetPort.type)) {
        errors.push(
          `端口类型不兼容: "${connection.fromNodeId}.${connection.fromPortId}"(${dataTypeLabel(sourcePort.type)})  "${connection.toNodeId}.${connection.toPortId}"(${dataTypeLabel(targetPort.type)})`,
        );
      }
    }

    // 检查自连接
    if (connection.fromNodeId === connection.toNodeId) {
      errors.push(`禁止自连接: 节点 "${connection.fromNodeId}"`);
    }

    return errors;
  }

  /**
   * 校验整个工作流的连接集合
   */
  validateWorkflow(connections: Connection[]): { valid: Connection[]; errors: string[] } {
    const valid: Connection[] = [];
    const allErrors: string[] = [];

    for (const conn of connections) {
      const errors = this.validate(conn);
      if (errors.length === 0) {
        valid.push(conn);
      } else {
        allErrors.push(...errors.map((e) => `[${conn.id}] ${e}`));
      }
    }

    return { valid, errors: allErrors };
  }

  /**
   * 获取节点的所有入站连接
   */
  getIncoming(nodeId: string, connections: Connection[]): Connection[] {
    return connections.filter((c) => c.toNodeId === nodeId);
  }

  /**
   * 获取节点的所有出站连接
   */
  getOutgoing(nodeId: string, connections: Connection[]): Connection[] {
    return connections.filter((c) => c.fromNodeId === nodeId);
  }

  /**
   * 获取节点的下级节点列表
   */
  getNextNodes(nodeId: string, connections: Connection[]): string[] {
    const outgoing = this.getOutgoing(nodeId, connections);
    return [...new Set(outgoing.map((c) => c.toNodeId))];
  }

  /**
   * 获取节点的上游节点列表
   */
  getPrevNodes(nodeId: string, connections: Connection[]): string[] {
    const incoming = this.getIncoming(nodeId, connections);
    return [...new Set(incoming.map((c) => c.fromNodeId))];
  }

  /**
   * 内部方法：从节点实例 ID 推断其类型
   * （实际生产中应从 NodeInstance 映射中查找）
   */
  private _findNodeType(_nodeId: string): string {
    // 简化实现：返回空字符串，由调用方传入 NodeInstance
    return "";
  }

  /**
   * 带 NodeInstance 映射的版本
   */
  validateWithInstances(
    connection: Connection,
    nodeMap: Map<string, { nodeType: string }>,
  ): string[] {
    const errors: string[] = [];

    const sourceInst = nodeMap.get(connection.fromNodeId);
    const targetInst = nodeMap.get(connection.toNodeId);

    if (!sourceInst) {
      errors.push(`源节点 "${connection.fromNodeId}" 不存在`);
      return errors;
    }
    if (!targetInst) {
      errors.push(`目标节点 "${connection.toNodeId}" 不存在`);
      return errors;
    }

    const sourceDef = this.registry.getDefinition(sourceInst.nodeType);
    const targetDef = this.registry.getDefinition(targetInst.nodeType);

    if (!sourceDef) {
      errors.push(`源节点类型 "${sourceInst.nodeType}" 未注册`);
      return errors;
    }
    if (!targetDef) {
      errors.push(`目标节点类型 "${targetInst.nodeType}" 未注册`);
      return errors;
    }

    const sourcePort = sourceDef.outputs.find((p) => p.id === connection.fromPortId);
    const targetPort = targetDef.inputs.find((p) => p.id === connection.toPortId);

    if (!sourcePort) {
      errors.push(
        `节点 "${connection.fromNodeId}" 不存在输出端口 "${connection.fromPortId}"`,
      );
    }
    if (!targetPort) {
      errors.push(
        `节点 "${connection.toNodeId}" 不存在输入端口 "${connection.toPortId}"`,
      );
    }
    if (sourcePort && targetPort && !isDataTypeCompatible(sourcePort.type, targetPort.type)) {
      errors.push(
        `端口类型不兼容: ${dataTypeLabel(sourcePort.type)}  ${dataTypeLabel(targetPort.type)}`,
      );
    }
    if (connection.fromNodeId === connection.toNodeId) {
      errors.push(`禁止自连接: 节点 "${connection.fromNodeId}"`);
    }

    return errors;
  }
}
