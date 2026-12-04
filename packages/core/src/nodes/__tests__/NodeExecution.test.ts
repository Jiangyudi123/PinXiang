import { test, describe, mock } from "node:test";
import assert from "node:assert/strict";
import {
  MultiShotNode,
  SubtitleNode,
  PromptTemplateNode,
  QualityScoreNode,
  ScriptImportNode,
  AutoDirectorNode,
  DataType,
} from "pinxiang-core";

describe("MultiShotNode execution", () => {
  test("throws on missing shots input", async () => {
    const node = new MultiShotNode("ms-1");
    const ctx = {
      inputs: new Map(),
      params: {},
      context: {},
    } as any;
    await assert.rejects(
      () => node.execute(ctx),
      /missing shots input/
    );
  });

  test("throws on empty shots array", async () => {
    const node = new MultiShotNode("ms-2");
    const ctx = {
      inputs: new Map([["shots", { portId: "shots", type: DataType.JSON, value: [] }]]),
      params: {},
      context: {},
    } as any;
    await assert.rejects(
      () => node.execute(ctx),
      /empty/
    );
  });
});

describe("SubtitleNode", () => {
  test("throws on missing subtitle_data", async () => {
    const node = new SubtitleNode("sub-1");
    const ctx = {
      inputs: new Map([["video", { portId: "video", type: DataType.VIDEO, value: "/path/video.mp4" }]]),
      params: {},
      context: {},
    } as any;
    await assert.rejects(
      () => node.execute(ctx),
      /missing subtitle_data/
    );
  });
});

describe("PromptTemplateNode", () => {
  test("returns default template for product category", async () => {
    const node = new PromptTemplateNode("pt-1");
    const ctx = {
      inputs: new Map(),
      params: { category: "product" },
      context: {},
    } as any;
    const results = await node.execute(ctx);
    const promptResult = results.get("prompt");
    assert.ok(promptResult);
    assert.ok(typeof promptResult.value === "string");
    assert.ok((promptResult.value as string).length > 10);
  });

  test("returns cinematic templates", async () => {
    const node = new PromptTemplateNode("pt-2");
    const ctx = {
      inputs: new Map(),
      params: { category: "cinematic" },
      context: {},
    } as any;
    const results = await node.execute(ctx);
    const promptResult = results.get("prompt");
    assert.ok(promptResult);
  });
});

describe("QualityScoreNode", () => {
  test("scores a result with URL", async () => {
    const node = new QualityScoreNode("qs-1");
    const ctx = {
      inputs: new Map([
        ["result", { portId: "result", type: DataType.JSON, value: { url: "https://example.com/video.mp4", status: "success" } }],
      ]),
      params: {},
      context: {},
    } as any;
    const results = await node.execute(ctx);
    const scoreResult = results.get("score");
    assert.ok(scoreResult);
    const score = Number(scoreResult.value);
    assert.ok(score >= 0 && score <= 100);
    // 有 url + success 应该得分较高
    assert.ok(score >= 60, `Expected score >= 60, got ${score}`);
  });

  test("marks as needing regeneration when score is low", async () => {
    const node = new QualityScoreNode("qs-2");
    const ctx = {
      inputs: new Map([
        ["result", { portId: "result", type: DataType.JSON, value: { status: "failed" } }],
      ]),
      params: {},
      context: {},
    } as any;
    const results = await node.execute(ctx);
    const regenerate = results.get("regenerate");
    assert.ok(regenerate);
    // 无 URL 且 failed 应该分数低
    const score = Number(results.get("score")!.value);
    assert.ok(score < 70, `Expected score < 70, got ${score}`);
  });
});

describe("ScriptImportNode", () => {
  test("parses a simple script", async () => {
    const node = new ScriptImportNode("si-1");
    const scriptContent = "第一幕：主角走在雨中。\n他抬起头看向天空。\n\n第二幕：主角回到家中。\n他打开了灯。";
    const ctx = {
      inputs: new Map([
        ["script_file", { portId: "script_file", type: DataType.TEXT, value: scriptContent }],
      ]),
      params: {},
      context: {},
    } as any;
    const results = await node.execute(ctx);
    const storyboard = results.get("storyboard");
    assert.ok(storyboard);
    const sbData = storyboard.value as any;
    assert.ok(sbData.storyboard.length >= 1);
    assert.ok(sbData.totalScenes >= 1);
  });
});

describe("AutoDirectorNode", () => {
  test("generates storyboard from story", async () => {
    const node = new AutoDirectorNode("ad-1");
    const ctx = {
      inputs: new Map([
        ["story", { portId: "story", type: DataType.PROMPT, value: "一个机器人踏上了火星的旅程\n它在红色星球上发现了人类的足迹\n最终与外星人握手言和" }],
      ]),
      params: {},
      context: {},
    } as any;
    const results = await node.execute(ctx);
    const storyboard = results.get("storyboard");
    assert.ok(storyboard);
    const sbData = storyboard.value as any;
    assert.ok(sbData.storyboard.length >= 3, `Expected 3+ scenes, got ${sbData.storyboard.length}`);
    assert.ok(sbData.totalScenes >= 3);
  });
});
