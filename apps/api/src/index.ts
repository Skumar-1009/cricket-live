import http from "http";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { healthRouter } from "./routes/health.js";
import { authRouter } from "./routes/auth.js";
import { matchesRouter } from "./routes/matches.js";
import { attachWebSocketHub } from "./services/wsHub.js";
import { ensureDemoMatch, startDemoSimulator } from "./services/simulator.js";

const app = express();
app.use(cors({ origin: env.corsOrigin }));
app.use(express.json({ limit: "1mb" }));

app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/matches", matchesRouter);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Route not found" });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("Unhandled API error:", err.message);
  res.status(500).json({ error: "Internal server error" });
});

async function start(): Promise<void> {
  await connectDB();
  await ensureDemoMatch();

  const server = http.createServer(app);
  attachWebSocketHub(server);
  startDemoSimulator();

  server.listen(env.port, () => {
    console.log(`Krikbuzz Live API + WS running on http://localhost:${env.port}`);
  });

  const shutdown = () => {
    console.log("Shutting down server...");
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});