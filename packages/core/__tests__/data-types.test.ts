import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { DataType, isDataTypeCompatible, dataTypeLabel } from '../src/types/data-types.ts';

describe('DataType 枚举', () => {
  it('应包含所有预期类型', () => {
    assert.strictEqual(DataType.TEXT, 'text');
    assert.strictEqual(DataType.IMAGE, 'image');
    assert.strictEqual(DataType.VIDEO, 'video');
    assert.strictEqual(DataType.PROMPT, 'prompt');
    assert.strictEqual(DataType.PARAMS, 'params');
    assert.strictEqual(DataType.MODEL_CONFIG, 'model_config');
    assert.strictEqual(DataType.JSON, 'json');
    assert.strictEqual(DataType.FILE, 'file');
    assert.strictEqual(DataType.TASK_ID, 'task_id');
    assert.strictEqual(DataType.RESULT, 'result');
  });
});

describe('isDataTypeCompatible', () => {
  it('相同类型应兼容', () => {
    assert.strictEqual(isDataTypeCompatible(DataType.TEXT, DataType.TEXT), true);
    assert.strictEqual(isDataTypeCompatible(DataType.IMAGE, DataType.IMAGE), true);
  });

  it('PROMPT  TEXT 应兼容', () => {
    assert.strictEqual(isDataTypeCompatible(DataType.PROMPT, DataType.TEXT), true);
  });

  it('MODEL_CONFIG  PARAMS 应兼容', () => {
    assert.strictEqual(isDataTypeCompatible(DataType.MODEL_CONFIG, DataType.PARAMS), true);
  });

  it('任意类型  RESULT 应兼容', () => {
    assert.strictEqual(isDataTypeCompatible(DataType.TEXT, DataType.RESULT), true);
    assert.strictEqual(isDataTypeCompatible(DataType.IMAGE, DataType.RESULT), true);
  });

  it('RESULT  任意类型 应兼容', () => {
    assert.strictEqual(isDataTypeCompatible(DataType.RESULT, DataType.TEXT), true);
    assert.strictEqual(isDataTypeCompatible(DataType.RESULT, DataType.IMAGE), true);
  });

  it('TEXT  IMAGE 应兼容（文本即图片 URL，运行时按地址读取）', () => {
    assert.strictEqual(isDataTypeCompatible(DataType.TEXT, DataType.IMAGE), true);
  });

  it('不兼容的类型应返回 false', () => {
    // 图片/视频等媒体类型不能反向写回纯文本端口
    assert.strictEqual(isDataTypeCompatible(DataType.IMAGE, DataType.TEXT), false);
    assert.strictEqual(isDataTypeCompatible(DataType.VIDEO, DataType.TEXT), false);
    // 数字不能直接驱动视频端口
    assert.strictEqual(isDataTypeCompatible(DataType.NUMBER, DataType.VIDEO), false);
  });
});

describe('dataTypeLabel', () => {
  it('应返回正确的中文标签', () => {
    assert.strictEqual(dataTypeLabel(DataType.TEXT), '文本');
    assert.strictEqual(dataTypeLabel(DataType.IMAGE), '图片');
    assert.strictEqual(dataTypeLabel(DataType.PROMPT), 'Prompt');
    assert.strictEqual(dataTypeLabel(DataType.RESULT), '结果');
  });
});
