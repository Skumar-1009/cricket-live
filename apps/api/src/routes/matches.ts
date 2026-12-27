import { Router } from "express";
import { z } from "zod";
import { Match } from "../models/Match.js";
import { Ball } from "../models/Ball.js";
import { Prediction } from "../models/Prediction.js";
import { ChatMessage } from "../models/ChatMessage.js";
import { User } from "../models/User.js";
import { requireAuth, requireRole, type AuthRequest } from "../middleware/auth.js";
import { computeStats, formatOvers } from "../services/scorecard.js";
import { answerMatchQuestion, localModerationCheck } from "../services/ai.js";
import { broadcastToMatch } from "../services/wsHub.js";
import { simulateNextBall } from "../services/simulator.js";

export const matchesRouter = Router();

// Sliding window rate limiter: max 5 messages per 10s per user
const chatRateMap = new Map<string, number[]>();

matchesRouter.get("/", async (_req, res) => {
  const matches = await Match.find().sort({ createdAt: -1 }).lean();
  res.json({
    matches: matches.map((m) => ({
      ...m,
      overs: formatOvers(m.legalBalls),
    })),
  });
});

matchesRouter.get("/:id/balls", async (req, res) => {
  const since = Number(req.query.since || "0");
  const balls = await Ball.find({ matchId: req.params.id, seq: { $gt: since } }).sort({ seq: 1 }).lean();
  res.json({ balls });
});

matchesRouter.get("/:id/leaderboard", async (_req, res) => {
  const users = await User.find({}, { name: 1, points: 1 }).sort({ points: -1 }).limit(20).lean();
  res.json({
    leaderboard: users.map((u, idx) => ({ rank: idx + 1, name: u.name, points: u.points })),
  });
});

matchesRouter.post("/:id/predictions", requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    innings: z.number().int().min(1).default(1),
    over: z.number().int().min(0),
    bucket: z.enum(["0-5", "6-10", "11+"]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid prediction payload" });
    return;
  }

  const match = await Match.findOne({ matchId: req.params.id });
  if (!match) {
    res.status(404).json({ error: "Match not found" });
    return;
  }

  if (parsed.data.over <= match.currentOver) {
    res.status(409).json({ error: "Over already started or completed; predictions locked" });
    return;
  }

  try {
    const pred = await Prediction.create({
      userId: req.user!.userId,
      matchId: req.params.id,
      innings: parsed.data.innings,
      over: parsed.data.over,
      bucket: parsed.data.bucket,
    });
    res.status(201).json({ prediction: pred });
  } catch (err: unknown) {
    if ((err as { code?: number })?.code === 11000) {
      res.status(409).json({ error: "You already predicted this over" });
      return;
    }
    res.status(500).json({ error: "Failed to save prediction" });
  }
});

matchesRouter.post("/:id/chat", requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({ text: z.string().min(1).max(280) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Message text required (max 280 chars)" });
    return;
  }

  const userId = req.user!.userId;
  const now = Date.now();
  const history = (chatRateMap.get(userId) || []).filter((ts) => now - ts < 10_000);
  if (history.length >= 5) {
    res.status(429).json({ error: "Rate limit exceeded: max 5 messages per 10 seconds" });
    return;
  }
  history.push(now);
  chatRateMap.set(userId, history);

  if (localModerationCheck(parsed.data.text)) {
    res.status(422).json({ error: "Message blocked by moderation policy" });
    return;
  }

  const msg = await ChatMessage.create({
    matchId: req.params.id,
    userId,
    userName: req.user!.name,
    text: parsed.data.text.trim(),
  });

  broadcastToMatch(req.params.id, { type: "chat", message: msg.toObject() });
  res.status(201).json({ message: msg });
});

matchesRouter.post("/:id/ask", async (req, res) => {
  const schema = z.object({ question: z.string().min(2).max(240) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Question is required" });
    return;
  }

  const balls = await Ball.find({ matchId: req.params.id }).sort({ seq: 1 }).lean();
  const stats = computeStats(balls);
  const answer = await answerMatchQuestion(parsed.data.question, stats);
  res.json({ answer, groundedStats: { runs: stats.runs, wickets: stats.wickets, overs: stats.overs, runRate: stats.runRate } });
});

matchesRouter.post("/:id/simulate", requireAuth, requireRole("admin"), async (req, res) => {
  const ball = await simulateNextBall(req.params.id);
  if (!ball) {
    res.status(404).json({ error: "Match not found" });
    return;
  }
  res.status(201).json({ ball });
});
