import { InputPort } from './io/InputPort.ts';
import { OutputPort } from './io/OutputPort.ts';
import type { NodeDefinition, NodeInstance } from '../types/workflow-types.ts';
import type { NodeResult } from '../types/execution-types.ts';
import type { WorkflowContext } from '../types/workflow-context.ts';

/**
 * P3.2 节点内逐张进度上报参数（批量出图每出一张/失败一张调一次）
 */
export interface NodeProgressInfo {
  /** 已完成张数（含本次） */
  done: number;
  /** 总张数 */
  total: number;
  /** 本次完成的槽位号（0-based） */
  slot?: number;
  /** 本次槽位状态 */
  slotStatus?: 'ok' | 'failed';
  /** 本次槽位图 url（成功时） */
  slotUrl?: string;
}

/**
 * 节点执行上下文——传递给 execute() 方法
 */
export interface NodeExecutionContext {
  /** 节点实例参数 */
  params: Record<string, unknown>;
  /** 所有输入端口的值 */
  inputs: Map<string, NodeResult>;
  /** 工作流级别的全局上下文（可存放共享数据） */
  context: WorkflowContext;
  /**
   * P3.2: 节点内逐张进度上报回调（引擎注入）。
   * 批量出图节点每出一张/失败一张调一次，引擎转发到 EventBus（WS 广播 → UI 实时冒出）。
   * 同步调用、内部已 try/catch，节点可安全 await-free 使用。
   */
  emitProgress?: (info: NodeProgressInfo) => void;
}

/**
 * BaseNode 抽象类
 * 所有节点必须继承此类并实现 execute() 方法
 */
export abstract class BaseNode {
  /** 节点实例 ID */
  readonly instanceId: string;

  /** 节点类型标识 */
  readonly nodeType: string;

  /** 节点参数值（运行时配置） */
  params: Record<string, unknown> = {};

  /** 输入端口映射（id -> InputPort） */
  readonly inputs: Map<string, InputPort>;

  /** 输出端口映射（id -> OutputPort） */
  readonly outputs: Map<string, OutputPort>;

  /** 节点定义（蓝图） */
  readonly definition: NodeDefinition;

  constructor(instanceId: string, nodeType: string, definition: NodeDefinition) {
    this.instanceId = instanceId;
    this.nodeType = nodeType;
    this.definition = definition;

    this.inputs = new Map();
    this.outputs = new Map();

    for (const port of definition.inputs) {
      this.inputs.set(port.id, new InputPort(port.id, port.name, port.type, {
        optional: port.optional,
        description: port.description,
      }));
    }
    for (const port of definition.outputs) {
      this.outputs.set(port.id, new OutputPort(port.id, port.name, port.type, {
        description: port.description,
      }));
    }
  }

  /**
   * 从 Connection 传来的结果设置到对应输入端口
   */
  setInput(portId: string, result: NodeResult): void {
    const port = this.inputs.get(portId);
    if (!port) {
      throw new Error('Node: input port not found');
    }
    port.set(result);
  }

  /**
   * 获取指定输入端口的值
   */
  getInput(portId: string): NodeResult | null {
    return this.inputs.get(portId)?.get() ?? null;
  }

  /**
   * 检查所有必需输入是否就绪
   */
  areInputsReady(): boolean {
    for (const [id, port] of this.inputs) {
      if (!port.isReady()) {
        return false;
      }
    }
    return true;
  }

  /**
   * 核心执行方法——子类必须实现
   * @returns 输出端口 id -> NodeResult 的映射
   */
  abstract execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>>;

  /**
   * 重置节点状态（重新执行前调用）
   */
  reset(): void {
    for (const port of this.inputs.values()) {
      port.reset();
    }
  }

  /**
   * 从节点实例配置初始化参数
   */
  applyParams(params: Record<string, unknown>): void {
    this.params = { ...params };
  }
}
