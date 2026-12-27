import dotenv from "dotenv";

dotenv.config();

export const env = {
  port: Number(process.env.PORT) || 4000,
  mongoUri: (process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cricket_live").trim(),
  jwtSecret: (process.env.JWT_SECRET || "dev_only_change_this_secret_32_chars").trim(),
  jwtExpiresIn: (process.env.JWT_EXPIRES_IN || "7d").trim(),
  corsOrigin: (process.env.CORS_ORIGIN || "*").trim(),
  groqApiKey: (process.env.GROQ_API_KEY || "").trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || "").trim(),
  redisUrl: (process.env.REDIS_URL || "").trim(),
};