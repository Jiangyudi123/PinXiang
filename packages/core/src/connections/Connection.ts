import type { Connection as ConnectionDef } from '../types/workflow-types.ts';

/**
 * Connection 封装类
 * 提供连接的合法性校验和查询能力
 */
export class WorkflowConnection {
  readonly id: string;
  readonly fromNodeId: string;
  readonly fromPortId: string;
  readonly toNodeId: string;
  readonly toPortId: string;

  constructor(data: ConnectionDef) {
    this.id = data.id;
    this.fromNodeId = data.fromNodeId;
    this.fromPortId = data.fromPortId;
    this.toNodeId = data.toNodeId;
    this.toPortId = data.toPortId;
  }

  /** 源节点 ID */
  source(): string {
    return this.fromNodeId;
  }

  /** 目标节点 ID */
  target(): string {
    return this.toNodeId;
  }

  /** 判断是否为自连接 */
  isSelfLoop(): boolean {
    return this.fromNodeId === this.toNodeId;
  }

  equals(other: WorkflowConnection): boolean {
    return (
      this.id === other.id &&
      this.fromNodeId === other.fromNodeId &&
      this.fromPortId === other.fromPortId &&
      this.toNodeId === other.toNodeId &&
      this.toPortId === other.toPortId
    );
  }
}
