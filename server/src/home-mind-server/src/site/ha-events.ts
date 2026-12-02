/**
 * Home Assistant's changes of state, as they happen: one WebSocket held open
 * while someone listens (the applications' streams), shared by all of them,
 * opened again after a drop, closed when the last listener leaves.
 */
import type { SiteState } from "./router.js";

interface Socket {
  send(data: string): void;
  close(): void;
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void;
}

export interface HaEvents {
  /** Every change from now on; returns the way to stop listening. */
  subscribe(listener: (state: SiteState) => void): () => void;
}

export function createHaEvents(
  haUrl: string,
  token: string,
  open: (url: string) => Socket = (url) => new WebSocket(url) as unknown as Socket,
  { retryMs = 5000 }: { retryMs?: number } = {},
): HaEvents {
  const url = haUrl.replace(/\/+$/, "").replace(/^http/, "ws") + "/api/websocket";
  const listeners = new Set<(state: SiteState) => void>();
  let socket: Socket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const connect = () => {
    retry = undefined;
    if (!listeners.size || socket) return;
    const ws = open(url);
    socket = ws;
    const dropped = () => {
      if (socket !== ws) return;
      socket = undefined;
      if (listeners.size && !retry) retry = setTimeout(connect, retryMs);
    };
    ws.addEventListener("error", dropped);
    ws.addEventListener("close", dropped);
    ws.addEventListener("message", (event) => {
      let msg: { type?: string; event?: { event_type?: string; data?: { new_state?: SiteState | null } } };
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (msg.type === "auth_required") ws.send(JSON.stringify({ type: "auth", access_token: token }));
      else if (msg.type === "auth_invalid") ws.close();
      else if (msg.type === "auth_ok") ws.send(JSON.stringify({ id: 1, type: "subscribe_events", event_type: "state_changed" }));
      else if (msg.type === "event" && msg.event?.event_type === "state_changed") {
        const state = msg.event.data?.new_state;
        if (state && typeof state.entity_id === "string") for (const l of [...listeners]) l(state);
      }
    });
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      connect();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          if (retry) clearTimeout(retry);
          retry = undefined;
          const ws = socket;
          socket = undefined;
          try {
            ws?.close();
          } catch {
            /* already closed */
          }
        }
      };
    },
  };
}
