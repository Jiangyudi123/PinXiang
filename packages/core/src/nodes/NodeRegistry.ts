import type { NodeDefinition } from '../types/workflow-types.ts';
import { BaseNode } from './BaseNode.ts';

/**
 * 节点注册表
 * 管理所有可用的节点类型定义和构造函数
 */
export class NodeRegistry {
  private static instance: NodeRegistry | null = null;

  private definitions: Map<string, NodeDefinition> = new Map();
  private constructors: Map<string, new (instanceId: string) => BaseNode> = new Map();

  private constructor() {}

  /** 单例访问 */
  static getInstance(): NodeRegistry {
    if (!NodeRegistry.instance) {
      NodeRegistry.instance = new NodeRegistry();
    }
    return NodeRegistry.instance;
  }

  /** 注册节点定义（蓝图） */
  registerDefinition(definition: NodeDefinition): void {
    if (this.definitions.has(definition.nodeId)) {
      throw new Error(`Node definition "${definition.nodeId}" is already registered`);
    }
    this.definitions.set(definition.nodeId, definition);
  }

  /** 注册节点构造函数 */
  private _autoRegisterDefinition(Constructor: new (id: string) => any): void {
    const def = (Constructor as any).DEFINITION;
    if (def && !this.definitions.has(def.nodeId)) {
      this.definitions.set(def.nodeId, def);
    }
  }

  registerConstructor<T extends BaseNode>(
    nodeType: string,
    Constructor: new (instanceId: string) => T,
  ): void {
    if (this.constructors.has(nodeType)) return;
    this.constructors.set(nodeType, Constructor as new (instanceId: string) => BaseNode);
    this._autoRegisterDefinition(Constructor);

  }

  /** 获取节点定义 */
  getDefinition(nodeType: string): NodeDefinition | undefined {
    return this.definitions.get(nodeType);
  }

  /** 检查节点类型是否已注册 */
  hasDefinition(nodeType: string): boolean {
    return this.definitions.has(nodeType);
  }

  /** 创建节点实例 */
  createNode(nodeType: string, instanceId: string): BaseNode {
    const Constructor = this.constructors.get(nodeType);
    if (!Constructor) {
      throw new Error(`No constructor registered for node type "${nodeType}"`);
    }
    return new Constructor(instanceId);
  }

  /** 列出所有已注册的节点类型 */
  listTypes(): string[] {
    return Array.from(this.definitions.keys());
  }

  /** 列出所有节点定义 */
  listDefinitions(): NodeDefinition[] {
    return Array.from(this.definitions.values());
  }

  /** 按分类过滤 */
  getByCategory(category: string): NodeDefinition[] {
    return this.listDefinitions().filter((d) => d.category === category);
  }
}
