declare module "ws" {
  export interface WebSocket {}
  export interface WebSocketServer {}
  export class WebSocketServer {
    constructor(opts: { noServer: boolean });
    handleUpgrade(req: any, socket: any, head: any, callback: (ws: WebSocket) => void): void;
    on(event: string, handler: (...args: any[]) => void): void;
    emit(event: string, ...args: any[]): void;
  }
  export class WebSocket {
    readyState: number;
    on(event: string, handler: (...args: any[]) => void): void;
    send(data: string): void;
  }
}