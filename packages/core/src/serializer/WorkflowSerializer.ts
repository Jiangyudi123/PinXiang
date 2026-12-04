import type { Workflow } from '../types/workflow-types.ts';
import { CURRENT_SCHEMA_VERSION } from '../types/workflow-types.ts';

/**
 * 工作流序列化器
 * 负责 Workflow  JSON 的相互转换
 */
export class WorkflowSerializer {
  /**
   * 将工作流序列化为 JSON 对象
   */
  static serialize(workflow: Workflow): Record<string, unknown> {
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      createdAt: workflow.createdAt,
      updatedAt: workflow.updatedAt,
      nodes: workflow.nodes.map((node) => ({
        nodeId: node.nodeId,
        nodeType: node.nodeType,
        x: node.x,
        y: node.y,
        params: node.params,
      })),
      connections: workflow.connections.map((conn) => ({
        id: conn.id,
        fromNodeId: conn.fromNodeId,
        fromPortId: conn.fromPortId,
        toNodeId: conn.toNodeId,
        toPortId: conn.toPortId,
      })),
    };
  }

  /**
   * 将 JSON 反序列化为 Workflow
   */
  static deserialize(data: Record<string, unknown>): Workflow {
    const schemaVersion = data.schemaVersion as number | undefined;
    if (schemaVersion !== undefined && schemaVersion > CURRENT_SCHEMA_VERSION) {
      throw new Error(
        `不支持的 schema 版本: ${schemaVersion}，当前最高支持 ${CURRENT_SCHEMA_VERSION}`,
      );
    }

    return {
      id: String(data.id ?? crypto.randomUUID()),
      name: String(data.name ?? "未命名工作流"),
      description: data.description ? String(data.description) : undefined,
      version: schemaVersion ?? CURRENT_SCHEMA_VERSION,
      createdAt: Number(data.createdAt ?? Date.now()),
      updatedAt: Number(data.updatedAt ?? Date.now()),
      nodes: (data.nodes as Array<Record<string, unknown>> ?? []).map(
        (n) => ({
          nodeId: String(n.nodeId ?? crypto.randomUUID()),
          nodeType: String(n.nodeType ?? "start"),
          x: Number(n.x ?? 0),
          y: Number(n.y ?? 0),
          params: (n.params as Record<string, unknown>) ?? {},
        }),
      ),
      connections: (data.connections as Array<Record<string, unknown>> ?? []).map(
        (c) => ({
          id: String(c.id ?? crypto.randomUUID()),
          fromNodeId: String(c.fromNodeId ?? ""),
          fromPortId: String(c.fromPortId ?? ""),
          toNodeId: String(c.toNodeId ?? ""),
          toPortId: String(c.toPortId ?? ""),
        }),
      ),
    };
  }

  /**
   * 序列化为 JSON 字符串
   */
  static toJSON(workflow: Workflow): string {
    return JSON.stringify(this.serialize(workflow), null, 2);
  }

  /**
   * 从 JSON 字符串反序列化
   */
  static fromJSON(json: string): Workflow {
    return this.deserialize(JSON.parse(json) as Record<string, unknown>);
  }

  /**
   * 深拷贝工作流
   */
  static clone(workflow: Workflow): Workflow {
    return this.deserialize(this.serialize(workflow));
  }
}
