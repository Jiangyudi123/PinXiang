import React from "react";
import { THEME } from "../theme/index.ts";
import type { Collaborator } from "../hooks/useCollaboration";

interface CollaboratorCursorProps {
  collaborator: Collaborator;
}

export function CollaboratorCursor({ collaborator }: CollaboratorCursorProps) {
  const { cursor, name, color } = collaborator;

  if (cursor.x < 0 || cursor.y < 0) return null;

  return (
    <div
      style={{
        position: "absolute",
        left: cursor.x,
        top: cursor.y,
        pointerEvents: "none",
        zIndex: 100,
        transition: "left 0.1s linear, top 0.1s linear",
      }}
    >
      {/* Cursor arrow */}
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <path
          d="M2 2L6 14L8.5 9.5L13 11L2 2Z"
          fill={color}
          stroke={THEME.bg.card}
          strokeWidth="1"
        />
      </svg>
      {/* Name badge */}
      <div
        style={{
          position: "absolute",
          left: 12,
          top: -4,
          background: color,
          color: "#fff",
          fontSize: 10,
          padding: "2px 6px",
          borderRadius: 4,
          whiteSpace: "nowrap",
          fontWeight: 500,
        }}
      >
        {name}
      </div>
    </div>
  );
}

interface CollaboratorListProps {
  collaborators: Collaborator[];
  currentUserId: string;
}

export function CollaboratorList({ collaborators, currentUserId }: CollaboratorListProps) {
  const colors = [
    "#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4",
    "#FFEAA7", "#DDA0DD", "#98D8C8", "#F7DC6F",
  ];

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span style={styles.title}>在线用户</span>
        <span style={styles.count}>{collaborators.length} 人</span>
      </div>
      <div style={styles.list}>
        {collaborators.map((c, i) => (
          <div key={c.id} style={{ ...styles.item, borderColor: colors[i % colors.length] }}>
            <div style={{ ...styles.avatar, background: colors[i % colors.length] }}>
              {c.name[0].toUpperCase()}
            </div>
            <span style={styles.name}>{c.name}</span>
            {c.id === currentUserId && (
              <span style={styles.selfBadge}>我</span>
            )}
          </div>
        ))}
        {collaborators.length === 0 && (
          <div style={styles.empty}>暂无其他用户</div>
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    position: "absolute",
    top: 60,
    right: 12,
    background: THEME.bg.card,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.lg,
    minWidth: 140,
    boxShadow: THEME.shadow.md,
    zIndex: 50,
  } as React.CSSProperties,
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 12px",
    borderBottom: `1px solid ${THEME.border.default}`,
  } as React.CSSProperties,
  title: {
    fontSize: THEME.fontSize.sm,
    fontWeight: 600,
    color: THEME.text.primary,
  } as React.CSSProperties,
  count: {
    fontSize: THEME.fontSize.xs,
    background: THEME.color.success + "33",
    color: THEME.color.success,
    padding: "1px 6px",
    borderRadius: 10,
  } as React.CSSProperties,
  list: {
    padding: 8,
    display: "flex",
    flexDirection: "column" as const,
    gap: 4,
  } as React.CSSProperties,
  item: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "4px 8px",
    borderRadius: THEME.radius.md,
    borderLeft: "3px solid",
    background: THEME.bg.secondary,
  } as React.CSSProperties,
  avatar: {
    width: 24,
    height: 24,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 12,
    fontWeight: 600,
    color: "#fff",
    flexShrink: 0,
  } as React.CSSProperties,
  name: {
    fontSize: THEME.fontSize.sm,
    color: THEME.text.primary,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  } as React.CSSProperties,
  selfBadge: {
    fontSize: THEME.fontSize.xs,
    background: THEME.color.info + "33",
    color: THEME.color.info,
    padding: "1px 4px",
    borderRadius: 4,
  } as React.CSSProperties,
  empty: {
    fontSize: THEME.fontSize.xs,
    color: THEME.text.muted,
    textAlign: "center" as const,
    padding: 8,
  } as React.CSSProperties,
};
