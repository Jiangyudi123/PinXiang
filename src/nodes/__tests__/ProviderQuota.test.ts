import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  ProviderQuotaNode,
} from "pinxiang-core";

describe("ProviderQuotaNode", () => {
  test("returns quotas for all 7 providers", async () => {
    const node = new ProviderQuotaNode("pq-test");
    const ctx = {
      inputs: new Map(),
      params: {},
      context: {},
    } as any;

    const results = await node.execute(ctx);
    const quotasResult = results.get("quotas");
    assert.ok(quotasResult, "Should return quotas");

    const data = quotasResult!.value as Record<string, unknown>;
    assert.ok(Array.isArray(data.providers), "providers should be an array");
    
    const providers = data.providers as Array<{ providerId: string; name: string; configured: boolean; status: string }>;
    assert.ok(providers.length >= 7, `Expected 7+ providers, got ${providers.length}`);
    
    const ids = providers.map(p => p.providerId);
    assert.ok(ids.includes("agnes"), "Should include agnes");
    // 通义万相在注册表里的 providerId 是 qwen_image（图片能力独立于文本 qwen）
    assert.ok(ids.includes("qwen_image"), "Should include qwen_image");
  });
});
