# Krikbuzz Live — Real-Time Cricket Centre

A full-stack real-time cricket platform built with **React (Vite)**, **Node.js / Express / TypeScript**, **MongoDB Atlas**, and **WebSockets**.

## Live Demo
- **Frontend (Vercel):** [https://cricket-live-rouge.vercel.app](https://cricket-live-rouge.vercel.app)
- **Backend (Render):** [https://cricket-live-cze0.onrender.com](https://cricket-live-cze0.onrender.com)

> **Note:** The Render free tier sleeps after inactivity, so the first request may take ~50 seconds to wake up.

## Key Features
- **Real-Time Scoreboard & Commentary:** Gap-free WebSocket streaming with server replay (`?since=<seq>`) and client-side sequence deduplication.
- **Next-Over Predictions:** Locked per user/over via MongoDB compound unique index (`Exact +10 pts`, `Adjacent +3 pts`) with live leaderboard polling.
- **Live Moderated Chat:** JWT-authenticated fan chat with rate limiting (`5 msgs / 10s`).
- **Ask AI & Voice Query:** Free AI-powered match Q&A endpoint with browser Web Speech API (`en-IN`) support.
- **Zero-Cost Stack:** MongoDB Atlas Free (M0), Vite + React (Vercel), Express/TS server (Render).

## Tech Stack
- **Frontend:** React 18, Vite, Tailwind CSS, Lucide Icons
- **Backend:** Node.js, Express, TypeScript (`tsx`), `ws` WebSocket Server
- **Database:** MongoDB Atlas (Mongoose)

## Local Setup

### 1. Backend (`apps/api`)
```powershell
cd apps/api
copy .env.example .env
# Set MONGO_URI in .env
npm install
npm run dev
```

### 2. Frontend (`apps/web`)
```powershell
cd apps/web
npm install
# Set VITE_API_URL in .env
npm run dev
```

## Load Test Proof
- 50 concurrent WebSocket clients connected
- Samples: 100 | p50: 1ms | p95: 2ms | max: 2ms

## Notes / Limitations
- Live match events are driven by the built-in demo simulator (IND vs AUS).
- AI answers use optional `GROQ_API_KEY` or `GEMINI_API_KEY` in `.env` (falls back to rule-based responses when unset).