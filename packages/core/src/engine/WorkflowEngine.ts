import { NodeRegistry } from '../nodes/NodeRegistry.ts';
import { DAGDetector } from '../connections/DAGDetector.ts';
import { ConnectionValidator } from '../connections/ConnectionValidator.ts';
import type {
  Workflow,
  NodeInstance,
  Connection as ConnectionDef,
} from '../types/workflow-types.ts';
import type {
  WorkflowExecutionState,
  NodeExecutionState,
  NodeResult,
} from '../types/execution-types.ts';
import { ExecutionStatus } from '../types/execution-types.ts';
import { BaseNode } from '../nodes/BaseNode.ts';
import { WorkflowContext } from '../types/workflow-context.ts';
import { EventBus } from './EventBus.ts';
import { HumanInputNode } from '../nodes/builtins/HumanInputNode.ts';
import { AgnesVideoNode } from '../nodes/builtins/AgnesVideoNode.ts';
import { AsyncTaskManager } from './AsyncTaskManager.ts';

/**
 * 工作流执行引擎 - 核心执行逻辑
 */
/**
 * 工作流执行选项
 */
export interface PartialExecuteOptions {
  /** 从指定节点开始执行 */
  startNodeId: string;
  /** 参数覆盖配置 */
  overrides?: Record<string, Record<string, unknown>>;
  /** 是否清除下游节点状态 */
  clearDownstream?: boolean;
}
export interface ExecutionResult {
  success: boolean;
  workflowState: WorkflowExecutionState;
  nodeResults: Map<string, Map<string, NodeResult>>;
  errors: string[];
}

/**
 * 工作流执行引擎
 * 核心职责：
 * 1. 验证工作流结构完整性
 * 2. 拓扑排序确定执行顺序
 * 3. 按顺序执行各节点
 * 4. 收集节点结果和错误
 * 5. 跟踪执行状态
 */
export class WorkflowEngine {
  private registry: NodeRegistry;
  private validator: ConnectionValidator;

