import React, { useState } from "react";
import { Icon } from "../components/Icon.tsx";

interface WorkflowPanelProps {
  onAddNode: (type: string) => void;
  workflows: any[];
  onLoad: (id: string) => void;
  onToggleTaskCenter: () => void;
  showTaskCenter: boolean;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  /** 切到「工作流」标签时重新拉取列表（接口新建的工作流无需重启即可见） */
  onShowWorkflows?: () => void;
}

type TabType = "nodes" | "workflows";
type CategoryFilter = "全部" | "输入" | "生成" | "输出";

const NODE_CATEGORIES: Array<{
  name: string;
  filterKey: CategoryFilter;
  nodes: Array<{ type: string; label: string; description?: string }>;
}> = [
  {
    name: "输入节点",
    filterKey: "输入",
    nodes: [
      { type: "start", label: "开始", description: "启动当前工作流" },
      { type: "material_input", label: "素材输入", description: "上传图片或视频" },
      { type: "prompt", label: "提示词", description: "手动输入 / 大模型生成 / 参考图反推" },
    ],
  },
  {
    name: "生成节点",
    filterKey: "生成",
    nodes: [
      { type: "image_model", label: "图像模型", description: "模型+参数一体化（输出尺寸/数量/清晰度）" },
      { type: "video_model", label: "视频模型", description: "模型+参数一体化（时长/帧率/输出尺寸）" },
      { type: "prompt_expand", label: "提示词生成", description: "承接分层卖点 → LLM 批量扩写完整提示词（产品身份锚定）" },
      { type: "product_identity", label: "产品特征向量化", description: "VLM 提取 5 类特征向量（颜色/形态/材质/比例/Logo），锁死 N 张图外观不漂移" },
      { type: "prompt_receiver", label: "提示词承接", description: "承接上游单条提示词（可视化），可手动编辑后下发" },
      { type: "image_batch_gen", label: "图像批量生成", description: "N 条提示词→N 路并发出 N 张图，只配支持批量并发的模型（1 份参数共用）" },
    ],
  },
  {
    name: "输出节点",
    filterKey: "输出",
    nodes: [
      { type: "output", label: "结果输出", description: "输出最终结果" },
      { type: "human_input", label: "人工审核", description: "等待人工确认" },
      { type: "result_wall", label: "结果墙", description: "把 N 张主图排成 3×5 格子，点哪张放大看哪张、想保存哪张存哪张" },
    ],
  },
];

const FILTERS: Array<{ key: CategoryFilter; label: string }> = [
  { key: "全部", label: "全部" },
  { key: "输入", label: "输入" },
  { key: "生成", label: "生成" },
  { key: "输出", label: "输出" },
];

