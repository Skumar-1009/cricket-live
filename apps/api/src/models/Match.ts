import mongoose, { Schema, Document } from "mongoose";

export type MatchStatus = "upcoming" | "live" | "completed";

export interface IMatch extends Document {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchStatus;
  currentInnings: number;
  currentOver: number;
  currentSeq: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  isDemo: boolean;
}

const matchSchema = new Schema<IMatch>(
  {
    matchId: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    teamA: { type: String, required: true },
    teamB: { type: String, required: true },
    status: { type: String, enum: ["upcoming", "live", "completed"], default: "live" },
    currentInnings: { type: Number, default: 1 },
    currentOver: { type: Number, default: 0 },
    currentSeq: { type: Number, default: 0 },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const Match = mongoose.model<IMatch>("Match", matchSchema);
