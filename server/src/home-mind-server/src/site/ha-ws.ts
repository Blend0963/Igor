/**
 * A short conversation with Home Assistant over its WebSocket: sign in, ask
 * a few questions, hang up. For what its REST interface does not give (the
 * dashboards, to begin with). No connection is kept open.
 */
export type HaAsk = (messages: readonly Record<string, unknown>[]) => Promise<unknown[]>;

interface Socket {
  send(data: string): void;
  close(): void;
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void;
}

/**
 * Answers come back in the order asked; a question Home Assistant refuses
 * gives `undefined` in its place. Rejects when the sign-in or the line fails.
 */
export function createHaAsk(haUrl: string, token: string, open: (url: string) => Socket = (url) => new WebSocket(url) as unknown as Socket, timeoutMs = 10000): HaAsk {
  const url = haUrl.replace(/\/+$/, "").replace(/^http/, "ws") + "/api/websocket";
  return (messages) =>
    new Promise<unknown[]>((resolve, reject) => {
      if (!messages.length) return resolve([]);
      const answers: unknown[] = new Array(messages.length).fill(undefined);
      let left = messages.length;
      let done = false;
      const socket = open(url);
      const finish = (err?: Error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try {
          socket.close();
        } catch {
          /* already closed */
        }
        if (err) reject(err);
        else resolve(answers);
      };
      const timer = setTimeout(() => finish(new Error("Home Assistant did not answer in time")), timeoutMs);
      socket.addEventListener("error", () => finish(new Error("Home Assistant's WebSocket failed")));
      socket.addEventListener("close", () => finish(new Error("Home Assistant hung up")));
      socket.addEventListener("message", (event) => {
        let msg: { type?: string; id?: number; success?: boolean; result?: unknown };
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (msg.type === "auth_required") socket.send(JSON.stringify({ type: "auth", access_token: token }));
        else if (msg.type === "auth_invalid") finish(new Error("Home Assistant refused the token"));
        else if (msg.type === "auth_ok") messages.forEach((m, i) => socket.send(JSON.stringify({ ...m, id: i + 1 })));
        else if (msg.type === "result" && typeof msg.id === "number" && msg.id >= 1 && msg.id <= messages.length) {
          if (msg.success) answers[msg.id - 1] = msg.result;
          if (--left === 0) finish();
        }
      });
    });
}
