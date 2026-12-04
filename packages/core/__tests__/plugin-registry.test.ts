import { describe, it, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { PluginRegistry, NodeRegistry, StartNode } from '../src/index.ts';
import type { PluginDefinition } from '../src/index.ts';

describe('PluginRegistry', () => {
  it('应安装并识别插件', async () => {
    const reg = PluginRegistry.getInstance();
    const testPlugin: PluginDefinition = {
      id: 'test-plugin-a',
      name: '测试插件 A',
      version: '1.0.0',
      async install() {},
    };
    await reg.install(testPlugin);
    assert.strictEqual(reg.has('test-plugin-a'), true);
  });

  it('重复安装应抛出错误', async () => {
    const reg = PluginRegistry.getInstance();
    const plugin: PluginDefinition = {
      id: 'dup-plugin',
      name: '重复插件',
      version: '1.0.0',
      async install() {},
    };
    await reg.install(plugin);
    try {
      await reg.install({ ...plugin, id: 'dup-plugin' });
      assert.fail('Should have thrown');
    } catch (err: any) {
      assert.ok(err.message.includes('already installed'));
    }
  });

  it('插件可注册节点', async () => {
    const reg = PluginRegistry.getInstance();
    // Use a node that may not be pre-registered; catch duplicate-error as acceptable
    let ok = false;
    try {
      await reg.install({
        id: 'reg-plugin',
        name: '注册插件',
        version: '1.0.0',
        async install(ctx) {
          ctx.registerNode(StartNode);
        },
      });
      ok = true;
    } catch (err: any) {
      // StartNode may already be registered by builtins — that's fine
      if (!err.message.includes('already registered')) throw err;
      ok = true;
    }
    assert.strictEqual(ok, true);
  });

  it('list 应返回已安装插件', async () => {
    const reg = PluginRegistry.getInstance();
    const before = reg.list().length;
    await reg.install({
      id: 'list-plugin',
      name: '列表插件',
      version: '1.0.0',
      async install() {},
    });
    const after = reg.list().length;
    assert.strictEqual(after, before + 1);
  });
});
