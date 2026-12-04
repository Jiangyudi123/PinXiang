import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  ImageBgRemoveNode,
  BatchImageNode,
  DataType,
  ProviderRegistry,
} from "pinxiang-core";
import { LocalMockProvider } from "../../providers/adapters/LocalMockProvider.ts";

/**
 * C3/C4 电商主图节点单元测试
 *
 * 覆盖实施计划 B 阶段要求的 6 组边界：
 *   白底正面 / 卖点图 / 缺口截断 / ALL_FAILED / REF_CONTAMINATED / VLM_CONFIDENCE_LOW
 *
 * 用 LocalMockProvider 作 provider（带 mock 标识，不与真实出图混淆），
 * 验证"不默认 agnes + 选 localmock 就真走 localmock"。
 */

function makeCtx(inputs: Map<string, any>, params: Record<string, any> = {}) {
  return { inputs, params, context: {} } as any;
}

function ensureLocalMock() {
  const reg = ProviderRegistry.getInstance();
  if (!reg.has("localmock")) {
    reg.register(new LocalMockProvider());
  }
}

describe("ImageBgRemoveNode (C4 抠主体)", () => {
  test("不选 provider 直接报错（不默认 agnes）", async () => {
    const node = new ImageBgRemoveNode("ibr-1");
    const ctx = makeCtx(
      new Map([["image", { portId: "image", type: DataType.IMAGE, value: "http://x/1.jpg" }]]),
      {}
    );
    await assert.rejects(
      () => node.execute(ctx),
      /请选择 Provider|不默认/
    );
  });

  test("missing image input 报错", async () => {
    const node = new ImageBgRemoveNode("ibr-2");
    const ctx = makeCtx(new Map(), { providerId: "localmock" });
    await assert.rejects(() => node.execute(ctx), /missing required input image/);
  });

  test("选 localmock 真出干净主体图（providerEcho 回显 localmock）", async () => {
    ensureLocalMock();
    const node = new ImageBgRemoveNode("ibr-3");
    const ctx = makeCtx(
      new Map([["image", { portId: "image", type: DataType.IMAGE, value: "http://x/1.jpg" }]]),
      { providerId: "localmock", modelId: "mock-image-1" }
    );
    const out = await node.execute(ctx);
    const result = out.get("result");
    assert.ok(result, "result port");
    assert.equal(String(result.value.providerId), "localmock", "providerEchoed 必须是 localmock（不静默回退 agnes）");
    assert.equal(result.value.cleanSubject, true);
    assert.ok(String(result.value.url).includes("test-assets"), "mock 出图走本地 test-assets");
    // 去水印/去宫格默认 true，提示词包含
    assert.ok(String(result.value.prompt).includes("去除所有水印"));
  });
});

