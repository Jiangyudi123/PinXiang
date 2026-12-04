import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';

/**
 * 输出端口——提供节点执行结果
 */
export class OutputPort {
  readonly id: string;
  readonly name: string;
  readonly type: DataType;
  readonly description?: string;

  constructor(
    id: string,
    name: string,
    type: DataType,
    options: { description?: string } = {},
  ) {
    this.id = id;
    this.name = name;
    this.type = type;
    this.description = options.description;
  }
}
