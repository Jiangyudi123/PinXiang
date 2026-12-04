import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';

/**
 * SubWorkflowNode — 子工作流节点
 * 把工作流片段封装成可复用节点，主流程里像调用函数一样调用
 * 对标：n8n sub-workflows
 */
export class SubWorkflowNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'sub_workflow',
    label: '子工作流',
    category: 'Control',
    inputs: [
      { id: 'inputs', name: '输入数据', type: DataType.JSON, optional: true },
    ],
    outputs: [
      { id: 'outputs', name: '输出数据', type: DataType.JSON },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'workflowId', label: '子工作流 ID', type: 'string', default: '', description: '要执行的工作流 UUID' },
      { key: 'inputsMap', label: '输入映射', type: 'textarea', default: '{}', description: '{sourceNode:targetNode} 映射' },
      { key: 'timeoutMs', label: '超时', type: 'number', default: 300000 },
    ],
    icon: '',
    description: '执行嵌套工作流（对标 n8n sub-workflow）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'sub_workflow', SubWorkflowNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const workflowId = String(this.params.workflowId ?? '');
    const inputsMap = this.params.inputsMap ? JSON.parse(String(this.params.inputsMap)) : {};
    const timeout = Number(this.params.timeoutMs ?? 300000);

    if (!workflowId) throw new Error('SubWorkflowNode: workflowId is required');

    // 子工作流执行由上层调用者通过 HTTP API 执行
    // 这里返回占位结果，实际执行通过 /api/workflows/{id}/run
    const result = {
      workflowId,
      inputsMap,
      note: '子工作流将由 HTTP API 执行',
      status: 'configured' as string,
    };

    const nr = new Map<string, NodeResult>();
    nr.set('outputs', { portId: 'outputs', type: DataType.JSON, value: result });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: 'configured' });
    return nr;
  }
}
