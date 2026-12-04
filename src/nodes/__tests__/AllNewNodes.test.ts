import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  FirstLastFrameNode,
  CharacterReferenceNode,
  VideoContinuationNode,
  MultiShotNode,
  SubtitleNode,
  MotionControlNode,
  CameraControlNode,
  BackgroundRemoveNode,
  ReframeNode,
  UpscaleNode,
  ColorMatchNode,
  StyleTransferNode,
  LipSyncNode,
  RetryNode,
  RateLimitQueueNode,
  SubWorkflowNode,
  ThumbnailExtractNode,
  BGMNode,
  ExportPlatformNode,
  PromptTemplateNode,
  QualityScoreNode,
  AssetManagerNode,
  WatermarkNode,
  ScriptImportNode,
  ProviderQuotaNode,
  AutoDirectorNode,
} from "pinxiang-core";

describe("P0 Core Nodes", () => {
  test("FirstLastFrameNode has correct definition", () => {
    const node = new FirstLastFrameNode("test-1");
    assert.equal(node.definition.nodeId, "first_last_frame");
    assert.ok(node.definition.inputs.length >= 2);
    assert.equal(node.definition.inputs[0].id, "first_frame");
    assert.equal(node.definition.inputs[1].id, "last_frame");
    assert.ok(node.definition.outputs.some(o => o.id === "result"));
  });

  test("CharacterReferenceNode has correct definition", () => {
    const node = new CharacterReferenceNode("test-2");
    assert.equal(node.definition.nodeId, "character_reference");
    assert.ok(node.definition.inputs.some(i => i.id === "character_image"));
  });

  test("VideoContinuationNode has correct definition", () => {
    const node = new VideoContinuationNode("test-3");
    assert.equal(node.definition.nodeId, "video_continuation");
    assert.ok(node.definition.inputs.some(i => i.id === "previous_video"));
  });

  test("MultiShotNode has correct definition", () => {
    const node = new MultiShotNode("test-4");
    assert.equal(node.definition.nodeId, "multi_shot");
    assert.ok(node.definition.inputs.some(i => i.id === "shots"));
  });

  test("SubtitleNode has correct definition", () => {
    const node = new SubtitleNode("test-5");
    assert.equal(node.definition.nodeId, "subtitle");
    assert.ok(node.definition.inputs.some(i => i.id === "video"));
    assert.ok(node.definition.inputs.some(i => i.id === "subtitle_data"));
  });
});

describe("P1 Efficiency Nodes", () => {
  test("MotionControlNode has correct definition", () => {
    const node = new MotionControlNode("test-m1");
    assert.equal(node.definition.nodeId, "motion_control");
    assert.equal(node.definition.params.find(p => p.key === "motionX")?.type, "number");
  });

  test("CameraControlNode has correct definition", () => {
    const node = new CameraControlNode("test-c1");
    assert.equal(node.definition.nodeId, "camera_control");
    const camMove = node.definition.params.find(p => p.key === "cameraMove");
    assert.ok(camMove?.options?.length >= 8);
  });

  test("BackgroundRemoveNode has correct definition", () => {
    const node = new BackgroundRemoveNode("test-bg1");
    assert.equal(node.definition.nodeId, "background_remove");
  });

  test("ReframeNode has correct definition", () => {
    const node = new ReframeNode("test-rf1");
    assert.equal(node.definition.nodeId, "reframe");
  });

  test("UpscaleNode has correct definition", () => {
    const node = new UpscaleNode("test-up1");
    assert.equal(node.definition.nodeId, "upscale");
  });

  test("ColorMatchNode has correct definition", () => {
    const node = new ColorMatchNode("test-cm1");
    assert.equal(node.definition.nodeId, "color_match");
  });

  test("StyleTransferNode has correct definition", () => {
    const node = new StyleTransferNode("test-st1");
    assert.equal(node.definition.nodeId, "style_transfer");
  });

  test("LipSyncNode has correct definition", () => {
    const node = new LipSyncNode("test-ls1");
    assert.equal(node.definition.nodeId, "lip_sync");
  });

  test("RetryNode has correct definition", () => {
    const node = new RetryNode("test-r1");
    assert.equal(node.definition.nodeId, "retry");
    assert.equal(node.definition.params.find(p => p.key === "maxRetries")?.default, 3);
  });

  test("RateLimitQueueNode has correct definition", () => {
    const node = new RateLimitQueueNode("test-rl1");
    assert.equal(node.definition.nodeId, "rate_limit_queue");
  });

  test("SubWorkflowNode has correct definition", () => {
    const node = new SubWorkflowNode("test-sw1");
    assert.equal(node.definition.nodeId, "sub_workflow");
  });
});

describe("P2 Enhancement Nodes", () => {
  test("ThumbnailExtractNode has correct definition", () => {
    const node = new ThumbnailExtractNode("test-th1");
    assert.equal(node.definition.nodeId, "thumbnail_extract");
  });

  test("BGMNode has correct definition", () => {
    const node = new BGMNode("test-bgm1");
    assert.equal(node.definition.nodeId, "bgm");
  });

  test("ExportPlatformNode has correct definition", () => {
    const node = new ExportPlatformNode("test-exp1");
    assert.equal(node.definition.nodeId, "export_platform");
  });

  test("PromptTemplateNode has correct definition", () => {
    const node = new PromptTemplateNode("test-pt1");
    assert.equal(node.definition.nodeId, "prompt_template");
    // 检查内置模板数量
    assert.ok(Object.keys(PromptTemplateNode.TEMPLATES).length >= 6);
  });

  test("QualityScoreNode has correct definition", () => {
    const node = new QualityScoreNode("test-qs1");
    assert.equal(node.definition.nodeId, "quality_score");
  });

  test("AssetManagerNode has correct definition", () => {
    const node = new AssetManagerNode("test-am1");
    assert.equal(node.definition.nodeId, "asset_manager");
  });

  test("WatermarkNode has correct definition", () => {
    const node = new WatermarkNode("test-wm1");
    assert.equal(node.definition.nodeId, "watermark");
  });

  test("ScriptImportNode has correct definition", () => {
    const node = new ScriptImportNode("test-si1");
    assert.equal(node.definition.nodeId, "script_import");
  });

  test("ProviderQuotaNode has correct definition", () => {
    const node = new ProviderQuotaNode("test-pq1");
    assert.equal(node.definition.nodeId, "provider_quota");
  });

  test("AutoDirectorNode has correct definition", () => {
    const node = new AutoDirectorNode("test-ad1");
    assert.equal(node.definition.nodeId, "auto_director");
  });
});
