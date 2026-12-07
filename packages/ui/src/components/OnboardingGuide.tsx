import React, { useState, useEffect } from "react";
import { THEME } from "../theme/index.ts";
import { Icon } from "./Icon.tsx";

const ONBOARDING_STEPS = [
  {
    target: "settings-btn",
    title: "① 先填 API Key（只做一次）",
    desc: "点右侧「设置」→ 选一家服务商 → 粘贴 Key → 点「测试」，看到绿色就说明能用了。",
    icon: "key",
  },
  {
    target: "node-sidebar",
    title: "② 选一套模板，换成你的货",
    desc: "左侧「工作流」里已经备好白底主图 / 场景图 / 卖点图 / 模特图。点开一套，再双击「素材输入」上传你的商品照片。",
    icon: "image",
  },
  {
    target: "workflow-toolbar",
    title: "③ 点运行",
    desc: "按 Ctrl+Enter 或点「▶ 运行」。张数、尺寸会按你选的平台自动带出，不用手填。",
    icon: "▶️",
  },
  {
    target: "result-panel",
    title: "④ 挑图、打包下载",
    desc: "结果会出现在「结果墙」，可以标记哪张能用，也能一键打包成压缩包带走。",
    icon: "package",
  },
];

export function OnboardingGuide({ onComplete }: { onComplete?: () => void }) {
  const [currentStep, setCurrentStep] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
  const [highlightPos, setHighlightPos] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const modalRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const seen = localStorage.getItem("onboarding-seen");
    if (!seen) {
      setTimeout(() => setIsVisible(true), 500);
    }
  }, []);

  // 引导是全屏遮罩，会挡住所有点击；必须给一个退出键，否则用户会以为卡死
  useEffect(() => {
    if (!isVisible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setIsVisible(false);
        setHighlightPos(null);
        localStorage.setItem("onboarding-seen", "1");
        onComplete?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isVisible, onComplete]);

  // 高亮目标元素
  useEffect(() => {
    if (!isVisible) return;
    
    const step = ONBOARDING_STEPS[currentStep];
    const target = document.querySelector(`[data-role="${step.target}"]`);
    
    if (target) {
      const rect = target.getBoundingClientRect();
      setHighlightPos({
        x: rect.left,
        y: rect.top,
        w: rect.width,
        h: rect.height,
      });
    } else {
      // 如果找不到目标，居中显示高亮
      setHighlightPos({
        x: window.innerWidth / 2 - 100,
        y: window.innerHeight / 2 - 50,
        w: 200,
        h: 100,
      });
    }
  }, [currentStep, isVisible]);

  const close = () => {
    setIsVisible(false);
    setHighlightPos(null);
    localStorage.setItem("onboarding-seen", "1");
    onComplete?.();
  };

  const next = () => {
    if (currentStep < ONBOARDING_STEPS.length - 1) {
      setCurrentStep(s => s + 1);
    } else {
      close();
    }
  };

  const prev = () => {
    if (currentStep > 0) {
      setCurrentStep(s => s - 1);
    }
  };

  if (!isVisible) return null;

  const step = ONBOARDING_STEPS[currentStep];

  return (
    <>
      {/* 遮罩层 */}
      <div style={styles.overlay} onClick={close} />
      
      {/* 高亮区域 */}
      {highlightPos && (
        <div
          style={{
            position: "fixed",
            left: highlightPos.x,
            top: highlightPos.y,
            width: highlightPos.w,
            height: highlightPos.h,
            border: `3px solid ${THEME.color.accent}`,
            borderRadius: 8,
            boxShadow: `0 0 0 9999px rgba(0,0,0,0.7)`,
            zIndex: 9997,
            pointerEvents: "none",
          }}
        />
      )}
      
      {/* 引导模态框 */}
      <div ref={modalRef} style={styles.modal}>
        <div style={styles.header}>
          <span style={styles.title}>新手引导</span>
          <button style={styles.closeBtn} onClick={close}>×</button>
        </div>

        <div style={styles.body}>
          <div style={styles.stepIndicator}>
            {ONBOARDING_STEPS.map((_, i) => (
              <div key={i} style={{ ...styles.dot, ...(i === currentStep ? styles.dotActive : {}) }} />
            ))}
          </div>

          <div style={styles.stepContent}>
            <div style={styles.stepIcon}><Icon name={(step.icon as any) || "help"} size={20} /></div>
            <div style={styles.stepText}>
              <h3 style={styles.stepTitle}>{step.title}</h3>
              <p style={styles.stepDesc}>{step.desc}</p>
            </div>
          </div>
        </div>

        <div style={styles.footer}>
          <button style={styles.btnPrev} onClick={prev} disabled={currentStep === 0}>
            上一步
          </button>
          <button style={styles.btnNext} onClick={next}>
            {currentStep === ONBOARDING_STEPS.length - 1 ? "完成" : "下一步"}
          </button>
          <button style={styles.btnSkip} onClick={close} title="按 Esc 也可以关闭">
            跳过
          </button>
        </div>
      </div>
    </>
  );
}

