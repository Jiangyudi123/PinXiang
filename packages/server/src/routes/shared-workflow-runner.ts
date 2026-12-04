import { NodeRegistry, WorkflowEngine, ExecutionStatus } from "pinxiang-core";
import { registerAllNodeTypes, ensureProvidersRegistered } from "./node-registration.ts";
import { localizeBatchImages } from "../storage/GeneratedImageCache.ts";
import fs from "node:fs";
import path from "node:path";

// ── 执行日志文件化（诊断用）：把 [WorkflowExec] 每一步同时写进 run_4000.log ──
// 黑窗口控制台输出在 agent 侧不可读；这里 tee 一份到固定路径，便于定位 /run 卡 pending 的卡点。
const EXEC_LOG_FILE =
  process.env.WORKFLOW_EXEC_LOG || path.join(process.cwd(), "data", "workflow_exec.log");
function execLog(line: string): void {
  try { fs.appendFileSync(EXEC_LOG_FILE, `[${new Date().toISOString()}] ${line}\n`); } catch { /* 写日志失败不影响主流程 */ }
}

/**
 * 把执行结果里的远程生成图 URL 本地化（缓存到 /generated 静态目录），
 * 让前端结果墙 <img> 走本地回环，不再一张张拉 Agnes 云端 CDN（实测国内 7~17s/张）。
 * 失败不影响主流程：保留原 URL，只是慢一点。
 */
async function localizeImageResults(result: any): Promise<void> {
  try {
    const nr = result?.nodeResults;
    if (!nr) return;
    const entries: Array<[string, Map<string, unknown> | Record<string, unknown>]> =
      nr instanceof Map ? Array.from(nr.entries()) : Object.entries(nr || {});
    for (const [, nodeResults] of entries) {
      const ports: Array<Record<string, any>> =
        nodeResults instanceof Map ? Array.from(nodeResults.values()) as any : Object.values(nodeResults || {});
      for (const pr of ports) {
        const images = pr?.value?.images;
        if (Array.isArray(images) && images.length > 0) {
          await localizeBatchImages(images as Array<Record<string, unknown>>);
        }
      }
    }
  } catch (e: unknown) {
    console.warn("[WorkflowExec] 图片本地化失败（不影响出图主流程）:", e instanceof Error ? e.message : e);
  }
}

/**
 * 通用工作流异步执行函数
 * 供 workflows.ts / webhooks.ts / tasks.ts 共享
 */
export async function runWorkflowAsync(
  workflow: any,
  execRecord: any,
  execStore: any,
  coreEventBus: any,
  overrides?: Record<string, Record<string, unknown>>,
  atm?: any,
): Promise<void> {
  console.log('[WorkflowExec] Starting workflow execution, workflowId:', workflow.id, 'executionId:', execRecord.executionId);
  execLog('Starting workflow execution, workflowId: ' + workflow.id + ' executionId: ' + execRecord.executionId + ' overridesKeys=' + (overrides ? Object.keys(overrides).join(',') : 'none'));
  try {
    registerAllNodeTypes();
    console.log('[WorkflowExec] Node types registered');
    execLog('Node types registered');
    ensureProvidersRegistered();
    console.log('[WorkflowExec] Providers registered');
    execLog('Providers registered');
    const engine = new WorkflowEngine(NodeRegistry.getInstance(), coreEventBus);
    if (atm) engine.setAsyncTaskManager(atm);
    console.log('[WorkflowExec] Engine created');
    execLog('Engine created, calling engine.execute...');

    const result = await engine.execute(workflow, overrides);
    console.log('[WorkflowExec] Execution completed, status:', result.workflowState.status, 'success:', result.success);
    execLog('engine.execute returned, status=' + result.workflowState.status + ' success=' + result.success + ' nodeStates=' + (result.workflowState?.nodeIdStates?.size ?? '?') + ' errors=' + JSON.stringify(result.errors || []).slice(0, 500));
    // 远程生成图本地化（前 4 张等待完成，其余后台继续；失败不影响主流程）
    await localizeImageResults(result);
    execLog('localize done, updating execStore...');
    execStore.update(execRecord.executionId, (record: any) => {
      record.status = result.workflowState.status;
      record.completedAt = result.workflowState.completedAt;
      record.durationMs = result.workflowState.completedAt
        ? result.workflowState.completedAt - record.startedAt
        : undefined;
      record.errors = result.errors;
      record.nodeIdStates = result.workflowState.nodeIdStates;
      record.nodeResults = result.nodeResults;
      record.progress = result.success ? 100 : (record.progress || 0);
      // 修复: 将 nodeIdStates 和 nodeResults 写入执行记录
      if (result.workflowState?.nodeIdStates) {
        record.nodeIdStates = result.workflowState.nodeIdStates;
      }
      if (result.nodeResults) {
        record.nodeResults = result.nodeResults;
      }
      record.progress = result.success ? 100 : (record.progress || 0);
    });
    // 修复「结果无法保存」：nodeResults 是 Map（不可 JSON 序列化），上面直接写会让
    // execStore 的 Map 与 JSON 记录两份数据不同步——GET /api/executions/:id 序列化时 n7 丢图。
    // 这里把同一份 images 的 Map 版 + 对象版双写到该 execution，保证 GET 取回即有图。
    try {
      const nr = result.nodeResults;
      if (nr instanceof Map && nr.size > 0) {
        const objMap: Record<string, any> = {};
        for (const [nid, v] of nr.entries()) objMap[nid] = v;
        execStore.update(execRecord.executionId, (record: any) => {
          // 对象版（供 GET 端点 JSON 序列化 / 前端 zip 下载读）
          record.nodeResults = record.nodeResults && !(record.nodeResults instanceof Map)
            ? record.nodeResults
            : objMap;
          // Map 版合并（供本地化 / 单张重试读）
          const m: Map<string, Map<string, unknown>> = record.nodeResults instanceof Map ? record.nodeResults : new Map();
          for (const [nid, v] of nr.entries()) m.set(nid, v instanceof Map ? v : new Map(Object.entries(v || {})));
          record.nodeResults = m;
        });
        execLog('nodeResults dual-written to execStore (Map + object) for ' + execRecord.executionId);
      }
    } catch (e: unknown) {
      execLog('nodeResults 双写失败: ' + (e instanceof Error ? e.message : String(e)));
    }
    console.log('[WorkflowExec] Execution store updated');
  } catch (err) {
    console.error('[WorkflowExec] Execution failed:', err);
    execStore.update(execRecord.executionId, (record: any) => {
      record.status = ExecutionStatus.ERROR;
      record.error = err instanceof Error ? err.message : String(err);
      record.completedAt = Date.now();
    });
  }
}
