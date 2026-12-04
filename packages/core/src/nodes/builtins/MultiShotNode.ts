import { BaseNode } from '../BaseNode.ts';
import { DataType } from '../../types/data-types.ts';
import type { NodeResult } from '../../types/execution-types.ts';
import type { NodeDefinition } from '../../types/workflow-types.ts';
import type { NodeExecutionContext } from '../BaseNode.ts';
import { ProviderRegistry } from '../../providers/ProviderRegistry.ts';
import type { ProviderOptions } from '../../providers/types.ts';

/**
 * MultiShotNode — 多镜头批量生成节点
 * 一次提交 3-6 个镜头，各自独立 prompt，统一风格
 * 对标：Kling 3.0 Multi-Shot Mode、Kling 2.0 multi-prompt
 */
export class MultiShotNode extends BaseNode {
  static readonly DEFINITION: NodeDefinition = {
    nodeId: 'multi_shot',
    label: '多镜头批量生成',
    category: 'Video',
    inputs: [
      { id: 'shots', name: '镜头列表', type: DataType.JSON, description: 'JSON 数组：[{prompt, duration, cameraAngle}...]' },
      { id: 'style', name: '统一风格', type: DataType.TEXT, optional: true, description: '所有镜头共享的视觉风格描述' },
      { id: 'character_image', name: '角色参考图', type: DataType.IMAGE, optional: true },
      { id: 'params', name: '参数', type: DataType.PARAMS, optional: true },
    ],
    outputs: [
      { id: 'results', name: '所有视频URL', type: DataType.JSON, description: '数组：每个镜头对应的视频 URL' },
      { id: 'count', name: '镜头数', type: DataType.NUMBER },
      { id: 'status', name: '状态', type: DataType.TEXT },
    ],
    params: [
      { key: 'providerId', label: 'Provider', type: 'select', default: 'kling', options: [
        { label: 'Kling', value: 'kling' },
        { label: 'Seedance', value: 'seedance' },
        { label: 'Agnes', value: 'agnes' },
      ]},
      { key: 'modelId', label: '模型', type: 'string', default: 'kling-3.0' },
      { key: 'parallelism', label: '并行数', type: 'number', default: 2, description: '同时生成几个镜头（1=顺序）' },
      { key: 'aspectRatio', label: '画幅比', type: 'select', default: '16:9', options: [
        { label: '16:9 横屏', value: '16:9' },
        { label: '9:16 竖屏', value: '9:16' },
        { label: '1:1 方形', value: '1:1' },
      ]},
    ],
    icon: '',
    description: '一次提交多个镜头批量生成视频，统一风格，支持并行（对标 Kling 3.0 Multi-Shot）',
    version: 1,
  };

  constructor(instanceId: string) {
    super(instanceId, 'multi_shot', MultiShotNode.DEFINITION);
  }

  override async execute(ctx: NodeExecutionContext): Promise<Map<string, NodeResult>> {
    const shotsInput = ctx.inputs.get('shots');
    if (!shotsInput) throw new Error('MultiShotNode: missing shots input');

    const raw = shotsInput.value;
    let shots: Array<{ prompt: string; duration?: number; cameraAngle?: string }>;
    if (Array.isArray(raw)) {
      shots = raw as any;
    } else if (typeof raw === 'string') {
      try { shots = JSON.parse(raw); } catch { throw new Error('MultiShotNode: shots input must be JSON array'); }
    } else {
      throw new Error('MultiShotNode: shots input type error');
    }
    if (!Array.isArray(shots) || shots.length === 0) throw new Error('MultiShotNode: shots array is empty');

    const style = ctx.inputs.get('style') ? String(ctx.inputs.get('style')!.value) : '';
    const charImage = ctx.inputs.get('character_image') ? String(ctx.inputs.get('character_image')!.value) : undefined;
    const params = ctx.inputs.get('params') ? (ctx.inputs.get('params')!.value as Record<string, unknown>) : {};

    const providerId = String(params.providerId ?? this.params.providerId ?? 'kling');
    const modelId = String(params.modelId ?? this.params.modelId ?? 'kling-3.0');
    const parallelism = Math.max(1, Number(this.params.parallelism ?? 2));
    const aspectRatio = String(this.params.aspectRatio ?? '16:9');

    const reg = ProviderRegistry.getInstance();
    const provider = reg.get(providerId);
    if (!provider) throw new Error(`Provider "${providerId}" not registered`);

    const options: ProviderOptions = {};
    if (params.apiKey) options.apiKey = String(params.apiKey);
    if (params.apiUrl) options.apiEndpoint = String(params.apiUrl);

    // 并行分批提交
    const allResults: Array<{ shotIndex: number; prompt: string; url: string; taskId?: string; status: string }> = [];

    for (let i = 0; i < shots.length; i += parallelism) {
      const batch = shots.slice(i, i + parallelism);
      const batchPromises = batch.map(async (shot, j) => {
        const shotIdx = i + j;
        const fullPrompt = style
          ? `${style}。镜头${shotIdx + 1}：${shot.prompt}`
          : shot.prompt;

        try {
          const result = await provider.execute({
            prompt: fullPrompt,
            image: charImage ? { url: charImage, type: DataType.IMAGE } : undefined,
            params: {
              duration: shot.duration ?? 5,
              aspectRatio,
              cameraAngle: shot.cameraAngle,
              mode: 'multi_shot',
              shotIndex: shotIdx,
              totalShots: shots.length,
            },
            modelConfig: { modelId, provider: providerId, type: 'video' },
          }, options);

          if (result.taskId) {
            return { shotIndex: shotIdx, prompt: shot.prompt, url: '', taskId: result.taskId, status: 'queued' as const };
          }
          const url = String(result.result?.output?.value ?? result.result?.output ?? '');
          return { shotIndex: shotIdx, prompt: shot.prompt, url, status: 'success' as const };
        } catch (err) {
          return { shotIndex: shotIdx, prompt: shot.prompt, url: '', status: `error: ${err instanceof Error ? err.message : String(err)}` };
        }
      });

      const batchResults = await Promise.all(batchPromises);
      allResults.push(...batchResults);
    }

    allResults.sort((a, b) => a.shotIndex - b.shotIndex);
    const successCount = allResults.filter(r => r.status === 'success' || r.status === 'queued').length;

    const nr = new Map<string, NodeResult>();
    nr.set('results', {
      portId: 'results',
      type: DataType.JSON,
      value: allResults,
      metadata: { total: shots.length, success: successCount, provider: providerId },
    });
    nr.set('count', { portId: 'count', type: DataType.NUMBER, value: shots.length });
    nr.set('status', { portId: 'status', type: DataType.TEXT, value: successCount === shots.length ? 'all_success' : 'partial_success' });
    return nr;
  }
}
