import type { Connection } from '../types/workflow-types.ts';

/**
 * DAG（有向无环图）循环检测工具
 */
export class DAGDetector {
  /**
   * 检测是否存在循环
   * @returns 如果存在循环，返回循环路径；否则返回 null
   */
  static detectCycle(nodes: string[], connections: Connection[]): string[] | null {
    // 构建邻接表
    const adj = new Map<string, string[]>();
    for (const node of nodes) {
      adj.set(node, []);
    }
    for (const conn of connections) {
      const targets = adj.get(conn.fromNodeId) ?? [];
      targets.push(conn.toNodeId);
      adj.set(conn.fromNodeId, targets);
    }

    // DFS 检测循环
    const WHITE = 0; // 未访问
    const GRAY = 1;  // 正在访问
    const BLACK = 2; // 已完成

    const color = new Map<string, number>();
    const parent = new Map<string, string | null>();
    for (const node of nodes) {
      color.set(node, WHITE);
      parent.set(node, null);
    }

    const cyclePath: string[] = [];

    const dfs = (node: string): boolean => {
      color.set(node, GRAY);

      const neighbors = adj.get(node) ?? [];
      for (const neighbor of neighbors) {
        if (color.get(neighbor) === GRAY) {
          // 发现循环，重建路径
          cyclePath.push(neighbor);
          let current = node;
          while (current !== neighbor) {
            cyclePath.push(current);
            current = parent.get(current)!;
          }
          cyclePath.reverse();
          return true;
        }
        if (color.get(neighbor) === WHITE) {
          parent.set(neighbor, node);
          if (dfs(neighbor)) return true;
        }
      }

      color.set(node, BLACK);
      return false;
    };

    for (const node of nodes) {
      if (color.get(node) === WHITE) {
        if (dfs(node)) {
          return cyclePath;
        }
      }
    }

    return null;
  }

  /**
   * 拓扑排序（Kahn 算法）
   * @returns 排序后的节点 ID 数组；如果存在循环则返回 null
   */
  static topologicalSort(
    nodes: string[],
    connections: Connection[],
  ): string[] | null {
    const inDegree = new Map<string, number>();
    const adj = new Map<string, string[]>();

    for (const node of nodes) {
      inDegree.set(node, 0);
      adj.set(node, []);
    }

    for (const conn of connections) {
      const targets = adj.get(conn.fromNodeId) ?? [];
      targets.push(conn.toNodeId);
      adj.set(conn.fromNodeId, targets);
      inDegree.set(conn.toNodeId, (inDegree.get(conn.toNodeId) ?? 0) + 1);
    }

    // 找所有入度为 0 的节点
    const queue: string[] = [];
    for (const [node, degree] of inDegree) {
      if (degree === 0) {
        queue.push(node);
      }
    }

    const result: string[] = [];
    while (queue.length > 0) {
      const current = queue.shift()!;
      result.push(current);

      const neighbors = adj.get(current) ?? [];
      for (const neighbor of neighbors) {
        const deg = inDegree.get(neighbor)! - 1;
        inDegree.set(neighbor, deg);
        if (deg === 0) {
          queue.push(neighbor);
        }
      }
    }

    // 如果结果不包含所有节点，说明有循环
    if (result.length !== nodes.length) {
      return null;
    }

    return result;
  }
}
