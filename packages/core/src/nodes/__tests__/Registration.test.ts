import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { NodeRegistry, StartNode, ConstantNode } from "pinxiang-core";
import {
  FirstLastFrameNode, CharacterReferenceNode, VideoContinuationNode,
  MultiShotNode, SubtitleNode, MotionControlNode, CameraControlNode,
  BackgroundRemoveNode, ReframeNode, UpscaleNode, ColorMatchNode,
  StyleTransferNode, LipSyncNode, RetryNode, RateLimitQueueNode,
  SubWorkflowNode, ThumbnailExtractNode, BGMNode, ExportPlatformNode,
  PromptTemplateNode, QualityScoreNode, AssetManagerNode, WatermarkNode,
  ScriptImportNode, ProviderQuotaNode, AutoDirectorNode,
} from "pinxiang-core";

describe("New Nodes Registration", () => {
  let registry: NodeRegistry;

  before(() => {
    registry = NodeRegistry.getInstance();
  });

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

  for (const [nodeType, Ctor] of nodes) {
    test(`registers ${nodeType}`, () => {
      registry.registerConstructor(nodeType, Ctor);
      assert.ok(registry.hasDefinition(nodeType), `${nodeType} should be registered`);
      const def = registry.getDefinition(nodeType)!;
      assert.equal(def.nodeId, nodeType);
      assert.ok(def.label.length > 0);
    });
  }

  test("all 26 new nodes registered", () => {
    const all = registry.listTypes();
    assert.ok(all.length >= 26, `Expected 26+ node types, got ${all.length}`);
  });
});
