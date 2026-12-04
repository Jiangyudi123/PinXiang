/**
 * 模型配置验证测试
 * 验证所有新添加的模型是否正确注册
 */
import { describe, test } from 'node:test';
import assert from 'node:assert';
import { ModelRegistry } from '../ModelRegistry.ts';
import { SEEDREAM_MODELS } from '../seedream-models.ts';
import { SEEDANCE_MODELS } from '../seedance-models.ts';
import { WAN_MODELS } from '../wan-models.ts';
import { GPT_IMAGE_MODELS } from '../openai-image-models.ts';

describe('新模型配置验证', () => {
  test('Seedream 图像模型', () => {
    const registry = ModelRegistry.getInstance();
    registry.registerBuiltin(SEEDREAM_MODELS);

    console.log('\n📷 Seedream 图像模型:');
    for (const model of SEEDREAM_MODELS) {
      const registered = registry.getDefinition(model.modelId);
      console.log(`  ✓ ${model.name} (${model.modelId}): ${registered ? '已注册' : '未注册'}`);
      assert.ok(registered, `Model ${model.modelId} should be registered`);
      assert.equal(registered?.provider, 'seedream');
      assert.equal(registered?.type, 'image');
    }
  });

  test('Seedance 视频模型', () => {
    const registry = ModelRegistry.getInstance();
    registry.registerBuiltin(SEEDANCE_MODELS);

    console.log('\n🎬 Seedance 视频模型:');
    for (const model of SEEDANCE_MODELS) {
      const registered = registry.getDefinition(model.modelId);
      console.log(`  ✓ ${model.name} (${model.modelId}): ${registered ? '已注册' : '未注册'}`);
      assert.ok(registered, `Model ${model.modelId} should be registered`);
      assert.equal(registered?.provider, 'seedance');
      assert.equal(registered?.type, 'video');
    }
  });

  test('Wan 视频模型', () => {
    const registry = ModelRegistry.getInstance();
    registry.registerBuiltin(WAN_MODELS);

    console.log('\n🎥 Wan 视频模型:');
    for (const model of WAN_MODELS) {
      const registered = registry.getDefinition(model.modelId);
      console.log(`  ✓ ${model.name} (${model.modelId}): ${registered ? '已注册' : '未注册'}`);
      assert.ok(registered, `Model ${model.modelId} should be registered`);
      assert.equal(registered?.provider, 'wan');
      assert.equal(registered?.type, 'video');
    }
  });

  test('GPT Image 图像模型', () => {
    const registry = ModelRegistry.getInstance();
    registry.registerBuiltin(GPT_IMAGE_MODELS);

    console.log('\n🎨 GPT Image 图像模型:');
    for (const model of GPT_IMAGE_MODELS) {
      const registered = registry.getDefinition(model.modelId);
      console.log(`  ✓ ${model.name} (${model.modelId}): ${registered ? '已注册' : '未注册'}`);
      assert.ok(registered, `Model ${model.modelId} should be registered`);
      assert.equal(registered?.provider, 'openai');
      assert.equal(registered?.type, 'image');
    }
  });

  test('Provider 配置检查', () => {
    const registry = ModelRegistry.getInstance();
    
    console.log('\n🔧 Provider 配置:');
    const providers = ['seedream', 'seedance', 'wan', 'openai'];
    for (const provider of providers) {
      const models = registry.getByProvider(provider);
      console.log(`  ${provider}: ${models.length} 个模型`);
      assert.ok(models.length > 0, `Provider ${provider} should have models`);
    }
  });

  test('模型类型分布', () => {
    const registry = ModelRegistry.getInstance();
    const imageModels = registry.list().filter(m => m.type === 'image');
    const videoModels = registry.list().filter(m => m.type === 'video');
    
    console.log('\n📊 模型类型分布:');
    console.log(`  图像模型: ${imageModels.length} 个`);
    console.log(`  视频模型: ${videoModels.length} 个`);
    
    assert.ok(imageModels.length > 0, 'Should have image models');
    assert.ok(videoModels.length > 0, 'Should have video models');
  });
});
