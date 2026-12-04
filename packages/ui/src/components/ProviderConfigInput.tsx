import React, { useState } from "react";
import { THEME } from "../theme/index.ts";

/**
 * ProviderConfigInput — 可复用的 API Key + BaseURL 紧凑输入组件
 * 用于嵌入到 PromptNode / ImageModelNode / VideoModelNode 等节点内部
 *
 * 设计原则：
 * - 总高度紧凑（~70px），适配节点卡片内部
 * - API Key 使用 password 类型，带显示/隐藏切换
 * - BaseURL 留空则使用 defaultBaseUrl
 * - 所有事件 stopPropagation，避免干扰 ReactFlow 画布操作
 * - 纯受控组件：状态由父组件管理
 */

interface ProviderConfigInputProps {
  apiKey?: string;
  baseUrl?: string;
  defaultBaseUrl?: string;
  providerLabel?: string;
  onChange: (config: { apiKey: string; baseUrl: string }) => void;
}

const ProviderConfigInput: React.FC<ProviderConfigInputProps> = ({
  apiKey = "",
  baseUrl = "",
  defaultBaseUrl = "",
  providerLabel = "",
  onChange,
}) => {
  const [showKey, setShowKey] = useState(false);

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "4px",
        padding: "6px 8px",
        background: THEME.bg.secondary,
        border: `1px solid ${THEME.border.subtle}`,
        borderRadius: THEME.radius.sm,
      }}
      onClick={stop}
      onMouseDown={stop}
    >
      {/* 标题行 */}
      {providerLabel && (
        <div
          style={{
            fontSize: "9px",
            fontWeight: 600,
            color: THEME.text.accent,
            textTransform: "uppercase",
            letterSpacing: "0.5px",
          }}
        >
          {providerLabel}
        </div>
      )}

      {/* API Key 输入行 */}
      <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
        <label
          style={{
            fontSize: "9px",
            color: THEME.text.muted,
            width: "42px",
            flexShrink: 0,
          }}
        >
          API Key
        </label>
        <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
          <input
            type={showKey ? "text" : "password"}
            value={apiKey}
            onChange={(e) => onChange({ apiKey: e.target.value, baseUrl })}
            placeholder={apiKey ? "" : "sk-..."}
            style={{
              width: "100%",
              boxSizing: "border-box",
              background: THEME.bg.card,
              border: `1px solid ${THEME.border.subtle}`,
              borderRadius: THEME.radius.sm,
              padding: "3px 22px 3px 6px",
              color: THEME.text.primary,
              fontSize: "10px",
              outline: "none",
              fontFamily: "monospace",
            }}
            onFocus={(e) => (e.currentTarget.style.borderColor = THEME.border.focus)}
            onBlur={(e) => (e.currentTarget.style.borderColor = THEME.border.subtle)}
          />
          {/* 显示/隐藏切换按钮 */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowKey(!showKey);
            }}
            style={{
              position: "absolute",
              right: "2px",
              top: "50%",
              transform: "translateY(-50%)",
              background: "none",
              border: "none",
              cursor: "pointer",
              fontSize: "10px",
              color: THEME.text.muted,
              padding: "2px",
              lineHeight: 1,
            }}
            title={showKey ? "隐藏" : "显示"}
          >
            {showKey ? "🙈" : "👁"}
          </button>
        </div>
      </div>

      {/* BaseURL 输入行 */}
      <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
        <label
          style={{
            fontSize: "9px",
            color: THEME.text.muted,
            width: "42px",
            flexShrink: 0,
          }}
        >
          BaseURL
        </label>
        <input
          type="text"
          value={baseUrl}
          onChange={(e) => onChange({ apiKey, baseUrl: e.target.value })}
          placeholder={defaultBaseUrl || "https://..."}
          style={{
            flex: 1,
            minWidth: 0,
            background: THEME.bg.card,
            border: `1px solid ${THEME.border.subtle}`,
            borderRadius: THEME.radius.sm,
            padding: "3px 6px",
            color: THEME.text.primary,
            fontSize: "10px",
            outline: "none",
            fontFamily: "monospace",
          }}
          onFocus={(e) => (e.currentTarget.style.borderColor = THEME.border.focus)}
          onBlur={(e) => (e.currentTarget.style.borderColor = THEME.border.subtle)}
        />
      </div>

      {/* 提示文字 */}
      {!apiKey && (
        <div style={{ fontSize: "8px", color: THEME.text.muted, paddingLeft: "46px" }}>
          留空使用全局配置
        </div>
      )}
    </div>
  );
};

export default ProviderConfigInput;
export { ProviderConfigInput };
