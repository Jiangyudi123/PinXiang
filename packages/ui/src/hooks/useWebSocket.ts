import { useState, useEffect, useRef, useCallback } from 'react';

interface WebSocketOptions {
  url: string;
  onMessage?: (data: any) => void;
  onError?: (error: Event) => void;
  onClose?: () => void;
  reconnectInterval?: number;
}

interface WebSocketState {
  connected: boolean;
  connectionState: 'connecting' | 'open' | 'closing' | 'closed';
  lastMessage?: any;
  reconnectCount: number;
}

export function useWebSocket(options: WebSocketOptions) {
  const {
    url,
    onMessage,
    onError,
    onClose,
    reconnectInterval = 3000,
  } = options;

  const [state, setState] = useState<WebSocketState>({
    connected: false,
    connectionState: 'closed',
    reconnectCount: 0,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isMountedRef = useRef(true);

  const connect = useCallback(() => {
    if (!isMountedRef.current) return;

    const ws = new WebSocket(url);
    wsRef.current = ws;

    setState(prev => ({ ...prev, connectionState: 'connecting' }));

    ws.onopen = () => {
      if (!isMountedRef.current) return;
      setState({
        connected: true,
        connectionState: 'open',
        reconnectCount: 0,
      });
    };

    ws.onmessage = (event) => {
      if (!isMountedRef.current) return;
      try {
        const data = JSON.parse(event.data);
        setState(prev => ({ ...prev, lastMessage: data }));
        onMessage?.(data);
      } catch (e) {
        onMessage?.(event.data);
      }
    };

    ws.onerror = (event) => {
      if (!isMountedRef.current) return;
      onError?.(event);
    };

    ws.onclose = (event) => {
      if (!isMountedRef.current) return;
      
      setState(prev => ({
        ...prev,
        connected: false,
        connectionState: event.wasClean ? 'closed' : 'connecting',
      }));

      onClose?.();

      // 尝试重连
      if (!event.wasClean && isMountedRef.current) {
        reconnectTimerRef.current = setTimeout(() => {
          setState(prev => ({ ...prev, reconnectCount: prev.reconnectCount + 1 }));
          connect();
        }, reconnectInterval);
      }
    };
  }, [url, onMessage, onError, onClose, reconnectInterval]);

  useEffect(() => {
    isMountedRef.current = true;
    connect();

    return () => {
      isMountedRef.current = false;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [connect]);

  const send = useCallback((data: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
    }
  }, []);

  const close = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
    }
  }, []);

  return {
    ...state,
    send,
    close,
    reconnect: connect,
  };
}

export interface LogEntry {
  id: string;
  timestamp: number;
  level: 'info' | 'warning' | 'error';
  message: string;
  nodeId?: string;
  nodeLabel?: string;
}

export function formatLogTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('zh-CN', { hour12: false });
}

export function getLogLevelIcon(level: string): string {
  switch (level) {
    case 'error': return '❌';
    case 'warning': return '⚠️';
    default: return 'ℹ️';
  }
}
