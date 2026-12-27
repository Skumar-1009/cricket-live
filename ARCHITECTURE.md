# Krikbuzz Live — Architecture

## 1. High-Level Overview

```text
+-----------------------------------+
|  Frontend (apps/web)              |
|  React 18 + Vite + Tailwind CSS   |
|  Deployed on Vercel               |
+-----------------+-----------------+
                  |
       HTTPS (REST API) & WSS (WebSocket)
                  |
                  v
+-----------------------------------+
|  Backend (apps/api)               |
|  Node.js + Express + TypeScript   |
|  `ws` WebSocket Server            |
|  Deployed on Render               |
+-----------------+-----------------+
                  |
             Mongoose ODM
                  |
                  v
+-----------------------------------+
|  Database                         |
|  MongoDB Atlas (Free M0 Cluster)  |
+-----------------------------------+
```

- **Frontend:** `https://cricket-live-rouge.vercel.app`
- **Backend:** `https://cricket-live-cze0.onrender.com`

---

## 2. Core Data Flows

### Real-Time Score & Commentary (Gap-Free WebSockets)
1. Client connects to `/ws?matchId=demo&since=<lastSeq>`.
2. Demo simulator (IND vs AUS) generates match events with monotonically increasing sequence numbers (`seq`).
3. On reconnect (2s auto-reconnect), the client sends its last seen `seq`; the server replays missed events and the client deduplicates by `seq`.

### Next-Over Predictions & Locking
1. Authenticated user selects a run bucket (`0-5`, `6-10`, `11+`) for the upcoming over.
2. Backend writes the prediction to MongoDB's `predictions` collection protected by a **compound unique index** on user and over.
3. Duplicate submissions for the same over are rejected at the database level (`You already predicted this over`).
4. Once an over completes, points are calculated (`Exact +10 pts`, `Adjacent +3 pts`) and displayed via leaderboard polling (every 10 seconds).

### Live Fan Chat
1. Authenticated via JWT.
2. Messages are broadcast in real time over WebSockets.
3. Rate-limited (`5 msgs / 10s`) to prevent spam.

### Ask AI & Voice Query
1. User submits a match question via text or browser Web Speech API (`en-IN`).
2. Frontend calls `POST /api/matches/demo/ask`.
3. Backend uses optional `GROQ_API_KEY` or `GEMINI_API_KEY` when configured, with a rule-based fallback when unset or rate-limited.

---

## 3. Security & Reliability
- **Authentication:** JWT-based Sign Up / Login.
- **CORS:** Restricted to the deployed frontend origin via the `CORS_ORIGIN` environment variable.
- **Data Integrity:** MongoDB compound unique index enforces one prediction per user per over.
- **Cold Starts:** Render free tier sleeps after inactivity, so the first request may take ~50s to wake up.

---

## 4. Load Test Results
- **Concurrent WebSocket Clients:** 50
- **Samples:** 100
- **Latency:** `p50: 1ms` | `p95: 2ms` | `max: 2ms`