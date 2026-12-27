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

  // Reset demo match smoothly after 20 overs or 10 wickets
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

  const ball = await Ball.create({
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

  match.currentSeq = seq;
  match.runs += pick.runs;
  if (pick.isWicket) match.wickets += 1;
  if (pick.isLegal) match.legalBalls += 1;
  const newOver = Math.floor(match.legalBalls / 6);
  const overFinished = pick.isLegal && match.legalBalls > 0 && match.legalBalls % 6 === 0;
  match.currentOver = newOver;
  await match.save();

  // Broadcast immediately (0ms AI wait!)
  broadcastToMatch(matchId, { type: "ball", ...ball.toObject() });

  if (overFinished) {
    void scoreCompletedOver(matchId, match.currentInnings, over);
  }

  // Non-blocking async AI commentary upgrade
  void generateAICommentary({
    over,
    ballInOver: Math.max(1, ballInOver),
    batter,
    bowler,
    runs: pick.runs,
    isWicket: pick.isWicket,
    extraType: pick.extraType,
  }).then(async (aiLine) => {
    if (aiLine && aiLine !== initialCommentary) {
      await Ball.findByIdAndUpdate(ball._id, { commentary: aiLine });
      broadcastToMatch(matchId, { type: "commentary_update", seq, commentary: aiLine });
    }
  });

  return ball;
}

export function startDemoSimulator(): void {
  setInterval(() => {
    void simulateNextBall("demo");
  }, 3000);
}
