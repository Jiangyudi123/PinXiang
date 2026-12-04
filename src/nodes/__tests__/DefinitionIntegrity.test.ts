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

describe("All New Nodes: definition integrity", () => {
  const nodes = [
    new FirstLastFrameNode("n1"),
    new CharacterReferenceNode("n2"),
    new VideoContinuationNode("n3"),
    new MultiShotNode("n4"),
    new SubtitleNode("n5"),
    new MotionControlNode("n6"),
    new CameraControlNode("n7"),
    new BackgroundRemoveNode("n8"),
    new ReframeNode("n9"),
    new UpscaleNode("n10"),
    new ColorMatchNode("n11"),
    new StyleTransferNode("n12"),
    new LipSyncNode("n13"),
    new RetryNode("n14"),
    new RateLimitQueueNode("n15"),
    new SubWorkflowNode("n16"),
    new ThumbnailExtractNode("n17"),
    new BGMNode("n18"),
    new ExportPlatformNode("n19"),
    new PromptTemplateNode("n20"),
    new QualityScoreNode("n21"),
    new AssetManagerNode("n22"),
    new WatermarkNode("n23"),
    new ScriptImportNode("n24"),
    new ProviderQuotaNode("n25"),
    new AutoDirectorNode("n26"),
  ];

  for (const node of nodes) {
    test(`${node.definition.nodeId} has valid definition`, () => {
      const def = node.definition;
      assert.ok(def.nodeId, "nodeId must be set");
      assert.ok(def.label, "label must be set");
      assert.ok(def.category, "category must be set");
      assert.ok(Array.isArray(def.inputs), "inputs must be array");
      assert.ok(Array.isArray(def.outputs), "outputs must be array");
      assert.ok(def.outputs.length >= 1, `${def.nodeId}: must have at least 1 output`);
    });
  }

  test("no duplicate nodeIds", () => {
    const ids = nodes.map(n => n.definition.nodeId);
    const unique = new Set(ids);
    assert.equal(ids.length, unique.size, "Duplicate nodeIds found: " + ids.filter((v, i) => ids.indexOf(v) !== i));
  });

  test("all nodes have unique instanceId pattern", () => {
    // 构造不同的实例应该不冲突
    const nodeA = new FirstLastFrameNode("a");
    const nodeB = new FirstLastFrameNode("b");
    assert.notEqual(nodeA.instanceId, nodeB.instanceId);
  });
});
