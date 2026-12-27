import type { Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { Ball } from "../models/Ball.js";

interface ClientState {
  ws: WebSocket;
  matchId: string;
  buffering: boolean;
  buffer: Array<{ seq: number; payload: string }>;
}

const clients = new Set<ClientState>();

export function attachWebSocketHub(server: Server): void {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", async (ws, req) => {
    const url = new URL(req.url || "/ws", "http://localhost");
    const matchId = url.searchParams.get("matchId") || "demo";
    const since = Number(url.searchParams.get("since") || "0");

    const client: ClientState = { ws, matchId, buffering: true, buffer: [] };
    clients.add(client);

    ws.on("close", () => clients.delete(client));
    ws.on("error", () => clients.delete(client));

    // Gap-free replay: DB rows first, then buffered live balls in strict seq order
    try {
      const missed = await Ball.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 }).lean();
      let maxSent = since;

      for (const b of missed) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ball", ...b, sentAt: Date.now() }));
          maxSent = Math.max(maxSent, b.seq);
        }
      }

      const pending = client.buffer.filter((m) => m.seq > maxSent).sort((a, b) => a.seq - b.seq);
      for (const m of pending) {
        if (ws.readyState === WebSocket.OPEN) ws.send(m.payload);
      }
      client.buffer = [];
      client.buffering = false;
    } catch {
      client.buffering = false;
    }
  });
}

export function broadcastToMatch(matchId: string, event: { type: string; seq?: number; [key: string]: unknown }): void {
  const payload = JSON.stringify({ ...event, sentAt: Date.now() });
  for (const c of clients) {
    if (c.matchId !== matchId || c.ws.readyState !== WebSocket.OPEN) continue;
    if (c.buffering && typeof event.seq === "number") {
      c.buffer.push({ seq: event.seq, payload });
    } else {
      c.ws.send(payload);
    }
  }
}
