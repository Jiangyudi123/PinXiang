import React from "react";

/**
 * 线性图标集
 *
 * 为什么要有这个：原来工具栏用 emoji（🚀 🗑 ▶ 🎨），在 Windows 上会被渲染成
 * 彩色表情，一眼就是网页/演示稿。换成统一描边的 SVG 图标，观感立刻正经。
 *
 * 用法：<Icon name="play" />，尺寸默认 15，颜色跟随 currentColor。
 */

export type IconName =
  | "play" | "trash" | "send" | "undo" | "redo" | "download" | "upload"
  | "expand" | "palette" | "settings" | "help" | "refresh" | "key"
  | "chart" | "image" | "fileText" | "clock" | "calendar"
  | "search" | "layers" | "workflow" | "panel" | "stop"
  | "check" | "alert" | "close" | "folder" | "package" | "edit" | "video" | "home";

const PATHS: Record<IconName, React.ReactNode> = {
  play: <path d="M5.5 3.5 L12 8 L5.5 12.5 Z" />,
  stop: <rect x="4.5" y="4.5" width="7" height="7" rx="1" />,
  trash: (
    <>
      <path d="M3 5h10" />
      <path d="M6.5 5V3.5h3V5" />
      <path d="M4.5 5l.6 7.2a1 1 0 0 0 1 .8h3.8a1 1 0 0 0 1-.8L11.5 5" />
    </>
  ),
  send: (
    <>
      <path d="M13 3 L7.5 8.5" />
      <path d="M13 3 L9.2 13 L7.5 8.5 L3 6.8 Z" />
    </>
  ),
  undo: (
    <>
      <path d="M6 4 L3 7 L6 10" />
      <path d="M3 7h6.5a3.5 3.5 0 0 1 0 7H7" />
    </>
  ),
  redo: (
    <>
      <path d="M10 4 L13 7 L10 10" />
      <path d="M13 7H6.5a3.5 3.5 0 0 0 0 7H9" />
    </>
  ),
  download: (
    <>
      <path d="M8 2.5v7" />
      <path d="M5.2 7 L8 9.8 L10.8 7" />
      <path d="M3 12.5h10" />
    </>
  ),
  upload: (
    <>
      <path d="M8 9.5v-7" />
      <path d="M5.2 5 L8 2.2 L10.8 5" />
      <path d="M3 12.5h10" />
    </>
  ),
  expand: (
    <>
      <path d="M6 3H3v3" />
      <path d="M10 3h3v3" />
      <path d="M13 10v3h-3" />
      <path d="M3 10v3h3" />
    </>
  ),
  palette: (
    <>
      <path d="M8 2.5a5.5 5.5 0 1 0 0 11c.9 0 1.3-.6 1.3-1.2 0-.7-.6-1-.6-1.7 0-.6.5-1 1.1-1h1A2.7 2.7 0 0 0 13.5 7C13.5 4.4 11 2.5 8 2.5Z" />
      <circle cx="6" cy="6" r=".9" />
      <circle cx="9.4" cy="5.4" r=".9" />
    </>
  ),
  settings: (
    <>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 2.2v1.4M8 12.4v1.4M2.2 8h1.4M12.4 8h1.4M3.9 3.9l1 1M11.1 11.1l1 1M12.1 3.9l-1 1M4.9 11.1l-1 1" />
    </>
  ),
  help: (
    <>
      <circle cx="8" cy="8" r="5.8" />
      <path d="M6.4 6.2a1.7 1.7 0 1 1 2.4 1.6c-.5.3-.8.7-.8 1.2v.4" />
      <circle cx="8" cy="11.4" r=".6" fill="currentColor" stroke="none" />
    </>
  ),
  refresh: (
    <>
      <path d="M13 8a5 5 0 1 1-1.6-3.7" />
      <path d="M13 3v3.2h-3.2" />
    </>
  ),
  key: (
    <>
      <circle cx="5.5" cy="10.5" r="2.2" />
      <path d="M7.2 9 L12.5 3.7" />
      <path d="M10.4 5.8 L12 7.4" />
    </>
  ),
  chart: (
    <>
      <path d="M3 12.5V9" />
      <path d="M6.3 12.5V5.5" />
      <path d="M9.7 12.5V7.5" />
      <path d="M13 12.5V3.8" />
    </>
  ),
  image: (
    <>
      <rect x="2.5" y="3.5" width="11" height="9" rx="1.4" />
      <circle cx="6" cy="6.6" r="1" />
      <path d="M3.2 11.2 L6.6 8.4 L9 10.4 L11 8.6 L12.6 10.2" />
    </>
  ),
  fileText: (
    <>
      <path d="M9 2.5H4.6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h6.8a1 1 0 0 0 1-1V5.9Z" />
      <path d="M9 2.5v3.4h3.4" />
      <path d="M5.6 8.6h4.8M5.6 10.8h3.2" />
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="5.8" />
      <path d="M8 4.8V8l2.2 1.4" />
    </>
  ),
  calendar: (
    <>
      <rect x="2.6" y="3.6" width="10.8" height="9.6" rx="1.2" />
      <path d="M2.6 6.4h10.8" />
      <path d="M5.6 2.4v2M10.4 2.4v2" />
    </>
  ),
  search: (
    <>
      <circle cx="7.2" cy="7.2" r="4" />
      <path d="M10.2 10.2 L13 13" />
    </>
  ),
  layers: (
    <>
      <path d="M8 2.6 L13.4 5.4 L8 8.2 L2.6 5.4 Z" />
      <path d="M2.6 8.4 L8 11.2 L13.4 8.4" />
    </>
  ),
  workflow: (
    <>
      <rect x="2.6" y="2.8" width="4" height="3.6" rx="1" />
      <rect x="9.4" y="9.6" width="4" height="3.6" rx="1" />
      <path d="M4.6 6.4v3.4a1 1 0 0 0 1 1h3.8" />
    </>
  ),
  panel: (
    <>
      <rect x="2.6" y="3.2" width="10.8" height="9.6" rx="1.4" />
      <path d="M10 3.2v9.6" />
    </>
  ),
  home: (
    <>
      <path d="M2.6 7.4 L8 2.8 L13.4 7.4" />
      <path d="M4.2 6.6v6.2h7.6V6.6" />
    </>
  ),
  check: <path d="M3.2 8.4 L6.4 11.4 L12.8 4.8" />,
  alert: (
    <>
      <path d="M8 2.8 L14 13 H2 Z" />
      <path d="M8 6.6v3" />
      <circle cx="8" cy="11.4" r=".55" fill="currentColor" stroke="none" />
    </>
  ),
  close: <path d="M4 4 L12 12 M12 4 L4 12" />,
  folder: (
    <>
      <path d="M2.4 5.2a1 1 0 0 1 1-1h3l1.4 1.6h4.8a1 1 0 0 1 1 1v6.4a1 1 0 0 1-1 1H3.4a1 1 0 0 1-1-1Z" />
    </>
  ),
  package: (
    <>
      <path d="M8 2.6 L13.4 5.2v5.6L8 13.4 2.6 10.8V5.2Z" />
      <path d="M2.6 5.2 L8 7.8 L13.4 5.2" />
      <path d="M8 7.8v5.6" />
    </>
  ),
  edit: (
    <>
      <path d="M10.6 2.8 L13.2 5.4 L6.2 12.4 L3 13 L3.6 9.8 Z" />
      <path d="M9.4 4 L12 6.6" />
    </>
  ),
  video: (
    <>
      <rect x="2.4" y="4.4" width="7.6" height="7.2" rx="1.2" />
      <path d="M10 7.2 L13.4 5.4v5.2L10 8.8" />
    </>
  ),
};

