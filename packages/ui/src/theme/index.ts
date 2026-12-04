/**
 * 主题系统工具函数
 * 提供 CSS 变量查询和语义化颜色映射
 */

export const THEME = {
  // 背景 - ComfyUI 风格深色
  bg: {
    primary: "var(--bg-primary, #0d1117)",      // GitHub Dark
    secondary: "var(--bg-secondary, #161b22)",  // 面板背景
    card: "var(--bg-card, #21262d)",            // 节点卡片
    elevated: "var(--bg-elevated, #30363d)",    // 浮动元素
    input: "var(--bg-secondary, #161b22)",      // 兼容别名：输入框底色
  },

  // 边框
  border: {
    subtle: "var(--border-subtle, #30363d)",
    default: "var(--border-default, #484f58)",
    focus: "var(--border-focus, #58a6ff)",
  },

  // 文字
  text: {
    primary: "var(--text-primary, #e6edf3)",
    secondary: "var(--text-secondary, #8b949e)",
    muted: "var(--text-muted, #6e7681)",
    accent: "var(--text-accent, #58a6ff)",
  },

  // 状态色
  color: {
    success: "var(--color-success, #10b981)",
    warning: "var(--color-warning, #f59e0b)",
    error: "var(--color-error, #ef4444)",
    info: "var(--color-info, #3b82f6)",
    purple: "var(--color-purple, #8b5cf6)",
    accent: "var(--color-accent, #4f7cff)",
    primary: "var(--color-info, #3b82f6)",
    // 兼容别名：老代码里写成 THEME.color.textPrimary / textSecondary / running
    textPrimary: "var(--text-primary, #e6edf3)",
    textSecondary: "var(--text-secondary, #8b949e)",
    running: "var(--color-info, #3b82f6)",
  },

  // 节点颜色
  node: {
    start: "var(--node-start, #10b981)",
    input: "var(--node-input, #3b82f6)",
    model: "var(--node-model, #8b5cf6)",
    generate: "var(--node-generate, #f43f5e)",
    control: "var(--node-control, #f59e0b)",
    generic: "var(--node-generic, #4a90d9)",
  },

  // 数据类型颜色 - ComfyUI 风格
  dataType: {
    TEXT: "#FFD500",        // 金色 - 文本
    PROMPT: "#FFD500",      // 金色 - 提示词
    IMAGE: "#00BCD4",       // 青色 - 图像
    VIDEO: "#9C27B0",       // 紫色 - 视频
    AUDIO: "#4CAF50",       // 绿色 - 音频
    MODEL: "#8B5CF6",       // 蓝紫 - 模型
    PARAMS: "#FF9800",      // 橙色 - 参数
    NUMBER: "#607D8B",      // 钢蓝 - 数字
    BOOLEAN: "#795548",     // 棕色 - 布尔
    LATENT: "#EC4899",      // 粉红 - 潜在空间
    CONDITIONING: "#EF4444", // 红色 - 条件编码
    NOISE: "#EAB308",       // 黄色 - 噪声
    CONTROL: "#06B6D4",     // 青色 - 控制信号
    SAMPLER: "#3B82F6",     // 蓝色 - 采样器
    VAE: "#10B981",         // 翠绿 - VAE
  },

  // 阴影
  shadow: {
    sm: "var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.3))",
    md: "var(--shadow-md, 0 4px 12px rgba(0,0,0,0.4))",
    lg: "var(--shadow-lg, 0 8px 24px rgba(0,0,0,0.5))",
    glow: "var(--shadow-glow, 0 0 20px rgba(79,124,255,0.2))",
  },

  // 圆角
  radius: {
    sm: "var(--radius-sm, 4px)",
    md: "var(--radius-md, 8px)",
    lg: "var(--radius-lg, 12px)",
    xl: "var(--radius-xl, 16px)",
  },

  // 字体大小
  fontSize: {
    xs: "11px",
    sm: "12px",
    base: "14px",
    lg: "16px",
    xl: "18px",
  },
} as const;

/**
 * 主题预设
 */
