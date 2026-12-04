import type { BaseNode } from '../nodes/BaseNode.ts';
import { NodeRegistry } from '../nodes/NodeRegistry.ts';
import { ProviderRegistry } from '../providers/ProviderRegistry.ts';
import { ModelRegistry } from '../models/ModelRegistry.ts';
import type { NodeDefinition } from '../types/workflow-types.ts';

/**
 * 插件定义
 * 
 * 插件是独立的功能包，可通过注册扩展节点系统。
 * 未来新增 TTS/OCR/Agent/数字人 等功能只需编写独立插件包。
 */
export interface PluginDefinition {
  /** 插件唯一标识 */
  id: string;
  /** 插件名称 */
  name: string;
  /** 插件版本 */
  version: string;
  /** 插件描述 */
  description?: string;
  /** 作者 */
  author?: string;
  /** 插件初始化函数 */
  install: (context: PluginContext) => void | Promise<void>;
}

/**
 * 插件上下文 — 注入给插件的注册工具
 */
export interface PluginContext {
  /** 节点注册表 */
  nodes: NodeRegistry;
  /** Provider 注册表 */
  providers: ProviderRegistry;
  /** 模型注册表 */
  models: ModelRegistry;
  /**
   * 注册节点
   * @param nodeConstructor 节点构造函数（必须包含 static DEFINITION）
   */
  registerNode<T extends BaseNode>(nodeConstructor: new (instanceId: string) => T): void;
  /**
   * 注册节点定义和构造函数
   */
  registerNodeWithDefinition(definition: NodeDefinition, Constructor: new (instanceId: string) => BaseNode): void;
  /**
   * 获取已注册的节点
   */
  getNodeConstructor(nodeType: string): new (instanceId: string) => BaseNode | undefined;
}

/**
 * 插件注册表
 * 
 * 集中管理所有已安装插件，插件可动态加载/卸载。
 */
export class PluginRegistry {
  private static instance: PluginRegistry | null = null;

  private plugins: Map<string, PluginDefinition> = new Map();
  private installedNodes: Map<string, new (instanceId: string) => BaseNode> = new Map();
  private installedProviders: Map<string, unknown> = new Map();
  private installedModels: Map<string, unknown> = new Map();

  private constructor() {}

  static getInstance(): PluginRegistry {
    if (!PluginRegistry.instance) {
      PluginRegistry.instance = new PluginRegistry();
    }
    return PluginRegistry.instance;
  }

  /**
   * 安装插件
   */
  async install(plugin: PluginDefinition): Promise<void> {
    if (this.plugins.has(plugin.id)) {
      throw new Error(`Plugin "${plugin.id}" is already installed`);
    }

    const context: PluginContext = {
      nodes: NodeRegistry.getInstance(),
      providers: ProviderRegistry.getInstance(),
      models: ModelRegistry.getInstance(),
      registerNode: (Constructor) => {
        // Constructor 必须有 static DEFINITION
        const def = (Constructor as any).DEFINITION as NodeDefinition;
        if (def) {
          NodeRegistry.getInstance().registerDefinition(def);
          NodeRegistry.getInstance().registerConstructor(def.nodeId, Constructor as any);
        }
        this.installedNodes.set(def?.nodeId ?? Constructor.name, Constructor as any);
      },
      registerNodeWithDefinition: (definition, Constructor) => {
        NodeRegistry.getInstance().registerDefinition(definition);
        NodeRegistry.getInstance().registerConstructor(definition.nodeId, Constructor as any);
        this.installedNodes.set(definition.nodeId, Constructor as any);
      },
      getNodeConstructor: (nodeType: string): new (instanceId: string) => BaseNode | undefined => {
        const ctor = this.installedNodes.get(nodeType);
        if (ctor) return ctor as new (instanceId: string) => BaseNode;
        const def = NodeRegistry.getInstance().getDefinition(nodeType);
        return (def?.constructor as any) ?? undefined;
      },
    };

    await plugin.install(context);
    this.plugins.set(plugin.id, plugin);
  }

  /**
   * 卸载插件
   */
  uninstall(pluginId: string): void {
    this.plugins.delete(pluginId);
    // 注意：已注册的节点/Provider 不自动注销（避免影响正在执行的工作流）
  }

  /**
   * 获取已安装的插件列表
   */
  list(): PluginDefinition[] {
    return Array.from(this.plugins.values());
  }

  /**
   * 检查插件是否已安装
   */
  has(pluginId: string): boolean {
    return this.plugins.has(pluginId);
  }
}