  constructor(registry: NodeRegistry, private eventBus: EventBus = new EventBus()) {
    this.registry = registry;
    this.validator = new ConnectionValidator(registry);
  }
  /** 是否为异步暂停模式（用于视频等异步任务） */
  private _asyncPending = false;
  /** 异步任务管理器引用 */
  private _asyncTaskManager: AsyncTaskManager | null = null;
  /** 设置异步任务管理器 */
  setAsyncTaskManager(mgr: AsyncTaskManager): void {
    this._asyncTaskManager = mgr;
  }
  /**
   * 恢复暂停的工作流执行
   * 支持 HumanInput 用户输入和异步任务完成后的恢复
   */
  /**
   * 恢复暂停的工作流执行
   * 从 nodeIdsToResume 节点开始继续执行
   */
  async resume(workflow: Workflow, executionResult: ExecutionResult, nodeIdsToResume: string[]): Promise<ExecutionResult> {
    const result = executionResult;
    const ctxData = (result as any).workflowContext as WorkflowContext | undefined;
    const workflowContext = ctxData ?? new WorkflowContext(workflow.id, crypto.randomUUID());

    // 找到第一个要恢复的节点在拓扑排序中的位置
    const nodeIds = workflow.nodes.map((n) => n.nodeId);
    const executionOrder = DAGDetector.topologicalSort(nodeIds, workflow.connections);
    if (!executionOrder) return result;

    const startIdx = executionOrder.findIndex((id) => nodeIdsToResume.includes(id));
    if (startIdx < 0) return result;

    // 构建节点实例映射
    const instanceMap = this._buildNodeMap(workflow);

    // 从该节点开始执行剩余路径
    for (let i = startIdx; i < executionOrder.length; i++) {
      const nodeId = executionOrder[i];
      const state = result.workflowState.nodeIdStates.get(nodeId);

      // 只执行 PENDING 状态的节点
      if (state && state.status === ExecutionStatus.PENDING) {
        const nodeInstance = instanceMap.get(nodeId);
        if (!nodeInstance) continue;

        try {
          const inputMap = this._collectInputs(nodeId, workflow, result);
          const nodeCtx: any = {
            params: nodeInstance.params,
            inputs: inputMap,
            context: workflowContext,
          };
          if (this._asyncTaskManager) {
            nodeCtx.asyncTaskManager = this._asyncTaskManager;
          }
          // P3.2: 注入逐张进度上报回调（resume 路径）
          nodeCtx.emitProgress = (info: import('../nodes/BaseNode.ts').NodeProgressInfo) => {
            this.eventBus.emitNodeProgress({
              workflowId: workflow.id,
              taskId: workflowContext.taskId,
              nodeId,
              nodeType: instanceMap.get(nodeId)?.nodeType ?? '',
              status: 'running',
              done: info.done,
              total: info.total,
              slot: info.slot,
              slotStatus: info.slotStatus,
              slotUrl: info.slotUrl,
              timestamp: Date.now(),
            });
          };
          const nodeResults = await nodeInstance.execute(nodeCtx);

          for (const [portId, nodeResult] of nodeResults) {
            state.results.set(portId, nodeResult);
          }
          result.nodeResults.set(nodeId, new Map(nodeResults));
          state.status = ExecutionStatus.SUCCESS;
          state.completedAt = Date.now();
        } catch (err) {
          state.status = ExecutionStatus.ERROR;
          state.error = err instanceof Error ? err.message : String(err);
          result.errors.push(`Node "${nodeId}" resume failed: ${state.error}`);
          this._propagateError(nodeId, workflow, result);
          break;
        }
      }
    }

    result.workflowState.status = ExecutionStatus.SUCCESS;
    return result;
  }
  /**
   * 提交异步任务并暂停工作流执行
   */
  async pauseForAsyncTask(workflow: Workflow, executionResult: ExecutionResult, nodeId: string, remoteTaskId: string, providerId: string): Promise<void> {
    if (!this._asyncTaskManager) return;
    const task = this._asyncTaskManager.submit({
      executionId: (executionResult as unknown as Record<string, unknown>).executionId as string,
      workflowId: workflow.id,
      providerId,
      nodeId,
      submitParams: {},
      remoteTaskId,
    });
    this._asyncTaskManager.start(task.taskId);
    // Mark this node and downstream as paused
    const state = executionResult.workflowState.nodeIdStates.get(nodeId);
    if (state) state.status = ExecutionStatus.PENDING; // will be resumed by worker
    this._asyncPending = true;
  }
  /**
   * 执行工作流
   * @param workflow 工作流定义
   * @param overrides 可选的节点参数覆盖
   */
  async execute(
    workflow: Workflow,
    overrides?: Record<string, Record<string, unknown>>,
  ): Promise<ExecutionResult> {
    const result: ExecutionResult = {
      success: false,
      workflowState: this._initWorkflowState(workflow.id),
      nodeResults: new Map(),
      errors: [],
    };

    // 发射工作流开始事件
    this.eventBus.emitWorkflowStarted(workflow.id, result.workflowState.workflowId);

    // 1. 验证工作流结构
    const nodeMap = new Map(workflow.nodes.map((n) => [n.nodeId, { nodeType: n.nodeType }]));
    const connErrors: string[] = [];
    for (const conn of workflow.connections) {
      const errs = this.validator.validateWithInstances(conn, nodeMap);
      connErrors.push(...errs.map((e) => `[${conn.id}] ${e}`));
    }
    const validation = { valid: connErrors.length === 0, errors: connErrors };
    if (validation.errors.length > 0) {
      result.errors.push(...validation.errors);
      result.workflowState.status = ExecutionStatus.ERROR;
      result.workflowState.error = `工作流验证失败: ${validation.errors.join("; ")}`;
      return result;
    }

    // 2. 构建节点实例映射
    const instanceMap = this._buildNodeMap(workflow, overrides);

    // 3. 拓扑排序
    const nodeIds = workflow.nodes.map((n) => n.nodeId);
    const executionOrder = DAGDetector.topologicalSort(nodeIds, workflow.connections);

    if (!executionOrder) {
      const cycle = DAGDetector.detectCycle(nodeIds, workflow.connections);
      result.workflowState.status = ExecutionStatus.ERROR;
      result.workflowState.error = `工作流存在循环依赖: ${cycle?.join("  ") ?? "未知"}`;
      return result;
    }

    // 4. 初始化执行上下文
    const workflowContext = new WorkflowContext(workflow.id, crypto.randomUUID());
    // 执行日志
    const execLog: Array<{ ts: number; nodeId?: string; event: string; durationMs?: number }> = [];
    const logEvent = (nodeId: string | undefined, event: string, durationMs?: number) => {
      execLog.push({ ts: Date.now(), nodeId, event, durationMs });
      console.log('[WorkflowExec]', nodeId ? '[' + nodeId + ']' : '', event, durationMs !== undefined ? durationMs + 'ms' : '');
    };

    // 5. 按顺序执行各节点
    for (const nodeId of executionOrder) {
      const nodeInstance = instanceMap.get(nodeId);
      if (!nodeInstance) {
        result.errors.push(`节点 "${nodeId}" 未找到`);
        continue;
      }

      // 创建节点执行状态
      const execState: NodeExecutionState = {
        nodeId,
        results: new Map(),
        status: ExecutionStatus.RUNNING,
        startedAt: Date.now(),
        };
      result.workflowState.nodeIdStates.set(nodeId, execState);
      logEvent(nodeId, 'NODE_STARTED');
      this.eventBus.emitNodeStarted(
        workflow.id,
        workflowContext.taskId,
        nodeId,
        instanceMap.get(nodeId)?.nodeType ?? "",
      );

      try {
        // 准备节点输入
        const inputMap = this._collectInputs(nodeId, workflow, result);

        // 执行节点
        const nodeCtx: any = {
          params: nodeInstance.params,
          inputs: inputMap,
          context: workflowContext,
        };
        if (this._asyncTaskManager) {
          nodeCtx.asyncTaskManager = this._asyncTaskManager;
        }
        // P3.2: 注入逐张进度上报回调（引擎转发到 EventBus → WS 广播 → UI 实时冒出）
        nodeCtx.emitProgress = (info: import('../nodes/BaseNode.ts').NodeProgressInfo) => {
          this.eventBus.emitNodeProgress({
            workflowId: workflow.id,
            taskId: workflowContext.taskId,
            nodeId,
            nodeType: instanceMap.get(nodeId)?.nodeType ?? '',
            status: 'running',
            done: info.done,
            total: info.total,
            slot: info.slot,
            slotStatus: info.slotStatus,
            slotUrl: info.slotUrl,
            timestamp: Date.now(),
          });
        };
        const nodeResults = await nodeInstance.execute(nodeCtx);

        // 记录节点结果
        for (const [portId, nodeResult] of nodeResults) {
          execState.results.set(portId, nodeResult);
          result.nodeResults.set(nodeId, new Map(nodeResults));
        }

        execState.status = ExecutionStatus.SUCCESS;
        execState.completedAt = Date.now();
        const nodeDuration = execState.completedAt! - execState.startedAt!;
        logEvent(nodeId, 'NODE_COMPLETED', nodeDuration);
        this.eventBus.emitNodeCompleted(
          workflow.id,
          workflowContext.taskId,
          nodeId,
          instanceMap.get(nodeId)?.nodeType ?? "",
          execState.completedAt! - (execState.startedAt ?? 0),
        );
      } catch (err) {
        // 处理 HumanInputNode 暂停（用户输入等待）
        if (err instanceof Error && err.message === HumanInputNode.WORKFLOW_PAUSED) {
          const pauseInfo = (err as any).pauseInfo;
          execState.status = ExecutionStatus.PENDING;
          execState.error = "WORKFLOW_PAUSED: " + (pauseInfo?.description || "等待用户输入");
          result.workflowState.status = ExecutionStatus.PENDING;
          result.workflowState.error = JSON.stringify(pauseInfo || {});
          this.eventBus.emitWorkflowPaused(workflow.id, workflowContext.taskId, pauseInfo);
          (result as unknown as Record<string, unknown>).execLog = execLog;
          return result;
        }

        // 处理 AgnesVideoNode 异步暂停（async_poll 模式）
        if (err instanceof Error && err.message === AgnesVideoNode.ASYNC_PAUSED) {
          const pauseInfo = (err as any).pauseInfo;
          execState.status = ExecutionStatus.PENDING;
          execState.error = "ASYNC_PAUSED: " + (pauseInfo?.description || "等待异步任务完成");
          result.workflowState.status = ExecutionStatus.PENDING;
          result.workflowState.error = JSON.stringify(pauseInfo || {});
          this._asyncPending = true;
          this.eventBus.emitWorkflowPaused(workflow.id, workflowContext.taskId, pauseInfo);
          (result as unknown as Record<string, unknown>).execLog = execLog;
          (result as any).workflowContext = workflowContext;
          return result;
        }

        execState.status = ExecutionStatus.ERROR;
        this.eventBus.emitNodeError(
          workflow.id,
          workflowContext.taskId,
          nodeId,
          instanceMap.get(nodeId)?.nodeType ?? "",
          String(err),
        );
        execState.error = err instanceof Error ? err.message : String(err);
        logEvent(nodeId, 'NODE_ERROR');
        {
          // 报错给客户看：用节点自己的名字，别甩类名（如 ImageBgRemoveNode）
          const meta = (workflow.nodes || []).find((x: any) => x.nodeId === nodeId) as any;
          const friendly = meta?.params?.name || meta?.nodeType || nodeId;
          const cleanErr = String(execState.error || "").replace(/^[A-Za-z_$][\w$]*Node:\s*/, "");
          result.errors.push(`节点「${friendly}」执行失败：${cleanErr}`);
        }

        // 标记工作流为错误状态并传播错误
        result.workflowState.status = ExecutionStatus.ERROR;
        result.workflowState.error = execState.error;
        this._propagateError(nodeId, workflow, result);
        break;
      }
    }

    // 6. 完成
    // 仅在未发生节点错误/暂停时才标记成功——避免把节点失败（如 provider 缺 key 报错）
    // 误标为 success（此前会在 catch 里 break 后仍无条件置 SUCCESS，导致"选 GPT 缺 key
    // 时节点失败但工作流显示成功"的假成功）。
    const abortedByError = result.workflowState.status === ExecutionStatus.ERROR;
    if (!abortedByError) {
      result.workflowState.status = ExecutionStatus.SUCCESS;
      result.workflowState.completedAt = Date.now();
      result.success = true;
      const durationMs = result.workflowState.completedAt - result.workflowState.startedAt;
      logEvent(undefined, 'WORKFLOW_COMPLETED', durationMs);
      this.eventBus.emitWorkflowFinished(workflow.id, workflowContext.taskId, true, durationMs);
    } else {
      result.success = false;
      this.eventBus.emitWorkflowFinished(workflow.id, workflowContext.taskId, false, Date.now() - result.workflowState.startedAt);
    }

    (result as unknown as Record<string, unknown>).execLog = execLog;
    (result as any).workflowContext = workflowContext;
    return result;
  }