export const THEMES = {
  midnight: {
    id: 'midnight',
    name: 'Midnight Blue',
    icon: '🌙',
    colors: {
      '--bg-primary': '#080c14',
      '--bg-secondary': '#0f1525',
      '--bg-card': '#161e2f',
      '--bg-elevated': '#1c2536',
      '--border-subtle': '#1e2a3a',
      '--border-default': '#2a3a5a',
      '--border-focus': '#4a90d9',
      '--text-primary': '#f0f4f8',
      '--text-secondary': '#8899aa',
      '--text-muted': '#4a5568',
      '--text-accent': '#4a90d9',
      '--color-success': '#10b981',
      '--color-warning': '#f59e0b',
      '--color-error': '#ef4444',
      '--color-info': '#3b82f6',
      '--color-purple': '#8b5cf6',
      '--color-accent': '#4f7cff',
      '--node-start': '#10b981',
      '--node-input': '#3b82f6',
      '--node-model': '#8b5cf6',
      '--node-generate': '#f43f5e',
      '--node-control': '#f59e0b',
      '--node-generic': '#4a90d9',
    } as const,
  },
  cyberpunk: {
    id: 'cyberpunk',
    name: 'Cyberpunk',
    icon: '🔮',
    colors: {
      '--bg-primary': '#0d0d1a',
      '--bg-secondary': '#1a1a2e',
      '--bg-card': '#16213e',
      '--bg-elevated': '#0f3460',
      '--border-subtle': '#e94560',
      '--border-default': '#e94560',
      '--border-focus': '#ff6b6b',
      '--text-primary': '#f5f5f5',
      '--text-secondary': '#a0a0a0',
      '--text-muted': '#666666',
      '--text-accent': '#00ffd5',
      '--color-success': '#00ffd5',
      '--color-warning': '#ffaa00',
      '--color-error': '#ff0055',
      '--color-info': '#00a8ff',
      '--color-purple': '#bf00ff',
      '--color-accent': '#ff00aa',
      '--node-start': '#00ffd5',
      '--node-input': '#00a8ff',
      '--node-model': '#bf00ff',
      '--node-generate': '#ff0055',
      '--node-control': '#ffaa00',
      '--node-generic': '#00ffd5',
    } as const,
  },
  forest: {
    id: 'forest',
    name: 'Forest',
    icon: '🌲',
    colors: {
      '--bg-primary': '#0a1a0a',
      '--bg-secondary': '#1a2f1a',
      '--bg-card': '#243b24',
      '--bg-elevated': '#2d4a2d',
      '--border-subtle': '#4a7c59',
      '--border-default': '#6b8e6b',
      '--border-focus': '#8bc34a',
      '--text-primary': '#e8f5e9',
      '--text-secondary': '#a5d6a7',
      '--text-muted': '#66bb6a',
      '--text-accent': '#81c784',
      '--color-success': '#4caf50',
      '--color-warning': '#ff9800',
      '--color-error': '#e53935',
      '--color-info': '#1e88e5',
      '--color-purple': '#8e24aa',
      '--color-accent': '#00acc1',
      '--node-start': '#4caf50',
      '--node-input': '#1e88e5',
      '--node-model': '#8e24aa',
      '--node-generate': '#e53935',
      '--node-control': '#ff9800',
      '--node-generic': '#4caf50',
    } as const,
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset',
    icon: '🌅',
    colors: {
      '--bg-primary': '#1a0a0a',
      '--bg-secondary': '#2d1a1a',
      '--bg-card': '#3d2525',
      '--bg-elevated': '#4d3030',
      '--border-subtle': '#ff6b35',
      '--border-default': '#f7931e',
      '--border-focus': '#ffd23f',
      '--text-primary': '#fff5e6',
      '--text-secondary': '#e6c9a8',
      '--text-muted': '#99795c',
      '--text-accent': '#ff9f1c',
      '--color-success': '#00b894',
      '--color-warning': '#fdcb6e',
      '--color-error': '#e17055',
      '--color-info': '#74b9ff',
      '--color-purple': '#a29bfe',
      '--color-accent': '#fd79a8',
      '--node-start': '#00b894',
      '--node-input': '#74b9ff',
      '--node-model': '#a29bfe',
      '--node-generate': '#e17055',
      '--node-control': '#fdcb6e',
      '--node-generic': '#fd79a8',
    } as const,
  },
  arctic: {
    id: 'arctic',
    name: 'Arctic',
    icon: '❄️',
    colors: {
      '--bg-primary': '#f0f4f8',
      '--bg-secondary': '#e2e8f0',
      '--bg-card': '#ffffff',
      '--bg-elevated': '#f7fafc',
      '--border-subtle': '#cbd5e0',
      '--border-default': '#a0aec0',
      '--border-focus': '#4299e1',
      '--text-primary': '#1a202c',
      '--text-secondary': '#4a5568',
      '--text-muted': '#718096',
      '--text-accent': '#2b6cb0',
      '--color-success': '#38a169',
      '--color-warning': '#d69e2e',
      '--color-error': '#e53e3e',
      '--color-info': '#3182ce',
      '--color-purple': '#805ad5',
      '--color-accent': '#00b4d8',
      '--node-start': '#38a169',
      '--node-input': '#3182ce',
      '--node-model': '#805ad5',
      '--node-generate': '#e53e3e',
      '--node-control': '#d69e2e',
      '--node-generic': '#38a169',
    } as const,
  },
  monochrome: {
    id: 'monochrome',
    name: 'Monochrome',
    icon: '⚫',
    colors: {
      '--bg-primary': '#0a0a0a',
      '--bg-secondary': '#141414',
      '--bg-card': '#1e1e1e',
      '--bg-elevated': '#282828',
      '--border-subtle': '#333333',
      '--border-default': '#444444',
      '--border-focus': '#666666',
      '--text-primary': '#ffffff',
      '--text-secondary': '#aaaaaa',
      '--text-muted': '#666666',
      '--text-accent': '#dddddd',
      '--color-success': '#81c784',
      '--color-warning': '#ffb74d',
      '--color-error': '#e57373',
      '--color-info': '#64b5f6',
      '--color-purple': '#ba68c8',
      '--color-accent': '#4db6ac',
      '--node-start': '#81c784',
      '--node-input': '#64b5f6',
      '--node-model': '#ba68c8',
      '--node-generate': '#e57373',
      '--node-control': '#ffb74d',
      '--node-generic': '#90a4ae',
    } as const,
  },
} as const;

