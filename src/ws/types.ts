// ── WebSocket message types (matches existing chat.js format) ─────────────────

export type WSIncoming =
  | {
      type: "message";
      client_message_id?: string;
      display_message?: string;
      render_on_start?: boolean;
      message: string;
      conversation_id?: string;
      project_id?: string;
      turbo_mode?: boolean;
      instant_mode?: boolean;
      user_role?: string;
      file?: { id?: string; name?: string; type?: string; size?: number };
      file_data?: { id?: string; name?: string; type?: string; size?: number };
      files?: Array<{ id?: string; name?: string; type?: string; size?: number }>;
    }
  | { type: "queue_remove" | "queue_steer"; id: string }
  | { type: "stop_generation"; conversation_id?: string }
  | { type: "heartbeat_ack" }
  | { type: "sync_state"; conversation_id?: string };

export type WSOutgoing =
  | { type: "ai_chunk"; chunk: string; isFinal: boolean; conversationId?: string; projectId?: string; isNotification?: boolean; notificationType?: string; functionName?: string; contentChunk?: string; isComplete?: boolean; fileId?: string; fileName?: string; fileType?: string }
  | { type: "chat_history"; messages: ChatHistoryMessage[] }
  | { type: "heartbeat" }
  | { type: "stop_confirmed" }
  | { type: "sync_state_response"; is_streaming: boolean; conversation_id?: string }
  | { type: "error"; message: string }
  | { type: "token_usage_updated" }
  | { type: "document_stream"; documentType: string; name?: string; content: string; isFinal: boolean }
  | { type: "conversation_created"; conversationId: string }
  | { type: "conversation_title"; conversationId: string; title: string };

export interface ChatHistoryMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: Date | null;
  activity_trail?: Array<{ text: string; tool?: string; warning?: boolean; afterText?: number }> | null;
  end_reason?: string | null;
  is_partial?: boolean;
}

// Per-connection state
export interface WsConnection {
  ws: import("bun").ServerWebSocket<WsData>;
  userId: string;
  conversationId?: string;
  projectId?: string;
  isStreaming: boolean;
  stopRequested: boolean;
  abortController?: AbortController;
  /** Why an in-flight turn was aborted: "disconnect" | "stopped" | "timeout". */
  endReason?: string;
}

// Data stored on the Bun WebSocket object
export interface WsData {
  sessionId: string;
  userId: string;
  conversationId?: string;
  projectId?: string;
  /** A chat socket opened in LFG Desktop or a browser: decides where its turns run. */
  surface?: import("../services/surface.ts").Surface;
  /** Set for LFG Desktop runner sockets (/ws/runner), which bypass the chat handlers. */
  runner?: { deviceId: string; deviceName: string };
  /** Set for whiteboard sockets (/ws/board), which are handled by services/whiteboards/live.ts. */
  board?: import("../services/whiteboards/live.ts").PeerInfo & { peer?: import("../services/whiteboards/live.ts").Peer };
  /** Set for a meeting-bot seat's screen relay (/ws/meeting-bot-screen); see services/meetings/screen-relay.ts. */
  screen?: import("../services/meetings/screen-relay.ts").ScreenRelay;
}
