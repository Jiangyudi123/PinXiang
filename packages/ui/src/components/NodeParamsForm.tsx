import React from "react";
import type { NodeDefinition } from "pinxiang-core";

interface Props {
  nodeDef?: NodeDefinition | null;
  params: Record<string, any>;
  onChange: (key: string, value: any) => void;
}

export function NodeParamsForm({ nodeDef, params, onChange }: Props) {
  const paramDefs = nodeDef?.params || [];

  if (paramDefs.length === 0) {
    return (
      <div style={styles.empty}>
        <div style={{ fontSize: 10, color: "#666" }}>无参数配置</div>
      </div>
    );
  }

  return (
    <div style={styles.form}>
      {paramDefs.map((p) => (
        <div key={p.key} style={styles.field}>
          <label style={styles.label}>
            {p.label || p.key}
            {p.required && <span style={styles.required}>*</span>}
          </label>

          {p.type === "number" ? (
            <input
              type="number"
              value={params[p.key] ?? (p as any).defaultValue ?? ""}
              onChange={(e) => onChange(p.key, parseFloat(e.target.value) || 0)}
              style={styles.input}
            />
          ) : p.options ? (
            <select
              value={params[p.key] ?? (p as any).defaultValue ?? ""}
              onChange={(e) => onChange(p.key, e.target.value)}
              style={styles.select}
            >
              {p.options.map((opt) => (
                <option key={String(opt.value)} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          ) : p.key.includes("url") || p.key.includes("link") ? (
            <input
              type="url"
              placeholder="https://..."
              value={params[p.key] ?? ""}
              onChange={(e) => onChange(p.key, e.target.value)}
              style={styles.input}
            />
          ) : (
            <input
              type="text"
              placeholder={p.label || p.key}
              value={params[p.key] ?? (p as any).defaultValue ?? ""}
              onChange={(e) => onChange(p.key, e.target.value)}
              style={styles.input}
            />
          )}

          {p.description && (
            <div style={styles.desc}>{p.description}</div>
          )}
        </div>
      ))}
    </div>
  );
}

const styles = {
  empty: {
    padding: "8px 0",
    textAlign: "center" as const,
  } as React.CSSProperties,
  form: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 8,
  } as React.CSSProperties,
  field: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 3,
  } as React.CSSProperties,
  label: {
    fontSize: 9,
    color: "#888",
    fontWeight: 600,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
    display: "flex",
    alignItems: "center",
    gap: 3,
  } as React.CSSProperties,
  required: {
    color: "#F44336",
    fontSize: 9,
  } as React.CSSProperties,
  input: {
    background: "#222",
    border: "1px solid #555",
    borderRadius: 3,
    padding: "4px 6px",
    color: "#DDD",
    fontSize: 11,
    outline: "none",
    width: "100%",
    transition: "border-color 0.15s",
  } as React.CSSProperties,
  select: {
    background: "#222",
    border: "1px solid #555",
    borderRadius: 3,
    padding: "4px 6px",
    color: "#DDD",
    fontSize: 11,
    outline: "none",
    width: "100%",
    cursor: "pointer",
  } as React.CSSProperties,
  desc: {
    fontSize: 9,
    color: "#666",
    lineHeight: 1.4,
  } as React.CSSProperties,
};