  /**
   * 从指定节点开始部分执行
   * 保留已执行节点的结果，只执行从目标节点开始的后续路径
   */
  async partialExecute(
    workflow: Workflow,
    previousResult: ExecutionResult,
    options: PartialExecuteOptions,
    context?: WorkflowContext,
  ): Promise<ExecutionResult> {
    const result: ExecutionResult = {
      success: false,
      workflowState: this._initWorkflowState(workflow.id),
      nodeResults: new Map(),
      errors: [],
    };
    const startIdx = workflow.nodes.findIndex((n) => n.nodeId === options.startNodeId);
    if (startIdx < 0) {
      result.errors.push(`节点 "${options.startNodeId}" 不存在`);
      result.workflowState.status = ExecutionStatus.ERROR;
      return result;
    }
    if (options.clearDownstream !== false) {
      for (let i = startIdx; i < workflow.nodes.length; i++) {
        const nodeId = workflow.nodes[i].nodeId;
        result.nodeResults.delete(nodeId);
        result.workflowState.nodeIdStates.delete(nodeId);
      }
    }
    const instanceMap = this._buildNodeMap(workflow, options.overrides);
    for (let i = 0; i < startIdx; i++) {
      const nodeId = workflow.nodes[i].nodeId;
      const prevResults = previousResult.nodeResults.get(nodeId);
      if (prevResults) result.nodeResults.set(nodeId, prevResults);
      const prevState = previousResult.workflowState.nodeIdStates.get(nodeId);
      if (prevState) result.workflowState.nodeIdStates.set(nodeId, prevState);
    }
    // Try to get workflowContext from: 1) explicit param, 2) previous result, 3) create minimal
    const ctxFromResult = (previousResult as any).workflowContext as WorkflowContext | undefined;
    const workflowContext = ctxFromResult ?? new WorkflowContext(workflow.id, crypto.randomUUID());
    if (!workflowContext) {
      result.errors.push('缺少 WorkflowContext 无法继续执行');
      result.workflowState.status = ExecutionStatus.ERROR;
      return result;
    }
    const nodeIds = workflow.nodes.map((n) => n.nodeId);
    const executionOrder = DAGDetector.topologicalSort(nodeIds, workflow.connections);
    if (!executionOrder) {
      result.errors.push('工作流存在循环依赖无法执行');
      result.workflowState.status = ExecutionStatus.ERROR;
      return result;
    }
    const execStartIndex = executionOrder.findIndex((id) => id === options.startNodeId);
    if (execStartIndex < 0) {
      result.errors.push(`节点 "${options.startNodeId}" 不在执行顺序中`);
      result.workflowState.status = ExecutionStatus.ERROR;
      return result;
    }
    const execOrder = executionOrder.slice(execStartIndex);
    const execLog: Array<{ ts: number; event: string; nodeId?: string; durationMs?: number }> = [];
    const logEvent = (nodeId: string | undefined, event: string, durationMs?: number) => {
      execLog.push({ ts: Date.now(), event, nodeId, durationMs });
    };
    logEvent(undefined, 'PARTIAL_EXECUTE_STARTED', undefined);
    this.eventBus.emitWorkflowStarted(workflow.id, workflowContext.workflowId);
    for (const nodeId of execOrder) {
      const execState: NodeExecutionState = {
        nodeId, results: new Map(),
        status: ExecutionStatus.RUNNING,
        startedAt: Date.now(),
        };
      result.workflowState.nodeIdStates.set(nodeId, execState);
      const nodeInstance = instanceMap.get(nodeId);
      if (!nodeInstance) {
        execState.status = ExecutionStatus.ERROR;
        execState.error = '节点实例不存在';
        result.errors.push(`节点 "${nodeId}" 实例不存在`);
        continue;
      }
      try {
        const inputs = this._collectInputs(nodeId, workflow, result);
        const nodeCtx: any = {
          params: nodeInstance.params,
          inputs,
          context: workflowContext,
        };
        // P3.2: 注入逐张进度上报回调（partialExecute 路径，单张重试也会逐张冒出）
        nodeCtx.emitProgress = (info: import('../nodes/BaseNode.ts').NodeProgressInfo) => {
          this.eventBus.emitNodeProgress({
            workflowId: workflow.id,
            taskId: workflowContext.taskId,
            nodeId,
            nodeType: instanceMap.get(nodeId)?.nodeType ?? '',
            status: 'running',
            done: info.done,
            total: info.total,
            slot: info.slot,
            slotStatus: info.slotStatus,
            slotUrl: info.slotUrl,
            timestamp: Date.now(),
          });
        };
        const nodeResults = await nodeInstance.execute(nodeCtx);
        const durationMs = Date.now() - (execState.startedAt ?? Date.now());
        execState.status = ExecutionStatus.SUCCESS;
        execState.completedAt = Date.now();
        result.nodeResults.set(nodeId, nodeResults);
        logEvent(nodeId, 'NODE_COMPLETED', durationMs);
        this.eventBus.emitNodeCompleted(workflowContext.workflowId, workflowContext.taskId, nodeId, nodeId, durationMs);
      } catch (err) {
        const durationMs = Date.now() - (execState.startedAt ?? 0);
        execState.status = ExecutionStatus.ERROR;
        execState.error = err instanceof Error ? err.message : String(err);
        execState.completedAt = Date.now();
        {
          // 报错给客户看：用节点自己的名字，别甩类名（如 ImageBgRemoveNode）
          const meta = (workflow.nodes || []).find((x: any) => x.nodeId === nodeId) as any;
          const friendly = meta?.params?.name || meta?.nodeType || nodeId;
          const cleanErr = String(execState.error || "").replace(/^[A-Za-z_$][\w$]*Node:\s*/, "");
          result.errors.push(`节点「${friendly}」执行失败：${cleanErr}`);
        }
        logEvent(nodeId, 'NODE_ERROR', durationMs);
        this.eventBus.emitNodeError(workflowContext.workflowId, workflowContext.taskId, nodeId, nodeInstance.nodeType, String(err), durationMs);
        this._propagateError(nodeId, workflow, result);
        break;
      }
    }
    result.workflowState.status = ExecutionStatus.SUCCESS;
    result.workflowState.completedAt = Date.now();
    result.success = true;
    const durationMs = result.workflowState.completedAt - result.workflowState.startedAt;
    logEvent(undefined, 'PARTIAL_EXECUTE_COMPLETED', durationMs);
    (result as any).workflowContext = workflowContext;
    this.eventBus.emitWorkflowFinished(workflow.id, workflowContext.taskId, true, durationMs);
    (result as unknown as Record<string, unknown>).execLog = execLog;
    return result;
  }
  /**
   * 验证工作流结构合法性（带节点类型信息）
   */
  validate(workflow: Workflow): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // 校验连接（带节点类型信息）
    const nodeMap = new Map(workflow.nodes.map((n) => [n.nodeId, { nodeType: n.nodeType }]));
    for (const conn of workflow.connections) {
      const errs = this.validator.validateWithInstances(conn, nodeMap);
      errors.push(...errs.map((e) => `[${conn.id}] ${e}`));
    }

