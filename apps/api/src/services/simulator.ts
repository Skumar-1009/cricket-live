import { Match } from "../models/Match.js";
import { Ball } from "../models/Ball.js";
import { Prediction } from "../models/Prediction.js";
import { User } from "../models/User.js";
import { bucketForRuns, scorePredictionBucket } from "./scorecard.js";
import { fallbackCommentary, generateAICommentary } from "./ai.js";
import { broadcastToMatch } from "./wsHub.js";

const BATTERS = ["V. Kohli", "H. Pandya", "R. Sharma", "S. Yadav", "S. Samson"];
const BOWLERS = ["P. Cummins", "M. Starc", "A. Zampa", "J. Hazlewood"];
const OUTCOMES = [
  { runs: 0, extraType: "none" as const, isLegal: true, isWicket: false },
  { runs: 1, extraType: "none" as const, isLegal: true, isWicket: false },
  { runs: 2, extraType: "none" as const, isLegal: true, isWicket: false },
  { runs: 4, extraType: "none" as const, isLegal: true, isWicket: false },
  { runs: 6, extraType: "none" as const, isLegal: true, isWicket: false },
  { runs: 1, extraType: "wide" as const, isLegal: false, isWicket: false },
  { runs: 0, extraType: "none" as const, isLegal: true, isWicket: true },
];

let isTickRunning = false;

export async function ensureDemoMatch(): Promise<void> {
  const existing = await Match.findOne({ matchId: "demo" });
  if (!existing) {
    await Match.create({
      matchId: "demo",
      title: "IND vs AUS • Live Demo T20",
      teamA: "IND",
      teamB: "AUS",
      status: "live",
      currentInnings: 1,
      currentOver: 0,
      currentSeq: 0,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      isDemo: true,
    });
  }
}

async function scoreCompletedOver(matchId: string, innings: number, completedOver: number): Promise<void> {
  const overBalls = await Ball.find({ matchId, innings, over: completedOver }).lean();
  if (overBalls.length === 0) return;

  const overRuns = overBalls.reduce((sum, b) => sum + b.runs, 0);
  const actualBucket = bucketForRuns(overRuns);

  const pending = await Prediction.find({ matchId, innings, over: completedOver, scored: false });
  for (const pred of pending) {
    const pts = scorePredictionBucket(pred.bucket, actualBucket);
    pred.pointsAwarded = pts;
    pred.scored = true;
    await pred.save();
    if (pts > 0) {
      await User.findByIdAndUpdate(pred.userId, { $inc: { points: pts } });
    }
  }
}

export async function simulateNextBall(matchId = "demo") {
  const match = await Match.findOne({ matchId });
  if (!match) return null;

  if (match.isDemo && (match.legalBalls >= 120 || match.wickets >= 10)) {
    await Ball.deleteMany({ matchId });
    match.currentSeq = 0;
    match.runs = 0;
    match.wickets = 0;
    match.legalBalls = 0;
    match.currentOver = 0;
    await match.save();
  }

  const pick = OUTCOMES[Math.floor(Math.random() * OUTCOMES.length)];
  const seq = match.currentSeq + 1;
  const over = Math.floor(match.legalBalls / 6);
  const ballInOver = (match.legalBalls % 6) + (pick.isLegal ? 1 : 0);
  const batter = BATTERS[match.wickets % BATTERS.length];
  const bowler = BOWLERS[over % BOWLERS.length];

  const initialCommentary = fallbackCommentary({
    over,
    ballInOver: Math.max(1, ballInOver),
    batter,
    bowler,
    runs: pick.runs,
    isWicket: pick.isWicket,
    extraType: pick.extraType,
  });

  let ball;
  try {
    ball = await Ball.create({
      matchId,
      seq,
      innings: match.currentInnings,
      over,
      ballInOver: Math.max(1, ballInOver),
      batter,
      bowler,
      runs: pick.runs,
      extraType: pick.extraType,
      isLegal: pick.isLegal,
      isWicket: pick.isWicket,
      commentary: initialCommentary,
    });
  } catch (err: unknown) {
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      const last = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
      if (last && last.seq > match.currentSeq) {
        match.currentSeq = last.seq;
        await match.save();
      }
      return null;
    }
    throw err;
  }

  match.currentSeq = seq;
  match.runs += pick.runs;
  if (pick.isWicket) match.wickets += 1;
  if (pick.isLegal) match.legalBalls += 1;
  const newOver = Math.floor(match.legalBalls / 6);
  const overFinished = pick.isLegal && match.legalBalls > 0 && match.legalBalls % 6 === 0;
  match.currentOver = newOver;
  await match.save();

  broadcastToMatch(matchId, { type: "ball", ...ball.toObject() });

  if (overFinished) {
    scoreCompletedOver(matchId, match.currentInnings, over).catch((err) => {
      console.error("Over scoring error:", err);
    });
  }

  generateAICommentary({
    over,
    ballInOver: Math.max(1, ballInOver),
    batter,
    bowler,
    runs: pick.runs,
    isWicket: pick.isWicket,
    extraType: pick.extraType,
  })
    .then(async (aiLine) => {
      if (aiLine && aiLine !== initialCommentary) {
        await Ball.findByIdAndUpdate(ball._id, { commentary: aiLine });
        broadcastToMatch(matchId, { type: "commentary_update", seq, commentary: aiLine });
      }
    })
    .catch((err) => {
      console.error("AI commentary error:", err);
    });

  return ball;
}

export function startDemoSimulator(): void {
  setInterval(() => {
    if (isTickRunning) return;
    isTickRunning = true;
    simulateNextBall("demo")
      .catch((err) => {
        console.error("Simulator tick error:", err);
      })
      .finally(() => {
        isTickRunning = false;
      });
  }, 3000);
}