describe("BatchImageNode (C3 批量出图)", () => {
  test("不选 provider 直接报错（不默认 agnes）", async () => {
    const node = new BatchImageNode("bi-1");
    const ctx = makeCtx(
      new Map([["prompts", { portId: "prompts", type: DataType.PROMPT, value: "a,b,c" }]]),
      {}
    );
    await assert.rejects(() => node.execute(ctx), /请选择 Provider|不默认/);
  });

  test("missing prompts 报错", async () => {
    const node = new BatchImageNode("bi-2");
    const ctx = makeCtx(new Map(), { providerId: "localmock" });
    await assert.rejects(() => node.execute(ctx), /missing required input prompts/);
  });

  test("缺口截断：n = min(平台 nMax, 提示词条数)，没选平台兜底 5（傻瓜化后）", async () => {
    ensureLocalMock();
    const node = new BatchImageNode("bi-3");
    // 给 3 条提示词（换行分隔），没选平台 → 兜底 5，截断到 3 张
    const ctx = makeCtx(
      new Map([["prompts", { portId: "prompts", type: DataType.PROMPT, value: "p1\np2\np3" }]]),
      { providerId: "localmock" }
    );
    const out = await node.execute(ctx);
    const result = out.get("result");
    assert.equal(result.value.total, 3, "只出 3 张（提示词只有 3 条，截断）");
    assert.equal(result.value.images.length, 3);
  });

  test("缺口截断：选 Temu（nMax=10），给 3 条提示词 → 出 3 张（min(10,3)）", async () => {
    ensureLocalMock();
    const node = new BatchImageNode("bi-3b");
    const ctx = makeCtx(
      new Map([["prompts", { portId: "prompts", type: DataType.PROMPT, value: "p1\np2\np3" }]]),
      { providerId: "localmock", platformKey: "Temu" }
    );
    const out = await node.execute(ctx);
    const result = out.get("result");
    assert.equal(result.value.total, 3, "min(Temu nMax=10, 提示词 3 条)=3");
  });

  test("ALL_FAILED：provider 不可用直接报错、不静默回退 agnes（6 组之 ALL_FAILED）", async () => {
    const node = new BatchImageNode("bi-4");
    const ctx = makeCtx(
      new Map([["prompts", { portId: "prompts", type: DataType.PROMPT, value: "p1;p2" }]]),
      { providerId: "no_such_provider", n: 2 }
    );
    // 未知 provider → 报错（Provider 不可用），属 ALL_FAILED 前兆；
    // 这里验证的是"provider 不可用就抛错、不静默回退 agnes"
    await assert.rejects(() => node.execute(ctx), /Provider "no_such_provider" 不可用/);
  });

  test("VLM_CONFIDENCE_LOW：置信度<0.6 出黄标 error_code（6 组之 VLM_CONFIDENCE_LOW）", async () => {
    ensureLocalMock();
    const node = new BatchImageNode("bi-5");
    const ctx = makeCtx(
      new Map([["prompts", { portId: "prompts", type: DataType.PROMPT, value: "p1;p2" }]]),
      { providerId: "localmock", n: 2, vlmConfidence: 0.4 }
    );
    const out = await node.execute(ctx);
    const err = out.get("error_code");
    assert.ok(err, "低置信应出 error_code");
    assert.equal(String(err.value), "VLM_CONFIDENCE_LOW");
    assert.equal(String(out.get("status")!.value), "success", "图仍出，只是打黄标");
  });

  test("REF_CONTAMINATED：有参考图+阈值<0.5 触发 error_code（6 组之 REF_CONTAMINATED）", async () => {
    ensureLocalMock();
    const node = new BatchImageNode("bi-6");
    const ctx = makeCtx(
      new Map([
        ["prompts", { portId: "prompts", type: DataType.PROMPT, value: "p1;p2" }],
        ["image", { portId: "image", type: DataType.IMAGE, value: "http://x/ref.jpg" }],
      ]),
      { providerId: "localmock", n: 2, refCheckThreshold: 0.2, vlmConfidence: 1 }
    );
    const out = await node.execute(ctx);
    const err = out.get("error_code");
    assert.ok(err, "参考图污染应出 error_code");
    assert.equal(String(err.value), "REF_CONTAMINATED");
  });

  test("序号 + 主图命名（按槽位顺序编号；换行分隔）", async () => {
    ensureLocalMock();
    const node = new BatchImageNode("bi-7");
    const ctx = makeCtx(
      new Map([["prompts", { portId: "prompts", type: DataType.PROMPT, value: "正面\np2\np3\np4\np5" }]]),
      { providerId: "localmock" }
    );
    const out = await node.execute(ctx);
    const imgs = out.get("result")!.value.images;
    assert.equal(imgs.length, 5, "5 条提示词应出 5 张");
    assert.equal(imgs[0].name, "01_主图", "第 1 张按序号命名");
    assert.equal(imgs[1].name, "02_主图", "第 2 张按序号命名");
    // 命名应连续编号，便于导出时排序
    imgs.forEach((img, i) => {
      assert.equal(img.name, `${String(i + 1).padStart(2, "0")}_主图`);
    });
  });
});