    // 循环检测
    const nodeIds = workflow.nodes.map((n) => n.nodeId);
    const cycle = DAGDetector.detectCycle(nodeIds, workflow.connections);
    if (cycle) {
      errors.push(`工作流存在循环依赖: ${cycle.join('  ')}`);
    }

    // 起始节点（入度为 0 的节点）
    const startNodes = nodeIds.filter(
      (id) => this.validator.getPrevNodes(id, workflow.connections).length === 0,
    );
    if (startNodes.length === 0) {
      errors.push('工作流没有开始节点（入度为 0 的节点）');
    }

    // 结束节点（出度为 0 的节点）
    const endNodes = nodeIds.filter(
      (id) => this.validator.getOutgoing(id, workflow.connections).length === 0,
    );
    if (endNodes.length === 0) {
      errors.push('工作流没有结束节点（出度为 0 的节点）');
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * 获取节点执行顺序（拓扑排序）
   */
  getExecutionOrder(workflow: Workflow): string[] | null {
    const nodeIds = workflow.nodes.map((n) => n.nodeId);
    return DAGDetector.topologicalSort(nodeIds, workflow.connections);
  }

  // ========== 私有方法 ==========

  /**
   * 验证工作流结构完整性和连通性
   * 检查节点连线、循环依赖和起始节点
   */
  validateWithNodes(
    workflow: Workflow,
    nodeMap: Map<string, { nodeType: string }>,
  ): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // 验证连线
    for (const conn of workflow.connections) {
      const err = this.validator.validateWithInstances(conn, nodeMap);
      errors.push(...err);
    }

    // 循环检测
    const nodeIds = workflow.nodes.map((n) => n.nodeId);
    const cycle = DAGDetector.detectCycle(nodeIds, workflow.connections);
    if (cycle) {
      errors.push(`工作流存在循环依赖: ${cycle.join("  ")}`);
    }

    // 起始节点检查
    const startNodes = nodeIds.filter(
      (id) => this.validator.getPrevNodes(id, workflow.connections).length === 0,
    );
    if (startNodes.length === 0) {
      errors.push("工作流没有起始节点");
    }

    return { valid: errors.length === 0, errors };
  }

