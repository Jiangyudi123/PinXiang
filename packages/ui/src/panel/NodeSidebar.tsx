import React, { useState, useEffect } from "react";
import type { Node } from "reactflow";
import { NodeParamsForm } from "../components/NodeParamsForm.tsx";
import { THEME } from "../theme/index.ts";
import { ModelRegistry, type ParamSchema } from 'pinxiang-core';

interface NodeSidebarProps {
  node?: Node | null;
  onChange: (node: Node) => void;
  onDisconnect?: () => void;
  onFetchDefinition?: (type: string) => any;
}

export function NodeSidebar({ node, onChange, onDisconnect, onFetchDefinition }: NodeSidebarProps) {
  const [nodeDef, setNodeDef] = useState<any>(null);
  const [aiConfig, setAiConfig] = useState<any>(null);
  const [aiConfigError, setAiConfigError] = useState("");
  const [aiConfigLoading, setAiConfigLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"params" | "preview">("params");
  
  // 动态模型参数状态
  const [modelParamSchema, setModelParamSchema] = useState<ParamSchema[]>([]);
  const [modelDynamicParams, setModelDynamicParams] = useState<Record<string, unknown>>({});

  React.useEffect(() => {
    if (node && onFetchDefinition) {
      const def = onFetchDefinition(node.type as string);
      if (def) {
        setNodeDef(def);
      }
    }
    
    // 加载模型动态参数
    if (node && (node.type === 'image_gen' || node.type === 'video_gen')) {
      const data = node.data as any;
      const modelId = data?.executedModelId || data?.params?.modelId;
      
      if (modelId) {
        try {
          const registry = ModelRegistry.getInstance();
          const modelDef = registry.getDefinition(modelId);
          
          if (modelDef?.paramSchema) {
            setModelParamSchema(modelDef.paramSchema);
            // 使用当前动态参数或默认参数
            const currentDynamicParams = data?.params?.dynamicParams || {};
            setModelDynamicParams({ ...modelDef.defaultParams, ...currentDynamicParams });
          }
        } catch (err) {
          console.warn('Failed to load model params:', err);
        }
      }
    }
  }, [node, onFetchDefinition]);

  const handleParamChange = (key: string, value: any) => {
    if (!node) return;
    const updatedNode = {
      ...node,
      data: {
        ...node.data,
        params: { 
          ...(node.data as any).params, 
          [key]: value,
          dynamicParams: { 
            ...(node.data as any).params?.dynamicParams || {}, 
            [key]: value 
          }
        },
      },
    };
    onChange(updatedNode);
  };

  // 更新动态模型参数
  const handleModelParamChange = (key: string, value: any) => {
    if (!node) return;
    const updatedNode = {
      ...node,
      data: {
        ...node.data,
        params: {
          ...(node.data as any).params,
          dynamicParams: { 
            ...(node.data as any).params?.dynamicParams || {}, 
            [key]: value 
          }
        },
      },
    };
    onChange(updatedNode);
  };

  const fetchAIConfig = async () => {
    if (!node) return;
    setAiConfigLoading(true);
    setAiConfigError("");
    try {
      const res = await fetch(`/api/nodes/${node.type}/ai-config`);
      if (!res.ok) throw new Error("Failed to fetch AI config");
      const data = await res.json();
      setAiConfig(data);
    } catch (e) {
      setAiConfigError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setAiConfigLoading(false);
    }
  };

  const nodeColor = getNodeColor(node.type);
  const params = (node.data as any)?.params || {};

  // 空状态
  if (!node) {
    return (
      <div style={styles.container}>
        <div style={styles.empty}>
          <div style={styles.emptyIcon}>👆</div>
          <div style={styles.emptyText}>选择一个节点<br/>开始编辑</div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ ...styles.container, borderLeftColor: nodeColor + "66" }}>
      {/* 左侧色条 */}
      <div style={{ position: "absolute", top: 0, left: 0, bottom: 0, width: 3, background: nodeColor }} />
      
      {/* Header */}
      <div style={styles.header}>
        <div>
          <span style={styles.title}>{(node.data as any)?.label || node.type}</span>
          <span style={styles.typeBadge}>{node.type}</span>
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          {onDisconnect && (
            <button onClick={onDisconnect} style={styles.disconnectBtn}>断开</button>
          )}
          <button style={styles.closeBtn} onClick={() => onChange({ ...node, selected: false })}>×</button>
        </div>
      </div>

      {/* Tab 切换 */}
      <div style={styles.tabs}>
        <button 
          style={{ ...styles.tab, ...(activeTab === "params" ? styles.tabActive : {}) }}
          onClick={() => setActiveTab("params")}
        >
          ⚙️ 参数
        </button>
        <button 
          style={{ ...styles.tab, ...(activeTab === "preview" ? styles.tabActive : {}) }}
          onClick={() => setActiveTab("preview")}
        >
          👁 预览
        </button>
      </div>

      {/* Content */}
      <div style={styles.content}>
        {activeTab === "params" ? (
          <>
            {/* 动态模型参数 - 图像/视频节点专用 */}
            {(node.type === "image_gen" || node.type === "video_gen") && modelParamSchema.length > 0 && (
              <div style={styles.section}>
                <div style={styles.sectionTitle}>模型参数</div>
                {modelParamSchema.map((schema) => (
                  <div key={schema.key} style={{ marginBottom: '8px' }}>
                    <div style={{ 
                      fontSize: '9px', 
                      color: '#8b949e', 
                      marginBottom: '3px',
                    }}>
                      {schema.label}
                      {schema.description && (
                        <span style={{ fontStyle: 'italic', marginLeft: '4px' }}>{schema.description}</span>
                      )}
                    </div>
                    {schema.type === 'select' && (
                      <select
                        value={String(modelDynamicParams[schema.key] ?? schema.default)}
                        onChange={(e) => handleModelParamChange(schema.key, e.target.value)}
                        style={{
                          width: '100%',
                          background: THEME.bg.input,
                          border: `1px solid ${THEME.border.default}`,
                          borderRadius: THEME.radius.sm,
                          padding: '3px 6px',
                          color: THEME.text.primary,
                          fontSize: '10px',
                        }}
                      >
                        {schema.options?.map((opt) => (
                          <option key={String(opt.value)} value={String(opt.value)}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    )}
                    {schema.type === 'number' && (schema.min !== undefined || schema.max !== undefined) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <input
                          type="range"
                          min={schema.min}
                          max={schema.max}
                          step={schema.step || 1}
                          value={Number(modelDynamicParams[schema.key] ?? schema.default)}
                          onChange={(e) => handleModelParamChange(schema.key, Number(e.target.value))}
                          style={{ flex: 1 }}
                        />
                        <span style={{ fontSize: '9px', color: THEME.text.secondary, minWidth: '30px', textAlign: 'right' }}>
                          {Math.round(Number(modelDynamicParams[schema.key] ?? schema.default))}
                        </span>
                      </div>
                    )}
                    {schema.type === 'number' && (schema.min === undefined && schema.max === undefined) && (
                      <input
                        type="number"
                        value={String(modelDynamicParams[schema.key] ?? schema.default)}
                        onChange={(e) => handleModelParamChange(schema.key, Number(e.target.value))}
                        style={{
                          width: '100%',
                          background: THEME.bg.input,
                          border: `1px solid ${THEME.border.default}`,
                          borderRadius: THEME.radius.sm,
                          padding: '3px 6px',
                          color: THEME.text.primary,
                          fontSize: '10px',
                        }}
                      />
                    )}
                    {schema.type === 'boolean' && (
                      <select
                        value={String(modelDynamicParams[schema.key] ?? schema.default)}
                        onChange={(e) => handleModelParamChange(schema.key, e.target.value === 'true')}
                        style={{
                          width: '100%',
                          background: THEME.bg.input,
                          border: `1px solid ${THEME.border.default}`,
                          borderRadius: THEME.radius.sm,
                          padding: '3px 6px',
                          color: THEME.text.primary,
                          fontSize: '10px',
                        }}
                      >
                        <option value="true">是</option>
                        <option value="false">否</option>
                      </select>
                    )}
                    {schema.type === 'string' && (
                      <input
                        type="text"
                        value={String(modelDynamicParams[schema.key] ?? schema.default)}
                        onChange={(e) => handleModelParamChange(schema.key, e.target.value)}
                        style={{
                          width: '100%',
                          background: THEME.bg.input,
                          border: `1px solid ${THEME.border.default}`,
                          borderRadius: THEME.radius.sm,
                          padding: '3px 6px',
                          color: THEME.text.primary,
                          fontSize: '10px',
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
            
            {/* 参数配置 */}
            <div style={styles.section}>
              <div style={styles.sectionTitle}>通用参数</div>
              <NodeParamsForm
                nodeDef={nodeDef}
                params={params}
                onChange={handleParamChange}
              />
            </div>

            {/* AI 模型配置 */}
            {(node.type === "image_gen" || node.type === "video_gen" || node.type === "llm") && (
              <div style={styles.section}>
                <div style={styles.sectionTitle}>AI 模型配置</div>
                <button
                  onClick={fetchAIConfig}
                  disabled={aiConfigLoading}
                  style={{ ...styles.actionBtn, background: aiConfigLoading ? "#555" : nodeColor }}
                >
                  {aiConfigLoading ? "加载中..." : "加载模型配置"}
                </button>
                
                {aiConfigError && (
                  <div style={styles.error}>{aiConfigError}</div>
                )}
                
                {aiConfig && (
                  <div style={styles.modelList}>
                    {(aiConfig.models || []).map((model: any) => (
                      <div key={model.modelId} style={styles.modelItem}>
                        <div style={styles.modelName}>{model.name}</div>
                        <div style={styles.modelId}>{model.modelId}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 端口信息 */}
            <div style={styles.section}>
              <div style={styles.sectionTitle}>端口信息</div>
              <div style={styles.portsInfo}>
                {Object.entries((node.data as any)?.handles || {}).map(([key, val]: any) => (
                  <div key={key} style={styles.portItem}>
                    <span style={{ ...styles.portDot, background: val.type === "target" ? "#2196F3" : "#4CAF50" }} />
                    <span style={styles.portLabel}>
                      {val.type === "target" ? "←" : "→"} {val.id}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          /* 预览Tab */
          <div style={styles.previewContent}>
            <div style={styles.sectionTitle}>实时预览</div>
            {renderPreview(node)}
          </div>
        )}
      </div>
    </div>
  );
}

function renderPreview(node: Node) {
  const data = (node.data as any) || {};
  
  if (node.type === "image_gen" || node.type === "video_gen") {
    return (
      <div style={styles.previewPlaceholder}>
        <div style={{ fontSize: 32, marginBottom: 8 }}>🖼</div>
        <div style={{ fontSize: 10, color: "#666", textAlign: "center" }}>等待执行后显示预览</div>
      </div>
    );
  }
  
  if (node.type === "llm") {
    const prompt = data.params?.prompt || "";
    return (
      <div style={styles.previewText}>
        <div style={styles.previewLabel}>提示词预览:</div>
        <div style={styles.previewValue}>{prompt || "（无）"}</div>
      </div>
    );
  }
  
  return (
    <div style={styles.previewPlaceholder}>
      <div style={{ fontSize: 32, marginBottom: 8 }}>⚙️</div>
      <div style={{ fontSize: 10, color: "#666", textAlign: "center" }}>此节点类型暂无预览</div>
    </div>
  );
}

function getNodeColor(type?: string): string {
  const colors: Record<string, string> = {
    start: "#4CAF50",
    material_input: "#2196F3",
    prompt: "#FF9800",
    params: "#FF9800",
    model: "#9C27B0",
    output: "#4CAF50",
    llm: "#9C27B0",
    planner: "#E91E63",
    image_gen: "#F44336",
    video_gen: "#F44336",
    human_input: "#FF9800",
    constant: "#FF9800",
  };
  return colors[type || ""] || "#00BCD4";
}

const styles = {
  container: {
    width: 240,
    background: THEME.bg.card,
    borderLeft: `1px solid ${THEME.border.default}`,
    display: "flex",
    flexDirection: "column" as const,
    height: "100%",
    overflow: "hidden",
    position: "relative" as const,
  } as React.CSSProperties,
  empty: {
    flex: 1,
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
    textAlign: "center" as const,
  } as React.CSSProperties,
  emptyIcon: {
    fontSize: 40,
    opacity: 0.5,
  } as React.CSSProperties,
  emptyText: {
    fontSize: 11,
    color: THEME.text.secondary,
    lineHeight: 1.6,
  } as React.CSSProperties,
  header: {
    padding: "8px 10px",
    borderBottom: `1px solid ${THEME.border.default}`,
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    background: THEME.bg.secondary,
  } as React.CSSProperties,
  title: {
    fontSize: 12,
    fontWeight: 600,
    color: THEME.text.primary,
  } as React.CSSProperties,
  typeBadge: {
    fontSize: 9,
    color: THEME.color.purple,
    marginLeft: 6,
    background: `${THEME.color.purple}22`,
    padding: "1px 4px",
    borderRadius: THEME.radius.sm,
    fontFamily: "monospace",
  } as React.CSSProperties,
  disconnectBtn: {
    padding: "2px 6px",
    borderRadius: THEME.radius.sm,
    border: `1px solid ${THEME.border.default}`,
    background: THEME.bg.elevated,
    color: THEME.color.error,
    fontSize: 10,
    cursor: "pointer",
  } as React.CSSProperties,
  closeBtn: {
    background: "transparent",
    border: "none",
    color: THEME.text.secondary,
    fontSize: 14,
    cursor: "pointer",
    padding: "0 4px",
  } as React.CSSProperties,
  tabs: {
    display: "flex",
    borderBottom: `1px solid ${THEME.border.default}`,
    background: THEME.bg.secondary,
  } as React.CSSProperties,
  tab: {
    flex: 1,
    padding: "6px 0",
    border: "none",
    background: "transparent",
    color: THEME.text.secondary,
    fontSize: 10,
    cursor: "pointer",
    transition: "all 0.15s",
  } as React.CSSProperties,
  tabActive: {
    color: THEME.text.primary,
    borderBottom: `2px solid ${THEME.color.purple}`,
  } as React.CSSProperties,
  content: {
    flex: 1,
    overflowY: "auto" as const,
    padding: 10,
  } as React.CSSProperties,
  section: {
    marginBottom: 14,
  } as React.CSSProperties,
  sectionTitle: {
    fontSize: 9,
    color: THEME.text.secondary,
    fontWeight: 600,
    textTransform: "uppercase" as const,
    letterSpacing: 1,
    marginBottom: 8,
  } as React.CSSProperties,
  actionBtn: {
    width: "100%",
    padding: "6px 10px",
    border: "none",
    borderRadius: THEME.radius.md,
    color: "#fff",
    fontSize: 11,
    cursor: "pointer",
    transition: "opacity 0.15s",
  } as React.CSSProperties,
  error: {
    fontSize: 10,
    color: THEME.color.error,
    marginBottom: 8,
  } as React.CSSProperties,
  modelList: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 6,
    marginTop: 8,
  } as React.CSSProperties,
  modelItem: {
    padding: 6,
    background: THEME.bg.elevated,
    borderRadius: THEME.radius.sm,
    border: `1px solid ${THEME.border.default}`,
  } as React.CSSProperties,
  modelName: {
    fontSize: 11,
    fontWeight: 600,
    color: THEME.text.primary,
  } as React.CSSProperties,
  modelId: {
    fontSize: 9,
    color: THEME.text.secondary,
    fontFamily: "monospace",
    marginTop: 2,
  } as React.CSSProperties,
  portsInfo: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 4,
  } as React.CSSProperties,
  portItem: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "3px 6px",
    background: THEME.bg.elevated,
    borderRadius: THEME.radius.sm,
  } as React.CSSProperties,
  portDot: {
    width: 6,
    height: 6,
    borderRadius: "50%",
  } as React.CSSProperties,
  portLabel: {
    fontSize: 10,
    color: THEME.text.primary,
    flex: 1,
  } as React.CSSProperties,
  previewContent: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 10,
  } as React.CSSProperties,
  previewPlaceholder: {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    background: THEME.bg.elevated,
    borderRadius: THEME.radius.md,
    border: `1px dashed ${THEME.border.default}`,
  } as React.CSSProperties,
  previewText: {
    background: THEME.bg.elevated,
    borderRadius: THEME.radius.md,
    padding: 10,
    border: `1px solid ${THEME.border.default}`,
  } as React.CSSProperties,
  previewLabel: {
    fontSize: 10,
    color: THEME.text.secondary,
    marginBottom: 4,
  } as React.CSSProperties,
  previewValue: {
    fontSize: 11,
    color: THEME.text.primary,
    fontFamily: "monospace",
    wordBreak: "break-all",
  } as React.CSSProperties,
};