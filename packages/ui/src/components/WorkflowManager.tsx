import React, { useState, useRef, useCallback } from "react";

interface Props {
  workflows: Array<{ id: string; name: string; updatedAt: string; nodeCount: number }>;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
}

export function WorkflowManager({ workflows, onLoad, onDelete }: Props) {
  const [search, setSearch] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredWorkflows = workflows.filter(w =>
    w.name.toLowerCase().includes(search.toLowerCase())
  );

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        if (data.nodes && data.edges) {
          const importEvent = new CustomEvent('workflow-import', { detail: data });
          window.dispatchEvent(importEvent);
        } else {
          alert("无效的工作流文件格式");
        }
      } catch {
        alert("JSON解析失败，请检查文件格式");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <div style={styles.container}>
      {/* 搜索框 */}
      <div style={styles.searchBox}>
        <span style={styles.searchIcon}>🔍</span>
        <input
          type="text"
          placeholder="搜索工作流..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={styles.searchInput}
        />
      </div>

      {/* 导入按钮 */}
      <button
        onClick={() => fileInputRef.current?.click()}
        style={styles.importBtn}
      >
        📂 导入JSON
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        style={{ display: "none" }}
        onChange={handleImportFile}
      />

      {/* 工作流列表 */}
      <div style={styles.list}>
        {filteredWorkflows.length === 0 ? (
          <div style={styles.empty}>
            <div style={styles.emptyIcon}>📁</div>
            <div style={styles.emptyText}>暂无工作流</div>
            <div style={styles.emptyHint}>导入JSON或新建工作流</div>
          </div>
        ) : (
          filteredWorkflows.map(workflow => (
            <div key={workflow.id} style={styles.workflowItem}>
              <div style={styles.workflowInfo} onClick={() => onLoad(workflow.id)}>
                <div style={styles.workflowHeader}>
                  <span style={styles.workflowName}>{workflow.name}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(workflow.id);
                    }}
                    style={styles.deleteBtn}
                  >
                    ×
                  </button>
                </div>
                <div style={styles.workflowMeta}>
                  <span>{workflow.nodeCount} 节点</span>
                  <span>·</span>
                  <span>{workflow.updatedAt}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 8,
    padding: "8px",
  } as React.CSSProperties,
  searchBox: {
    position: "relative" as const,
    display: "flex",
    alignItems: "center",
  } as React.CSSProperties,
  searchIcon: {
    position: "absolute" as const,
    left: 8,
    fontSize: 12,
    color: "#666",
  } as React.CSSProperties,
  searchInput: {
    width: "100%",
    background: "#222",
    border: "1px solid #555",
    borderRadius: 4,
    padding: "5px 8px 5px 26px",
    color: "#DDD",
    fontSize: 11,
    outline: "none",
  } as React.CSSProperties,
  importBtn: {
    width: "100%",
    padding: "6px",
    borderRadius: 4,
    border: "1px dashed #555",
    background: "#2a2a2a",
    color: "#888",
    fontSize: 11,
    cursor: "pointer",
    transition: "all 0.15s",
  } as React.CSSProperties,
  list: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 4,
    maxHeight: "calc(100vh - 200px)",
    overflowY: "auto" as const,
  } as React.CSSProperties,
  empty: {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 8,
    color: "#666",
    textAlign: "center" as const,
  } as React.CSSProperties,
  emptyIcon: {
    fontSize: 32,
    opacity: 0.5,
  } as React.CSSProperties,
  emptyText: {
    fontSize: 12,
    color: "#888",
  } as React.CSSProperties,
  emptyHint: {
    fontSize: 10,
    color: "#666",
  } as React.CSSProperties,
  workflowItem: {
    background: "#2a2a2a",
    border: "1px solid #444",
    borderRadius: 4,
    padding: "6px 8px",
    cursor: "pointer",
    transition: "all 0.15s",
  } as React.CSSProperties,
  workflowInfo: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 2,
  } as React.CSSProperties,
  workflowHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  } as React.CSSProperties,
  workflowName: {
    fontSize: 11,
    color: "#DDD",
    fontWeight: 500,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    maxWidth: "80%",
  } as React.CSSProperties,
  deleteBtn: {
    background: "transparent",
    border: "none",
    color: "#666",
    fontSize: 14,
    cursor: "pointer",
    padding: "0 4px",
    lineHeight: 1,
  } as React.CSSProperties,
  workflowMeta: {
    fontSize: 9,
    color: "#666",
    display: "flex",
    gap: 4,
    alignItems: "center",
  } as React.CSSProperties,
};