  private _initWorkflowState(workflowId: string): WorkflowExecutionState {
    return {
      workflowId,
      status: ExecutionStatus.PENDING,
      nodeIdStates: new Map(),
      startedAt: Date.now(),
    };
  }

  private _buildNodeMap(
    workflow: Workflow,
    overrides?: Record<string, Record<string, unknown>>,
  ): Map<string, BaseNode> {
    const nodeMap = new Map<string, BaseNode>();

    for (const nodeInst of workflow.nodes) {
      const node = this.registry.createNode(nodeInst.nodeType, nodeInst.nodeId);
      // 先设节点自身参数，再合并覆盖（overrides 只补充/覆盖指定 key，不冲掉 providerId 等已有参数）
      const baseParams = nodeInst.params || {};
      if (overrides?.[nodeInst.nodeId]) {
        node.applyParams({ ...baseParams, ...overrides[nodeInst.nodeId] });
      } else {
        node.applyParams(baseParams);
      }

      nodeMap.set(nodeInst.nodeId, node);
    }

    return nodeMap;
  }

  private _collectInputs(
    nodeId: string,
    workflow: Workflow,
    result: ExecutionResult,
  ): Map<string, NodeResult> {
    const inputMap = new Map<string, NodeResult>();
    const incoming = this.validator.getIncoming(nodeId, workflow.connections);

    for (const conn of incoming) {
      const sourceResults = result.nodeResults.get(conn.fromNodeId);
      if (sourceResults) {
        const sourceResult = sourceResults.get(conn.fromPortId);
        if (sourceResult) {
          inputMap.set(conn.toPortId, sourceResult);
        }
      }
    }

    return inputMap;
  }

  private _propagateError(
    failedNodeId: string,
    workflow: Workflow,
    result: ExecutionResult,
  ): void {
    // BFS 传播下游 error 状态
    const visited = new Set<string>();
    const queue: string[] = [failedNodeId];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;
      visited.add(current);

      const downstream = this.validator.getNextNodes(current, workflow.connections);
      for (const downId of downstream) {
        const state = result.workflowState.nodeIdStates.get(downId);
        if (state && state.status === ExecutionStatus.PENDING) {
          state.status = ExecutionStatus.ERROR;
          state.error = `上游节点 "${current}" 执行失败，下游节点被跳过`;
          queue.push(downId);
        }
      }
    }
  }
}

