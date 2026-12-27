import { env } from "../config/env.js";

const BANNED_WORDS = ["idiot", "stupid", "abuse", "scam", "hate", "trash", "kill", "bc", "mc"];

export function localModerationCheck(text: string): boolean {
  const lower = text.toLowerCase();
  return BANNED_WORDS.some((w) => new RegExp(`\\b${w}\\b`, "i").test(lower));
}

export function fallbackCommentary(ball: {
  over: number;
  ballInOver: number;
  batter: string;
  bowler: string;
  runs: number;
  isWicket: boolean;
  extraType: string;
}): string {
  const label = `${ball.over}.${ball.ballInOver}`;
  if (ball.isWicket) return `${label} WICKET! ${ball.bowler} removes ${ball.batter}! Huge moment.`;
  if (ball.extraType === "wide") return `${label} Wide ball from ${ball.bowler}, extra run gifted.`;
  if (ball.runs === 6) return `${label} SIX! ${ball.batter} launches ${ball.bowler} into the stands!`;
  if (ball.runs === 4) return `${label} FOUR! Crisp boundary by ${ball.batter} off ${ball.bowler}.`;
  if (ball.runs === 0) return `${label} Dot ball. Good tight line from ${ball.bowler}.`;
  return `${label} ${ball.bowler} to ${ball.batter}, ${ball.runs} run${ball.runs > 1 ? "s" : ""}.`;
}

export async function generateAICommentary(ball: {
  over: number;
  ballInOver: number;
  batter: string;
  bowler: string;
  runs: number;
  isWicket: boolean;
  extraType: string;
}): Promise<string> {
  if (!env.groqApiKey) return fallbackCommentary(ball);

  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.groqApiKey}`,
      },
      body: JSON.stringify({
        model: "llama-3.1-8b-instant",
        max_tokens: 40,
        temperature: 0.7,
        messages: [
          {
            role: "system",
            content: "Write ONE punchy 1-line cricket commentary sentence (max 18 words) using only the facts given.",
          },
          { role: "user", content: JSON.stringify(ball) },
        ],
      }),
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return fallbackCommentary(ball);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() || fallbackCommentary(ball);
  } catch {
    return fallbackCommentary(ball);
  }
}

export async function answerMatchQuestion(question: string, statsJson: Record<string, unknown>): Promise<string> {
  const q = question.toLowerCase();
  const topBatter = statsJson.topBatter as { name: string; runs: number; balls: number } | null;
  const topBowler = statsJson.topBowler as { name: string; wickets: number; runs: number } | null;

  const deterministicFallback = (): string => {
    if (q.includes("top scorer") || q.includes("most runs") || q.includes("best batter")) {
      return topBatter
        ? `Top scorer is ${topBatter.name} with ${topBatter.runs} runs off ${topBatter.balls} balls.`
        : "Not enough ball data yet to determine top scorer.";
    }
    if (q.includes("wicket") || q.includes("bowler")) {
      return topBowler
        ? `Leading bowler is ${topBowler.name} with ${topBowler.wickets} wicket(s) for ${topBowler.runs} runs.`
        : "No bowler data available yet.";
    }
    if (q.includes("score") || q.includes("run rate") || q.includes("over")) {
      return `Current score is ${statsJson.runs}/${statsJson.wickets} in ${statsJson.overs} overs (CRR: ${statsJson.runRate}).`;
    }
    return "I can only answer using verified live match stats (score, run rate, overs, top scorer, top bowler).";
  };

  if (!env.geminiApiKey) return deterministicFallback();

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${env.geminiApiKey}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `You are Krikbuzz Live stats assistant. Answer ONLY from this verified JSON. If the question cannot be answered from the JSON, refuse politely in 1 sentence.
JSON: ${JSON.stringify(statsJson)}
Question: ${question}`,
              },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return deterministicFallback();
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || deterministicFallback();
  } catch {
    return deterministicFallback();
  }
}