export function Icon({ name, size = 15, style }: { name: IconName; size?: number; style?: React.CSSProperties }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flex: "0 0 auto", verticalAlign: "-2px", ...style }}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

/** 把旧代码里遗留的 emoji 字符串映射成线性图标，避免逐个文件改写数据结构 */
const EMOJI_MAP: Record<string, IconName> = {
  "🗑": "trash", "📊": "chart", "🖼": "image", "🖼️": "image", "📝": "fileText",
  "⏳": "clock", "📅": "calendar", "📋": "fileText", "⚙": "settings", "⚙️": "settings",
  "📥": "download", "📤": "upload", "📦": "package", "🔑": "key",
  "✅": "check", "⚠": "alert", "⚠️": "alert", "❌": "close", "✕": "close",
  "📁": "folder", "📂": "folder", "🔍": "search", "✏": "edit", "✏️": "edit",
  "🎬": "video", "▶": "play", "⛶": "expand", "🎨": "palette", "❓": "help",
};

export function EmojiIcon({ name, size = 14, style }: { name?: string; size?: number; style?: React.CSSProperties }) {
  const icon = name ? EMOJI_MAP[name] : undefined;
  if (!icon) return <span style={{ fontSize: size }}>{name ?? null}</span>;
  return <Icon name={icon} size={size} style={style} />;
}