export function WorkflowPanel({
  onAddNode, workflows, onLoad,
  onToggleTaskCenter, showTaskCenter,
  sidebarCollapsed, onToggleSidebar, onShowWorkflows
}: WorkflowPanelProps) {
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<CategoryFilter>("全部");
  const [activeTab, setActiveTab] = useState<TabType>("nodes");

  // 过滤节点
  const filteredNodes = NODE_CATEGORIES
    .filter(cat => activeFilter === "全部" || cat.filterKey === activeFilter)
    .map(cat => ({
      ...cat,
      nodes: cat.nodes.filter(n => 
        n.label.toLowerCase().includes(search.toLowerCase()) ||
        n.type.toLowerCase().includes(search.toLowerCase()) ||
        (n.description && n.description.toLowerCase().includes(search.toLowerCase()))
      )
    }))
    .filter(cat => cat.nodes.length > 0);

  // 计算总匹配数
  const totalMatchedNodes = filteredNodes.reduce((sum, cat) => sum + cat.nodes.length, 0);

  return (
    <div style={{
      width: sidebarCollapsed ? 50 : 200,
      background: "#0d1117",
      borderRight: "1px solid #30363d",
      display: "flex",
      flexDirection: "column" as const,
      transition: "width 0.2s ease",
      overflow: "hidden",
      zIndex: 50,
    }} data-role="node-sidebar">
      {/* 折叠按钮 */}
      <div style={{
        padding: "6px",
        borderBottom: "1px solid #30363d",
        display: "flex",
        justifyContent: "flex-end",
      }}>
        <button
          onClick={onToggleSidebar}
          style={{
            background: "transparent",
            border: "none",
            color: "#8b949e",
            cursor: "pointer",
            fontSize: 14,
            padding: "4px 6px",
            borderRadius: 4,
          }}
        >
          {sidebarCollapsed ? "▶" : "◀"}
        </button>
      </div>

      {!sidebarCollapsed && (
        <>
          {/* Tab切换 */}
          <div style={{
            display: "flex",
            borderBottom: "1px solid #30363d",
          }}>
            <button
              style={{
                flex: 1,
                padding: "6px 0",
                border: "none",
                borderBottom: activeTab === "nodes" ? "2px solid #58a6ff" : "2px solid transparent",
                background: "transparent",
                color: activeTab === "nodes" ? "#e6edf3" : "#8b949e",
                fontSize: 11,
                cursor: "pointer",
                transition: "all 0.15s",
              }}
              onClick={() => setActiveTab("nodes")}
            >
              节点库
            </button>
            <button
              style={{
                flex: 1,
                padding: "6px 0",
                border: "none",
                borderBottom: activeTab === "workflows" ? "2px solid #58a6ff" : "2px solid transparent",
                background: "transparent",
                color: activeTab === "workflows" ? "#e6edf3" : "#8b949e",
                fontSize: 11,
                cursor: "pointer",
                transition: "all 0.15s",
              }}
              onClick={() => { setActiveTab("workflows"); onShowWorkflows?.(); }}
            >
              工作流
              {workflows.length > 0 && (
                <span style={{
                  marginLeft: 4,
                  fontSize: 9,
                  background: "#1f6feb",
                  color: "#fff",
                  padding: "0 4px",
                  borderRadius: 8,
                }}>
                  {workflows.length}
                </span>
              )}
            </button>
          </div>

          {activeTab === "nodes" ? (
            <>
              {/* 搜索框 */}
              <div style={{ padding: "8px 10px" }}>
                <div style={{
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                }}>
                  <span style={{
                    position: "absolute",
                    left: 8,
                    color: "#6e7681",
                    fontSize: 11,
                  }}></span>
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索节点..."
                    style={{
                      width: "100%",
                      background: "#161b22",
                      border: "1px solid #30363d",
                      borderRadius: 4,
                      padding: "5px 8px 5px 26px",
                      color: "#e6edf3",
                      fontSize: 11,
                      outline: "none",
                    }}
                  />
                </div>
                {search && (
                  <div style={{
                    fontSize: 10,
                    color: "#6e7681",
                    marginTop: 4,
                    paddingLeft: 4,
                  }}>
                    找到 {totalMatchedNodes} 个节点
                  </div>
                )}
              </div>

              {/* 分类过滤器 */}
              <div style={{
                padding: "4px 10px",
                display: "flex",
                gap: 4,
                flexWrap: "wrap" as const,
                borderBottom: "1px solid #30363d",
              }}>
                {FILTERS.map(f => (
                  <button
                    key={f.key}
                    onClick={() => setActiveFilter(f.key)}
                    style={{
                      fontSize: 10,
                      padding: "2px 8px",
                      borderRadius: 10,
                      border: activeFilter === f.key ? "1px solid #58a6ff" : "1px solid #30363d",
                      background: activeFilter === f.key ? "#1f6feb22" : "transparent",
                      color: activeFilter === f.key ? "#58a6ff" : "#8b949e",
                      cursor: "pointer",
                      transition: "all 0.15s",
                      whiteSpace: "nowrap" as const,
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* 节点列表 - 只显示名称，无图标 */}
              <div style={{ flex: 1, overflowY: "auto" as const, padding: "4px" }}>
                {filteredNodes.length === 0 ? (
                  <div style={{
                    padding: "20px 10px",
                    textAlign: "center" as const,
                    color: "#6e7681",
                    fontSize: 11,
                  }}>
                    未找到匹配的节点
                  </div>
                ) : (
                  filteredNodes.map(category => (
                    <div key={category.name} style={{ marginBottom: 4 }}>
                      <div style={{
                        fontSize: 10,
                        fontWeight: 600,
                        color: "#6e7681",
                        textTransform: "uppercase" as const,
                        letterSpacing: 0.5,
                        padding: "4px 8px",
                      }}>
                        {category.name}
                      </div>
                      {category.nodes.map(node => (
                        <div
                          key={node.type}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData("application/workflow-node", node.type);
                            e.dataTransfer.effectAllowed = "copy";
                          }}
                          onClick={() => onAddNode(node.type)}
                          title={node.description || node.label}
                          style={{
                            padding: "5px 8px",
                            borderRadius: 4,
                            cursor: "grab",
                            transition: "background 0.15s",
                            borderLeft: "2px solid transparent",
                          }}
                          onMouseEnter={(e) => {
                            (e.currentTarget as HTMLDivElement).style.background = "#1f6feb22";
                            (e.currentTarget as HTMLDivElement).style.borderLeftColor = "#58a6ff";
                          }}
                          onMouseLeave={(e) => {
                            (e.currentTarget as HTMLDivElement).style.background = "transparent";
                            (e.currentTarget as HTMLDivElement).style.borderLeftColor = "transparent";
                          }}
                        >
                          <span style={{
                            fontSize: 11,
                            color: "#e6edf3",
                            display: "block",
                          }}>
                            {node.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))
                )}
              </div>

              {/* 任务中心按钮 */}
              <div style={{
                padding: "8px",
                borderTop: "1px solid #30363d",
              }}>
                <button
                  onClick={onToggleTaskCenter}
                  style={{
                    width: "100%",
                    padding: "6px",
                    borderRadius: 4,
                    border: "1px solid #30363d",
                    background: showTaskCenter ? "#1f6feb22" : "#161b22",
                    color: showTaskCenter ? "#58a6ff" : "#8b949e",
                    fontSize: 11,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    transition: "all 0.15s",
                  }}
                >
                  <span>任务中心</span>
                </button>
              </div>
            </>
          ) : (
            /* 工作流列表 */
            <div style={{ flex: 1, overflowY: "auto" as const, padding: "4px" }}>
              {workflows.length === 0 ? (
                <div style={{
                  display: "flex",
                  flexDirection: "column" as const,
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 20,
                  gap: 8,
                  color: "#6e7681",
                  textAlign: "center" as const,
                }}>
                  <div style={{ fontSize: 24, opacity: 0.5 }}>📁</div>
                  <div style={{ fontSize: 11 }}>暂无工作流</div>
                  <div style={{ fontSize: 10 }}>按 Ctrl+S 保存</div>
                </div>
              ) : (
                workflows.map(wf => (
                  <div
                    key={wf.id}
                    onClick={() => onLoad(wf.id)}
                    style={{
                      padding: "6px 8px",
                      borderRadius: 4,
                      cursor: "pointer",
                      transition: "background 0.15s",
                      marginBottom: 2,
                    }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLDivElement).style.background = "#1f6feb22";
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLDivElement).style.background = "transparent";
                    }}
                  >
                    <div style={{
                      fontSize: 11,
                      color: "#e6edf3",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}>
                      {wf.name}
                    </div>
                    <div style={{
                      fontSize: 9,
                      color: "#6e7681",
                      display: "flex",
                      gap: 4,
                    }}>
                      <span>{wf.nodeCount} 节点</span>
                      <span>·</span>
                      <span>{wf.updatedAt || wf.createdAt || "刚刚"}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
