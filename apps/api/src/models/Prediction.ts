import mongoose, { Schema, Document, Types } from "mongoose";

export type PredictionBucket = "0-5" | "6-10" | "11+";

export interface IPrediction extends Document {
  userId: Types.ObjectId;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  pointsAwarded: number;
  scored: boolean;
}

const predictionSchema = new Schema<IPrediction>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    matchId: { type: String, required: true, index: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    bucket: { type: String, enum: ["0-5", "6-10", "11+"], required: true },
    pointsAwarded: { type: Number, default: 0 },
    scored: { type: Boolean, default: false },
  },
  { timestamps: true }
);

predictionSchema.index({ userId: 1, matchId: 1, innings: 1, over: 1 }, { unique: true });

export const Prediction = mongoose.model<IPrediction>("Prediction", predictionSchema);
