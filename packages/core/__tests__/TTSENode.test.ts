/**
 * TTS 节点单元测试
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { TTSENode } from '../src/nodes/builtins/TTSENode.ts';
import { DataType } from '../src/types/data-types.ts';

/**
 * 真实语音合成依赖 Python edge-tts 与网络，本地/CI 默认跳过。
 * 需要验证时设置 PINXIANG_LIVE_TTS=1 再跑。
 */
const LIVE_TTS = process.env.PINXIANG_LIVE_TTS === '1';
const LIVE_ONLY = LIVE_TTS ? false : '需要 edge-tts 与网络，设置 PINXIANG_LIVE_TTS=1 开启';

describe('TTSENode', () => {
  let node: TTSENode;

  before(() => {
    node = new TTSENode('test-tts-001');
  });

  describe('DEFINITION', () => {
    it('应该有正确的 nodeId', () => {
      assert.equal(node.definition.nodeId, 'tts');
    });

    it('应该有文本和音色输入', () => {
      const inputIds = node.definition.inputs.map(i => i.id);
      assert.ok(inputIds.includes('text'), 'should have text input');
      assert.ok(inputIds.includes('voice'), 'should have voice input');
    });

    it('应该有音频、字幕和文本输出', () => {
      const outputIds = node.definition.outputs.map(o => o.id);
      assert.ok(outputIds.includes('audio'), 'should have audio output');
      assert.ok(outputIds.includes('subtitle'), 'should have subtitle output');
      assert.ok(outputIds.includes('text'), 'should have text output');
    });

    it('应该有音色参数选项', () => {
      const voiceParam = node.definition.params.find(p => p.key === 'voice');
      assert.ok(voiceParam, 'should have voice param');
      assert.ok(voiceParam.options.length >= 4, 'should have at least 4 voice options');
      const values = voiceParam.options.map((o: any) => o.value);
      assert.ok(values.some((v: string) => v.startsWith('zh-CN')), '应至少有一个中文音色');
      assert.ok(values.some((v: string) => v.startsWith('en-US')), '应至少有一个英文音色');
    });
  });

  describe('execute', () => {
    it('短文本应成功生成 TTS', { skip: LIVE_ONLY }, async () => {
      const ctx = {
        params: {
          voice: 'zh-CN-XiaoxiaoNeural',
          rate: '0%',
          volume: '0%',
          pitch: '0Hz',
          maxSegments: 50,
        },
        inputs: new Map<string, { value: unknown }>([
          ['text', { value: '测试文本，验证功能是否正常。' }],
        ]),
        context: {},
      };

      const result = await node.execute(ctx as any);

      assert.ok(result.has('audio'), 'should have audio output');
      assert.ok(result.has('subtitle'), 'should have subtitle output');
      assert.ok(result.has('text'), 'should have text output');

      const audioResult = result.get('audio')!;
      assert.ok(Array.isArray(audioResult.value), 'audio value should be array of paths');
      assert.ok(audioResult.value.length > 0, 'should have at least one audio segment');

      const subtitleResult = result.get('subtitle')!;
      const subtitleData = subtitleResult.value as any;
      assert.ok(subtitleData.segments.length > 0, 'should have subtitle segments');
      assert.equal(subtitleData.language, 'zh');
    });

    it('长文本应自动分段', { skip: LIVE_ONLY }, async () => {
      const longText = '第一段产品介绍。第二段功能说明。第三段价格优势。第四段购买建议。';

      const ctx = {
        params: {
          voice: 'zh-CN-XiaoxiaoNeural',
          rate: '0%',
          volume: '0%',
          pitch: '0Hz',
          maxSegments: 10,
        },
        inputs: new Map<string, { value: unknown }>([
          ['text', { value: longText }],
        ]),
        context: {},
      };

      const result = await node.execute(ctx as any);
      const audioResult = result.get('audio')!;
      const subtitleResult = result.get('subtitle')!;
      const subtitleData = subtitleResult.value as any;

      assert.ok(Array.isArray(audioResult.value), 'audio should be array');
      assert.equal(audioResult.value.length, subtitleData.segments.length, 'segments should match');
      assert.ok(audioResult.value.length >= 4, 'should have at least 4 segments');
    });

    it('空文本应抛出错误', async () => {
      const ctx = {
        params: {},
        inputs: new Map<string, { value: unknown }>([
          ['text', { value: '' }],
        ]),
        context: {},
      };

      await assert.rejects(
        node.execute(ctx as any),
        /TTS 节点需要文本输入/
      );
    });

    it('缺少文本输入应抛出错误', async () => {
      const ctx = {
        params: {},
        inputs: new Map<string, { value: unknown }>(),
        context: {},
      };

      await assert.rejects(
        node.execute(ctx as any),
        /TTS 节点需要文本输入/
      );
    });

    it('maxSegments 应限制分段数', { skip: LIVE_ONLY }, async () => {
      const longText = '第一段。第二段。第三段。第四段。第五段。第六段。';

      const ctx = {
        params: {
          voice: 'zh-CN-XiaoxiaoNeural',
          rate: '0%',
          volume: '0%',
          pitch: '0Hz',
          maxSegments: 3,
        },
        inputs: new Map<string, { value: unknown }>([
          ['text', { value: longText }],
        ]),
        context: {},
      };

      const result = await node.execute(ctx as any);
      const audioResult = result.get('audio')!;
      const subtitleResult = result.get('subtitle')!;
      const subtitleData = subtitleResult.value as any;

      assert.ok(subtitleData.segments.length <= 3, `should have at most 3 segments, got ${subtitleData.segments.length}`);
    });
  });
});