const styles = {
  overlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(0,0,0,0.5)",
    zIndex: 9996,
  } as React.CSSProperties,
  btnSkip: {
    background: "transparent",
    border: "none",
    color: "#8b949e",
    fontSize: 12,
    cursor: "pointer",
    padding: "6px 8px",
    textDecoration: "underline",
  } as React.CSSProperties,
  modal: {
    position: "fixed",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    background: THEME.bg.card,
    border: `1px solid ${THEME.border.default}`,
    borderRadius: THEME.radius.xl,
    width: 420,
    maxWidth: "90vw",
    zIndex: 9999,
    boxShadow: THEME.shadow.lg,
  } as React.CSSProperties,
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    borderBottom: `1px solid ${THEME.border.default}`,
  } as React.CSSProperties,
  title: {
    fontSize: 16,
    fontWeight: 600,
    color: THEME.text.primary,
  } as React.CSSProperties,
  closeBtn: {
    background: "transparent",
    border: "none",
    color: THEME.text.muted,
    fontSize: 20,
    cursor: "pointer",
    padding: "0 4px",
  } as React.CSSProperties,
  body: {
    padding: 20,
  } as React.CSSProperties,
  stepIndicator: {
    display: "flex",
    justifyContent: "center",
    gap: 8,
    marginBottom: 20,
  } as React.CSSProperties,
  dot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    background: THEME.border.default,
    transition: "all 0.2s",
  } as React.CSSProperties,
  dotActive: {
    background: THEME.color.accent,
    width: 24,
    borderRadius: 4,
  } as React.CSSProperties,
  stepContent: {
    display: "flex",
    gap: 16,
    alignItems: "flex-start",
  } as React.CSSProperties,
  stepIcon: {
    fontSize: 32,
    width: 48,
    height: 48,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: THEME.bg.elevated,
    borderRadius: THEME.radius.lg,
    flexShrink: 0,
  } as React.CSSProperties,
  stepText: {
    flex: 1,
  } as React.CSSProperties,
  stepTitle: {
    fontSize: 14,
    fontWeight: 600,
    color: THEME.text.primary,
    marginBottom: 4,
  } as React.CSSProperties,
  stepDesc: {
    fontSize: 12,
    color: THEME.text.secondary,
    lineHeight: 1.6,
  } as React.CSSProperties,
  footer: {
    display: "flex",
    justifyContent: "space-between",
    padding: "16px 20px",
    borderTop: `1px solid ${THEME.border.default}`,
  } as React.CSSProperties,
  btnPrev: {
    padding: "8px 16px",
    borderRadius: THEME.radius.md,
    border: `1px solid ${THEME.border.default}`,
    background: "transparent",
    color: THEME.text.secondary,
    fontSize: 13,
    cursor: "pointer",
    transition: "all 0.15s",
  } as React.CSSProperties,
  btnNext: {
    padding: "8px 20px",
    borderRadius: THEME.radius.md,
    border: "none",
    background: THEME.color.accent,
    color: "#fff",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    transition: "all 0.15s",
  } as React.CSSProperties,
};
