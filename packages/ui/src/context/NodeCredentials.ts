/**
 * 节点级 API Key / BaseURL 持久化到 localStorage
 * 刷新浏览器后自动恢复，无需重新填写
 */

const STORAGE_PREFIX = "aiwf_node_";

export function saveNodeCredentials(nodeId: string, apiKey: string, baseUrl: string) {
  try {
    if (apiKey || baseUrl) {
      localStorage.setItem(STORAGE_PREFIX + nodeId, JSON.stringify({ apiKey, baseUrl }));
    } else {
      localStorage.removeItem(STORAGE_PREFIX + nodeId);
    }
  } catch {
    // localStorage 不可用时静默失败
  }
}

export function loadNodeCredentials(nodeId: string): { apiKey: string; baseUrl: string } | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + nodeId);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearNodeCredentials(nodeId: string) {
  try {
    localStorage.removeItem(STORAGE_PREFIX + nodeId);
  } catch {
    // ignore
  }
}
