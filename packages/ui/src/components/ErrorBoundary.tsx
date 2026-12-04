import React, { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error("[ErrorBoundary] Caught error:", error, errorInfo.componentStack);
    this.props.onError?.(error, errorInfo);
  }

  retry = (): void => {
    this.setState({ hasError: false, error: null });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div style={{
          display: "flex", flexDirection: "column" as const, alignItems: "center",
          justifyContent: "center", height: "100vh", background: "#0a0e1a", color: "#eee",
          fontFamily: "Inter, system-ui, sans-serif", padding: 20,
        }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}></div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "#e74c3c", marginBottom: 8 }}>
            应用遇到错误
          </div>
          <div style={{ fontSize: 13, color: "#888", marginBottom: 20, maxWidth: 400, textAlign: "center" as const }}>
            {import.meta.env.DEV === true
              ? this.state.error?.message ?? "Unknown error"
              : "Something went wrong. Please try again."}
          </div>
          <button
            onClick={this.retry}
            style={{
              padding: "10px 24px", borderRadius: 6, border: "none",
              background: "#4a90d9", color: "#fff", fontSize: 14,
              fontWeight: 600, cursor: "pointer",
            }}
          >
            重新加载
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}



