import { useState, useEffect, useCallback, useRef } from "react";

export interface Collaborator {
  id: string;
  name: string;
  color: string;
  cursor: { x: number; y: number };
  selection?: string[];
}

interface CollaborationState {
  collaborators: Collaborator[];
  isCollaborating: boolean;
  userId: string;
  userName: string;
}

export function useCollaboration(initialUserId: string, initialUserName: string) {
  const [state, setState] = useState<CollaborationState>({
    collaborators: [],
    isCollaborating: false,
    userId: initialUserId,
    userName: initialUserName,
  });
  const [ws, setWs] = useState<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    
    const socket = new WebSocket(wsUrl);
    socket.onopen = () => {
      socket.send(JSON.stringify({
        type: "join",
        userId: initialUserId,
        userName: initialUserName,
      }));
    };
    
    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        switch (msg.type) {
          case "cursor_move":
            setState(s => ({
              ...s,
              collaborators: s.collaborators.map(c => 
                c.id === msg.userId 
                  ? { ...c, cursor: msg.cursor } 
                  : c
              ).concat(
                !s.collaborators.find(c => c.id === msg.userId)
                  ? [{
                      id: msg.userId,
                      name: msg.userName,
                      color: msg.userColor,
                      cursor: msg.cursor,
                    }]
                  : []
              ),
            }));
            break;
          case "user_join":
            setState(s => ({
              ...s,
              collaborators: [...s.collaborators, {
                id: msg.userId,
                name: msg.userName,
                color: msg.userColor,
                cursor: { x: -100, y: -100 },
              }],
            }));
            break;
          case "user_leave":
            setState(s => ({
              ...s,
              collaborators: s.collaborators.filter(c => c.id !== msg.userId),
            }));
            break;
          case "workflow_update":
            // Handle workflow sync
            break;
        }
      } catch (e) {
        console.error("Failed to parse WS message:", e);
      }
    };
    
    socket.onclose = () => {
      // Reconnect after delay
      reconnectTimer.current = setTimeout(connect, 3000);
    };
    
    setWs(socket);
  }, [initialUserId, initialUserName]);

  const disconnect = useCallback(() => {
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    ws?.close();
  }, [ws]);

  const sendCursorMove = useCallback((x: number, y: number) => {
    ws?.send(JSON.stringify({
      type: "cursor_move",
      userId: initialUserId,
      userName: initialUserName,
      cursor: { x, y },
      userColor: state.userId,
    }));
  }, [ws, initialUserId, initialUserName, state.userId]);

  useEffect(() => {
    connect();
    return disconnect;
  }, [connect, disconnect]);

  return {
    ...state,
    sendCursorMove,
    isCollaborating: ws?.readyState === WebSocket.OPEN,
  };
}
