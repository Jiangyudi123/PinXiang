/**
 * Shared API helpers with unified error handling
 */

const API_BASE = "/api";

/**
 * 后端服务的地址。
 *
 * 正式运行时：界面就是后端发出的（同源），直接用当前地址，
 * 这样端口无论换成 4000 还是 4011 都不会拼错。
 * 开发时（vite 跑在 5173/3001）：后端固定在 4000。
 */
export function apiOrigin(): string {
  const p = typeof window !== "undefined" ? window.location.port : "";
  if (p === "5173" || p === "3001") return "http://127.0.0.1:4000";
  if (typeof window !== "undefined" && window.location.origin) return window.location.origin;
  return "http://127.0.0.1:4000";
}

interface ApiResponse<T> {
  data?: T;
  error?: string;
  status: number;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  try {
    const response = await fetch(API_BASE + url, {
      headers: { "Content-Type": "application/json", ...options.headers },
      ...options,
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      return { error: text || `HTTP ${response.status}`, status: response.status };
    }
    if (response.status === 204) return { data: undefined as T, status: 204 };
    const data = await response.json() as T;
    return { data, status: response.status };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Network error", status: 0 };
  }
}

/** Debounce utility for preventing rapid repeated submissions */
export function createDebounce<T extends (...args: any[]) => any>(fn: T, ms: number): T {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return ((...args: Parameters<T>) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  }) as T;
}

/** Execute with timeout */
export function withTimeout<T>(promise: Promise<T>, ms: number, errorMsg: string = "Request timeout"): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(errorMsg)), ms)
    ),
  ]);
}
