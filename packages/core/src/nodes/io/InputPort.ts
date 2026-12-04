import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';

/**
 * 输入端口——收集上游节点传来的数据
 */
export class InputPort {
  readonly id: string;
  readonly name: string;
  readonly type: DataType;
  readonly optional: boolean;
  readonly description?: string;

  /** 当前缓存的结果（执行前填充） */
  private _value: NodeResult | null = null;

  constructor(
    id: string,
    name: string,
    type: DataType,
    options: { optional?: boolean; description?: string } = {},
  ) {
    this.id = id;
    this.name = name;
    this.type = type;
    this.optional = options.optional ?? false;
    this.description = options.description;
  }

  set(value: NodeResult): void {
    this._value = value;
  }

  get(): NodeResult | null {
    return this._value;
  }

  hasValue(): boolean {
    return this._value !== null;
  }

  /** 检查是否已就绪（有值或可选端口无值也算就绪） */
  isReady(): boolean {
    return this.hasValue() || this.optional;
  }

  reset(): void {
    this._value = null;
  }
}