export type ThemeId = keyof typeof THEMES;

/**
 * 节点类型 -> 主题颜色映射
 */
export const NODE_TYPE_COLOR: Record<string, string> = {
  start: THEME.node.start,
  constant: THEME.node.control,
  material_input: THEME.node.input,
  prompt: THEME.node.model,
  params: THEME.node.model,
  model: THEME.node.model,
  llm: THEME.node.model,
  image_gen: THEME.node.generate,
  video_gen: THEME.node.generate,
  human_input: THEME.node.control,
  output: THEME.node.start,
  planner: THEME.node.model,
  optimization: THEME.node.control,
  api_execute: THEME.node.input,
  generic: THEME.node.generic,
};

/**
 * 节点类型 -> 语义化名称 */
export const NODE_TYPE_LABEL: Record<string, string> = {
  start: "开始",
  constant: "常量",
  material_input: "素材输入",
  prompt: "提示生成",
  params: "生成参数",
  model: "模型配置",
  llm: "LLM文本生成",
  image_gen: "图像参数",
  video_gen: "视频参数",
  human_input: "人工审核",
  output: "结果输出",
  planner: "AI规划",
  optimization: "优化调整",
  api_execute: "API调用",
  generic: "通用节点",
};

/**
 * 获取节点对应的主题颜色 */
export function getNodeColor(nodeType: string): string {
  return NODE_TYPE_COLOR[nodeType] ?? THEME.node.generic;
}

/**
 * 状态 -> 主题颜色映射
 */
export const STATUS_COLOR: Record<string, string> = {
  pending: THEME.color.warning,
  running: THEME.color.info,
  success: THEME.color.success,
  error: THEME.color.error,
  cancelled: THEME.text.muted,
  failed: THEME.color.error,
  paused: THEME.color.warning,
};

/**
 * 状态 -> 中文标签
 */
export const STATUS_LABEL: Record<string, string> = {
  pending: "等待中",
  running: "执行中",
  success: "成功",
  error: "失败",
  cancelled: "已取消",
  failed: "失败",
  paused: "暂停",
};

/**
 * 按钮样式生成器（语义化）
 */
export function btnStyle(
  disabled = false,
  variant: "primary" | "success" | "warning" | "error" | "ghost" = "primary"
): React.CSSProperties {
  const colors = {
    primary: THEME.color.accent,
    success: THEME.color.success,
    warning: THEME.color.warning,
    error: THEME.color.error,
    ghost: THEME.text.secondary,
  };

  return {
    padding: "4px 12px",
    borderRadius: THEME.radius.md,
    border: variant === "ghost" ? `1px solid ${THEME.border.default}` : "none",
    background: disabled
      ? "#333"
      : variant === "ghost"
      ? "transparent"
      : `${colors[variant]}22`,
    color: disabled ? "#555" : colors[variant],
    fontSize: 12,
    cursor: disabled ? "not-allowed" : "pointer",
    fontWeight: 500,
    transition: "all 0.15s",
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
  };
}

/**
 * 输入框样式? */
export function inputStyle(extra?: Partial<React.CSSProperties>): React.CSSProperties {
  return {
    background: THEME.bg.secondary,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.md,
    padding: "8px 10px",
    color: THEME.text.primary,
    fontSize: 13,
    outline: "none",
    ...extra,
  };
}

/**
 * 面板样式
 */
export function panelStyle(extra?: Partial<React.CSSProperties>): React.CSSProperties {
  return {
    background: THEME.bg.card,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.lg,
    boxShadow: THEME.shadow.md,
    ...extra,
  };
}
