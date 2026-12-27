import WebSocket from "ws";

const URL_BASE = process.env.WS_URL || "ws://localhost:4000/ws?matchId=demo&since=0";
const CLIENTS = Number(process.env.CLIENTS || 50);

const latencies = [];
let connected = 0;

console.log(`Connecting ${CLIENTS} WS clients to ${URL_BASE}...`);

for (let i = 0; i < CLIENTS; i++) {
  const ws = new WebSocket(URL_BASE);
  ws.on("open", () => {
    connected++;
    if (connected === CLIENTS) {
      console.log(`All ${CLIENTS} clients connected! Measuring next ball fan-out...`);
    }
  });
  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.type === "ball" && msg.sentAt) {
      const diff = Date.now() - msg.sentAt;
      latencies.push(diff);
      if (latencies.length >= CLIENTS * 2) {
        const sorted = [...latencies].sort((a, b) => a - b);
        const p50 = sorted[Math.floor(sorted.length * 0.5)];
        const p95 = sorted[Math.floor(sorted.length * 0.95)];
        const max = sorted[sorted.length - 1];
        console.log(`Samples: ${sorted.length} | p50: ${p50}ms | p95: ${p95}ms | max: ${max}ms`);
        process.exit(0);
      }
    }
  });
}
