import mongoose, { Schema, Document } from "mongoose";

export interface IBall extends Document {
  matchId: string;
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  batter: string;
  bowler: string;
  runs: number;
  extraType: "none" | "wide" | "noball" | "bye" | "legbye";
  isLegal: boolean;
  isWicket: boolean;
  commentary: string;
  timestamp: Date;
}

const ballSchema = new Schema<IBall>(
  {
    matchId: { type: String, required: true, index: true },
    seq: { type: Number, required: true },
    innings: { type: Number, required: true, default: 1 },
    over: { type: Number, required: true },
    ballInOver: { type: Number, required: true },
    batter: { type: String, required: true },
    bowler: { type: String, required: true },
    runs: { type: Number, required: true, default: 0 },
    extraType: { type: String, enum: ["none", "wide", "noball", "bye", "legbye"], default: "none" },
    isLegal: { type: Boolean, required: true, default: true },
    isWicket: { type: Boolean, required: true, default: false },
    commentary: { type: String, default: "" },
    timestamp: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

export const Ball = mongoose.model<IBall>("Ball", ballSchema);
