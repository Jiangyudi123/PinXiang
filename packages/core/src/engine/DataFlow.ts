import type { Connection } from '../types/workflow-types.ts';
import type { NodeResult } from '../types/execution-types.ts';

/**
 * 数据流管理器
 * 在工作流执行期间管理节点间的数据传递
 */
export class DataFlowManager {
  /** 节点 ID  (端口 ID  NodeResult) */
  private nodeResults: Map<string, Map<string, NodeResult>> = new Map();

  /** 连接 ID  传递的数据 */
  private connectionValues: Map<string, NodeResult> = new Map();

  /**
   * 记录节点执行结果
   */
  recordResult(nodeId: string, results: Map<string, NodeResult>): void {
    this.nodeResults.set(nodeId, new Map(results));
  }

  /**
   * 获取节点的所有输出结果
   */
  getNodeResults(nodeId: string): Map<string, NodeResult> | undefined {
    return this.nodeResults.get(nodeId);
  }

  /**
   * 获取节点指定端口的结果
   */
  getNodeOutput(nodeId: string, portId: string): NodeResult | undefined {
    return this.nodeResults.get(nodeId)?.get(portId);
  }

  /**
   * 根据连接收集目标节点的输入数据
   */
  collectInputs(nodeId: string, connections: Connection[]): Map<string, NodeResult> {
    const inputs = new Map<string, NodeResult>();

    const incoming = connections.filter((c) => c.toNodeId === nodeId);
    for (const conn of incoming) {
      const result = this.getNodeOutput(conn.fromNodeId, conn.fromPortId);
      if (result) {
        inputs.set(conn.toPortId, result);
      }
    }

    return inputs;
  }

  /**
   * 获取已完成的节点列表
   */
  getCompletedNodes(): string[] {
    return Array.from(this.nodeResults.keys());
  }

  /**
   * 重置所有数据
   */
  reset(): void {
    this.nodeResults.clear();
    this.connectionValues.clear();
  }

  /**
   * 序列化当前状态（用于保存执行快照）
   */
  serialize(): {
    nodeResults: Array<{ nodeId: string; results: Array<[string, NodeResult]> }>;
  } {
    return {
      nodeResults: Array.from(this.nodeResults.entries()).map(
        ([nodeId, results]) => ({
          nodeId,
          results: Array.from(results.entries()),
        }),
      ),
    };
  }

  /**
   * 从快照恢复状态
   */
  deserialize(data: {
    nodeResults: Array<{ nodeId: string; results: Array<[string, NodeResult]> }>;
  }): void {
    this.nodeResults.clear();
    for (const entry of data.nodeResults) {
      this.nodeResults.set(
        entry.nodeId,
        new Map(entry.results as [string, NodeResult][]),
      );
    }
  }
}
