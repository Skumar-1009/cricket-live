export interface ScorecardBall {
  runs: number;
  isLegal: boolean;
  isWicket: boolean;
  batter: string;
  bowler: string;
}

export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function computeStats(balls: ScorecardBall[]) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  const batterRuns: Record<string, { runs: number; balls: number }> = {};
  const bowlerStats: Record<string, { runs: number; wickets: number; legalBalls: number }> = {};

  for (const b of balls) {
    runs += b.runs;
    if (b.isWicket) wickets += 1;
    if (b.isLegal) legalBalls += 1;

    batterRuns[b.batter] ??= { runs: 0, balls: 0 };
    batterRuns[b.batter].runs += b.runs;
    if (b.isLegal) batterRuns[b.batter].balls += 1;

    bowlerStats[b.bowler] ??= { runs: 0, wickets: 0, legalBalls: 0 };
    bowlerStats[b.bowler].runs += b.runs;
    if (b.isWicket) bowlerStats[b.bowler].wickets += 1;
    if (b.isLegal) bowlerStats[b.bowler].legalBalls += 1;
  }

  const runRate = legalBalls > 0 ? Number(((runs / legalBalls) * 6).toFixed(2)) : 0;

  const topBatter = Object.entries(batterRuns).sort((a, b) => b[1].runs - a[1].runs)[0] ?? null;
  const topBowler = Object.entries(bowlerStats).sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)[0] ?? null;

  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate,
    topBatter: topBatter ? { name: topBatter[0], ...topBatter[1] } : null,
    topBowler: topBowler ? { name: topBowler[0], ...topBowler[1] } : null,
    batters: batterRuns,
    bowlers: bowlerStats,
  };
}

export function bucketForRuns(overRuns: number): "0-5" | "6-10" | "11+" {
  if (overRuns <= 5) return "0-5";
  if (overRuns <= 10) return "6-10";
  return "11+";
}

export function scorePredictionBucket(predicted: "0-5" | "6-10" | "11+", actual: "0-5" | "6-10" | "11+"): number {
  const order = ["0-5", "6-10", "11+"];
  const diff = Math.abs(order.indexOf(predicted) - order.indexOf(actual));
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}
