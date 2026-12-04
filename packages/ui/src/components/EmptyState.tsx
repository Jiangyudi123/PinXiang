import React from "react";

export function EmptyState({ icon = "", text = "暂无数据" }: { icon?: string; text?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" as const, alignItems: "center", justifyContent: "center", padding: 30, gap: 8 }}>
      <div style={{ fontSize: 32 }}>{icon}</div>
      <div style={{ fontSize: 12, color: "#556" }}>{text}</div>
    </div>
  );
}
