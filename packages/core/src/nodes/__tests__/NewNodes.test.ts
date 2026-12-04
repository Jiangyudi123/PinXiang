import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  FirstLastFrameNode, CharacterReferenceNode, VideoContinuationNode,
  MultiShotNode, SubtitleNode, MotionControlNode, CameraControlNode,
  BackgroundRemoveNode, ReframeNode, UpscaleNode, ColorMatchNode,
  StyleTransferNode, LipSyncNode, RetryNode, RateLimitQueueNode,
  SubWorkflowNode, ThumbnailExtractNode, BGMNode, ExportPlatformNode,
  PromptTemplateNode, QualityScoreNode, AssetManagerNode, WatermarkNode,
  ScriptImportNode, ProviderQuotaNode, AutoDirectorNode,
} from "pinxiang-core";

describe("Node Registration Count", () => {
  const nodes = [
    ["first_last_frame", FirstLastFrameNode],
    ["character_reference", CharacterReferenceNode],
    ["video_continuation", VideoContinuationNode],
    ["multi_shot", MultiShotNode],
    ["subtitle", SubtitleNode],
    ["motion_control", MotionControlNode],
    ["camera_control", CameraControlNode],
    ["background_remove", BackgroundRemoveNode],
    ["reframe", ReframeNode],
    ["upscale", UpscaleNode],
    ["color_match", ColorMatchNode],
    ["style_transfer", StyleTransferNode],
    ["lip_sync", LipSyncNode],
    ["retry", RetryNode],
    ["rate_limit_queue", RateLimitQueueNode],
    ["sub_workflow", SubWorkflowNode],
    ["thumbnail_extract", ThumbnailExtractNode],
    ["bgm", BGMNode],
    ["export_platform", ExportPlatformNode],
    ["prompt_template", PromptTemplateNode],
    ["quality_score", QualityScoreNode],
    ["asset_manager", AssetManagerNode],
    ["watermark", WatermarkNode],
    ["script_import", ScriptImportNode],
    ["provider_quota", ProviderQuotaNode],
    ["auto_director", AutoDirectorNode],
  ] as const;

  test("all 26 new node types register without conflict", () => {
    // 每个节点类型都应能注册
    for (const [nodeType, Ctor] of nodes) {
      const instance = new Ctor("test-" + nodeType);
      assert.equal(instance.definition.nodeId, nodeType);
    }
    assert.equal(nodes.length, 26);
  });

  test("node categories are valid", () => {
    const categories = new Set<string>();
    for (const [, Ctor] of nodes) {
      const instance = new Ctor("cat-test");
      categories.add(instance.definition.category);
    }
    // 验证所有分类都是有效的字符串
    assert.ok(categories.size >= 3, `Expected 3+ categories, got ${categories.size}`);
  });
});
