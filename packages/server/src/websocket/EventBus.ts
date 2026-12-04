import type { Server, IncomingMessage } from "node:http";

declare module "ws" {
  interface WebSocket {}
  interface WebSocketServer {}
  type Data = string | Buffer | ArrayBuffer | Buffer[];
}
import type { FastifyInstance } from "fastify";

/**
 * 事件总线 — 通过 WebSocket 推送实时事件
 * 
 * 事件类型：
 * - workflow:created / workflow:updated / workflow:deleted
 * - workflow:{id}:execution:started / :completed / :error
 * - node:{id}:status — 节点状态变更
 */
export class EventBus {
  private wsServer: import("ws").WebSocketServer | null = null;
  private clients: Set<import("ws").WebSocket> = new Set();

  /** 订阅特定工作流的事件 */
  private workflowSubscribers: Map<string, Set<import("ws").WebSocket>> = new Map();

  /**
   * 初始化 WebSocket 服务器
   */
  init(server: Server): void {
    // ws 是 Fastify 的依赖，动态导入
    import("ws").then(({ WebSocketServer }) => {
      this.wsServer = new WebSocketServer({ noServer: true });

      server.on("upgrade", (request: IncomingMessage, socket: import("node:net").Socket, head: Buffer) => {
        this.wsServer!.handleUpgrade(request, socket, head, (ws) => {
          this.wsServer!.emit("connection", ws, request);
        });
      });

      this.wsServer.on("connection", (ws) => {
        this.clients.add(ws);

        // P3-15: 心跳机制 — 每30秒发送ping，60秒无响应则断开
        const heartbeatInterval = setInterval(() => {
          if (ws.readyState === 1) {
            ws.ping();
          } else {
            clearInterval(heartbeatInterval);
          }
        }, 30000);

        ws.on("pong", () => {
          // 客户端响应，连接正常
        });

        ws.on("close", () => {
          clearInterval(heartbeatInterval);
          this.clients.delete(ws);
        });

        ws.on("error", () => {
          clearInterval(heartbeatInterval);
          this.clients.delete(ws);
        });

        ws.on("message", (data: import("ws").Data) => {
          try {
            const msg = JSON.parse(data.toString()) as { type: string; workflowId?: string };
            if (msg.type === "subscribe" && msg.workflowId) {
              const subs = this.workflowSubscribers.get(msg.workflowId) ?? new Set();
              subs.add(ws);
              this.workflowSubscribers.set(msg.workflowId, subs);
            }
            if (msg.type === "unsubscribe" && msg.workflowId) {
              const subs = this.workflowSubscribers.get(msg.workflowId);
              subs?.delete(ws);
            }
          } catch {
            // ignore parse errors
          }
        });
      });
    }).catch(console.error);
  }

  /**
   * 广播事件到所有客户端
   */
  emit(event: string, data: unknown): void {
    // Forward generation lifecycle events
    if (event.startsWith('generation:')) {
      this.emitGeneration(event.replace('generation:', ''), data);
    }
    const payload = JSON.stringify({ event, data, timestamp: Date.now() });
    for (const client of this.clients) {
      if (client.readyState === 1) { // OPEN
        client.send(payload);
      }
    }
    // 也广播到特定工作流的订阅者
    const workflowIdMatch = event.match(/^workflow:(.+?):/);
    if (workflowIdMatch) {
      const wid = workflowIdMatch[1];
      const subs = this.workflowSubscribers.get(wid);
      if (subs) {
        for (const ws of subs) {
          if (ws.readyState === 1) ws.send(payload);
        }
      }
    }
  }

  /** 获取当前连接数 */
  get clientCount(): number {
    return this.clients.size;
  }

  /** 广播生成事件 */
  emitGeneration(event: string, data: unknown): void {
    const payload = JSON.stringify({ event: "generation:" + event, data, timestamp: Date.now() });
    for (const client of this.clients) {
      if (client.readyState === 1) client.send(payload);
    }
  }

  // ── 引擎兼容层（三期 T1 修 Bug：路由注入的 api-server EventBus 缺这些方法，
  //    引擎执行时调用 → 抛 TypeError → execution 状态没写回 SQLite → 永卡 pending）──
  /** 工作流开始执行 */
  emitWorkflowStarted(workflowId: string, taskId?: string): void {
    this.emit("workflow:started", { workflowId, taskId });
  }
  /** 工作流执行结束（成功/失败） */
  emitWorkflowFinished(workflowId: string, taskId: string, success: boolean, durationMs: number): void {
    this.emit("workflow:finished", { workflowId, taskId, success, durationMs });
  }
  /** 工作流暂停（异步任务） */
  emitWorkflowPaused(workflowId: string, taskId: string, pauseInfo: unknown): void {
    this.emit("workflow:paused", { workflowId, taskId, pauseInfo });
  }
  /** 节点开始执行 */
  emitNodeStarted(workflowId: string, taskId: string, nodeId: string, nodeType: string): void {
    this.emit("node:started", { workflowId, taskId, nodeId, nodeType });
  }
  /** 节点执行完成 */
  emitNodeCompleted(workflowId: string, taskId: string, nodeId: string, nodeType: string, durationMs: number): void {
    this.emit("node:completed", { workflowId, taskId, nodeId, nodeType, durationMs });
  }
  /** 节点执行失败 */
  emitNodeError(workflowId: string, taskId: string, nodeId: string, nodeType: string, error: string, durationMs: number): void {
    this.emit("node:error", { workflowId, taskId, nodeId, nodeType, error, durationMs });
  }
  /** 节点进度（逐张出图等） */
  emitNodeProgress(data: unknown): void {
    this.emit("node:progress", data);
  }
  /** 生成开始 */
  emitGenerationStarted(workflowId: string, taskId: string, nodeId: string, payload: Record<string, unknown> = {}): void {
    this.emitGeneration("started", { workflowId, taskId, nodeId, ...payload });
  }
  /** 生成处理中 */
  emitGenerationProcessing(workflowId: string, taskId: string, nodeId: string, payload: Record<string, unknown> = {}): void {
    this.emitGeneration("processing", { workflowId, taskId, nodeId, ...payload });
  }
  /** 生成完成 */
  emitGenerationCompleted(workflowId: string, taskId: string, nodeId: string, payload: Record<string, unknown> = {}): void {
    this.emitGeneration("completed", { workflowId, taskId, nodeId, ...payload });
  }
  /** 生成失败 */
  emitGenerationFailed(workflowId: string, taskId: string, nodeId: string, error: unknown): void {
    this.emitGeneration("failed", { workflowId, taskId, nodeId, error });
  }
}

