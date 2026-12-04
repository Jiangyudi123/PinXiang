import React from "react";
import { THEME } from "../theme/index.ts";
import { ERROR_REFERENCE, type ErrorReferenceItem } from "../data/errorReference.ts";

// 按 layer 分组渲染，每组一个表格
const GROUPS: { key: ErrorReferenceItem["layer"]; title: string }[] = [
  { key: "HTTP", title: "通用 HTTP 状态码" },
  { key: "厂商", title: "厂商业务码" },
  { key: "本地", title: "本地 / 前端错误" },
];

export function ErrorReferenceTable() {
  return (
    <div style={styles.wrapper}>
      <div style={styles.intro}>
        遇到数字报错时，在这里查对应的含义和处理方法。
        「来源层」标注了这是谁报的：HTTP 是网络层、厂商是特定服务商、本地是本系统自身。
      </div>
      {GROUPS.map(g => {
        const items = ERROR_REFERENCE.filter(e => e.layer === g.key);
        if (items.length === 0) return null;
        return (
          <div key={g.key} style={styles.group}>
            <div style={styles.groupTitle}>{g.title}</div>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={{ ...styles.th, width: 110 }}>码</th>
                  <th style={{ ...styles.th, width: 70 }}>来源层</th>
                  <th style={styles.th}>实际含义</th>
                  <th style={styles.th}>建议操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((e, i) => (
                  <tr key={i} style={styles.tr}>
                    <td style={{ ...styles.td, fontFamily: "Consolas, monospace", color: THEME.color.accent, fontWeight: 600 }}>
                      {e.code}
                      {e.source ? <div style={styles.source}>{e.source}</div> : null}
                    </td>
                    <td style={styles.td}>{e.layer}</td>
                    <td style={styles.td}>{e.meaning}</td>
                    <td style={styles.td}>{e.advice}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrapper: { display: "flex", flexDirection: "column", gap: 16 },
  intro: {
    fontSize: THEME.fontSize.sm,
    color: THEME.text.muted,
    lineHeight: 1.6,
  },
  group: { display: "flex", flexDirection: "column", gap: 8 },
  groupTitle: {
    fontSize: THEME.fontSize.base,
    fontWeight: 600,
    color: THEME.text.primary,
    marginBottom: 4,
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: THEME.fontSize.sm,
  },
  th: {
    textAlign: "left" as const,
    padding: "8px 10px",
    background: THEME.bg.secondary,
    color: THEME.text.muted,
    fontWeight: 600,
    borderBottom: `1px solid ${THEME.border.default}`,
    position: "sticky" as const,
    top: 0,
  },
  tr: {
    borderBottom: `1px solid ${THEME.border.default}40`,
  },
  td: {
    padding: "8px 10px",
    verticalAlign: "top" as const,
    color: THEME.text.primary,
    lineHeight: 1.5,
  },
  source: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.muted,
    marginTop: 2,
    fontWeight: 400,
  },
};
