import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Mic,
  Send,
  Radio,
  Trophy,
  MessageSquare,
  Sparkles,
  LogIn,
  LogOut,
  X,
} from "lucide-react";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";
const WS_BASE = API_BASE.replace(/^http/, "ws");

export default function App() {
  const [balls, setBalls] = useState([]);
  const [chat, setChat] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [tab, setTab] = useState("commentary");
  const [wsStatus, setWsStatus] = useState("Connecting...");
  const [question, setQuestion] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [chatText, setChatText] = useState("");
  const [chatStatus, setChatStatus] = useState("");
  const [selectedBucket, setSelectedBucket] = useState(null);
  const [predStatus, setPredStatus] = useState("");

  // Auth state
  const [token, setToken] = useState(() => localStorage.getItem("cl_token") || "");
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("cl_user") || "null");
    } catch {
      return null;
    }
  });
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });
  const [authError, setAuthError] = useState("");

  const seenSeq = useRef(new Set());
  const lastSeqRef = useRef(0);

  // Gap-free WebSocket with auto-reconnect using ?since=<lastSeq>
  useEffect(() => {
    let ws;
    let reconnectTimer;
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setWsStatus("Connecting...");
      ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=${lastSeqRef.current}`);

      ws.onopen = () => setWsStatus("LIVE");
      ws.onclose = () => {
        if (cancelled) return;
        setWsStatus("Reconnecting...");
        reconnectTimer = setTimeout(connect, 2000);
      };
      ws.onerror = () => ws.close();

      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.type === "ball") {
          if (seenSeq.current.has(msg.seq)) return;
          seenSeq.current.add(msg.seq);
          if (msg.seq > lastSeqRef.current) lastSeqRef.current = msg.seq;
          setBalls((prev) => [msg, ...prev].slice(0, 120));
        } else if (msg.type === "commentary_update") {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b
            )
          );
        } else if (msg.type === "chat") {
          setChat((prev) => [msg.message, ...prev].slice(0, 50));
        }
      };
    };

    connect();
    return () => {
      cancelled = true;
      clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  // Poll leaderboard every 10s
  useEffect(() => {
    const fetchBoard = () =>
      fetch(`${API_BASE}/api/matches/demo/leaderboard`)
        .then((r) => r.json())
        .then((d) => setLeaderboard(d.leaderboard || []))
        .catch(() => {});
    fetchBoard();
    const t = setInterval(fetchBoard, 10000);
    return () => clearInterval(t);
  }, []);

  const score = useMemo(() => {
    let runs = 0,
      wickets = 0,
      legalBalls = 0;
    for (const b of balls) {
      runs += b.runs || 0;
      if (b.isWicket) wickets += 1;
      if (b.isLegal) legalBalls += 1;
    }
    const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
    const crr = legalBalls > 0 ? ((runs / legalBalls) * 6).toFixed(2) : "0.00";
    return {
      runs,
      wickets,
      overs,
      crr,
      nextOver: Math.floor(legalBalls / 6) + 1,
    };
  }, [balls]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError("");
    const endpoint = authMode === "signup" ? "/api/auth/signup" : "/api/auth/login";
    const body =
      authMode === "signup"
        ? authForm
        : { email: authForm.email, password: authForm.password };

    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Authentication failed");
        return;
      }
      setToken(data.token);
      setUser(data.user);
      localStorage.setItem("cl_token", data.token);
      localStorage.setItem("cl_user", JSON.stringify(data.user));
      setShowAuth(false);
      setAuthForm({ name: "", email: "", password: "" });
    } catch {
      setAuthError("Backend not reachable.");
    }
  };

  const logout = () => {
    setToken("");
    setUser(null);
    localStorage.removeItem("cl_token");
    localStorage.removeItem("cl_user");
  };

  const submitPrediction = async (bucket) => {
    if (!token) {
      setPredStatus("Please login first to place a prediction.");
      setShowAuth(true);
      return;
    }
    setSelectedBucket(bucket);
    setPredStatus("Locking prediction...");
    try {
      const res = await fetch(`${API_BASE}/api/matches/demo/predictions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          innings: 1,
          over: score.nextOver,
          bucket,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPredStatus(data.error || "Could not lock prediction.");
        return;
      }
      setPredStatus(`Locked! ${bucket} runs for Over ${score.nextOver}.`);
    } catch {
      setPredStatus("Backend not reachable.");
    }
  };

  const sendChat = async (e) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    if (!token) {
      setChatStatus("Please login first to chat.");
      setShowAuth(true);
      return;
    }
    setChatStatus("");
    try {
      const res = await fetch(`${API_BASE}/api/matches/demo/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: chatText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setChatStatus(data.error || "Message rejected.");
        return;
      }
      setChatText("");
    } catch {
      setChatStatus("Backend not reachable.");
    }
  };

  const askAI = async (e) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAiAnswer("Checking live stats...");
    try {
      const res = await fetch(`${API_BASE}/api/matches/demo/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      setAiAnswer(data.answer || "No answer returned.");
    } catch {
      setAiAnswer("Backend not reachable.");
    }
  };

  const startVoiceAsk = () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return alert("Voice API not supported in this browser.");
    const rec = new SpeechRecognition();
    rec.lang = "en-IN";
    rec.onresult = (e) => setQuestion(e.results[0][0].transcript);
    rec.start();
  };

  const recent = balls.slice(0, 6).reverse();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/90 backdrop-blur px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-lg tracking-tight">
            <Radio className="w-5 h-5 text-emerald-400 animate-pulse" />
            <span>Krikbuzz Live</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`text-xs px-2.5 py-1 rounded-full border ${
                wsStatus === "LIVE"
                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-400 border-amber-500/30"
              }`}
            >
              {wsStatus}
            </span>
            {user ? (
              <button
                onClick={logout}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700"
              >
                <span>{user.name}</span>
                <LogOut className="w-3.5 h-3.5 text-slate-400" />
              </button>
            ) : (
              <button
                onClick={() => {
                  setAuthMode("login");
                  setAuthError("");
                  setShowAuth(true);
                }}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Login</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 grid gap-4 lg:grid-cols-3">
        <section className="lg:col-span-2 space-y-4">
          {/* Scoreboard */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                IND vs AUS • Live Demo
              </span>
              <span className="text-xs text-slate-400">CRR {score.crr}</span>
            </div>
            <div className="flex items-baseline gap-3">
              <h1 className="text-4xl font-extrabold">
                {score.runs}/{score.wickets}
              </h1>
              <span className="text-slate-400 text-lg">({score.overs} ov)</span>
            </div>
            <div className="mt-4 flex items-center gap-2 flex-wrap">
              <span className="text-xs text-slate-400 mr-1">Recent:</span>
              {recent.map((b) => (
                <span
                  key={b.seq}
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                    b.isWicket
                      ? "bg-red-500 text-white"
                      : b.runs === 6
                      ? "bg-amber-500 text-slate-950"
                      : b.runs === 4
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-slate-800 text-slate-200"
                  }`}
                >
                  {b.isWicket ? "W" : b.extraType === "wide" ? "WD" : b.runs}
                </span>
              ))}
            </div>
          </div>

          {/* Predict Next Over */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-sm">
                Predict Next Over (Over {score.nextOver})
              </h2>
              <span className="text-xs text-amber-400">
                Exact +10 pts • Adjacent +3
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {["0-5", "6-10", "11+"].map((b) => (
                <button
                  key={b}
                  onClick={() => submitPrediction(b)}
                  className={`py-2.5 rounded-xl text-sm font-semibold border transition ${
                    selectedBucket === b
                      ? "bg-emerald-500 text-slate-950 border-emerald-400"
                      : "bg-slate-800/80 text-slate-200 border-slate-700 hover:border-emerald-500/50"
                  }`}
                >
                  {b} runs
                </button>
              ))}
            </div>
            {predStatus && (
              <p className="mt-2.5 text-xs text-slate-300">{predStatus}</p>
            )}
          </div>

          {/* Tabs */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex gap-2 mb-4 border-b border-slate-800 pb-2 text-sm overflow-x-auto">
              {[
                { id: "commentary", label: "Commentary", icon: Radio },
                { id: "ask", label: "Ask AI", icon: Sparkles },
                { id: "board", label: "Leaderboard", icon: Trophy },
                { id: "chat", label: "Chat", icon: MessageSquare },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium whitespace-nowrap ${
                    tab === id
                      ? "bg-slate-800 text-emerald-400"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {tab === "commentary" && (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {balls.length === 0 && (
                  <p className="text-sm text-slate-400">
                    Waiting for live balls...
                  </p>
                )}
                {balls.map((b) => (
                  <div
                    key={b.seq}
                    className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 text-sm"
                  >
                    <span className="font-mono text-xs text-emerald-400 mr-2">
                      #{b.seq}
                    </span>
                    {b.commentary}
                  </div>
                ))}
              </div>
            )}

            {tab === "ask" && (
              <div className="space-y-3">
                <form onSubmit={askAI} className="flex gap-2">
                  <input
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask: Who is the top scorer? Current run rate?"
                    className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={startVoiceAsk}
                    className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700"
                    title="Voice ask"
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm flex items-center gap-1"
                  >
                    <Send className="w-4 h-4" /> Ask
                  </button>
                </form>
                {aiAnswer && (
                  <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30 text-sm text-slate-200">
                    {aiAnswer}
                  </div>
                )}
              </div>
            )}

            {tab === "board" && (
              <div className="space-y-2">
                {leaderboard.length === 0 && (
                  <p className="text-sm text-slate-400">
                    No predictions scored yet.
                  </p>
                )}
                {leaderboard.map((u) => (
                  <div
                    key={u.rank}
                    className="flex justify-between p-2.5 rounded-lg bg-slate-950/60 text-sm"
                  >
                    <span>
                      #{u.rank} {u.name}
                    </span>
                    <span className="font-bold text-amber-400">
                      {u.points} pts
                    </span>
                  </div>
                ))}
              </div>
            )}

            {tab === "chat" && (
              <div className="space-y-3">
                <form onSubmit={sendChat} className="flex gap-2">
                  <input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder={
                      user
                        ? "Say something about the match..."
                        : "Login to join live chat..."
                    }
                    className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    maxLength={280}
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm"
                  >
                    Send
                  </button>
                </form>
                {chatStatus && (
                  <p className="text-xs text-amber-400">{chatStatus}</p>
                )}
                <div className="max-h-60 overflow-y-auto space-y-2">
                  {chat.length === 0 && (
                    <p className="text-xs text-slate-400">
                      No messages yet. (Rate limit: 5 msgs / 10s, moderated)
                    </p>
                  )}
                  {chat.map((c, idx) => (
                    <div
                      key={idx}
                      className="p-2 rounded-lg bg-slate-950/60 text-sm"
                    >
                      <span className="font-semibold text-emerald-400 mr-2">
                        {c.userName}:
                      </span>
                      {c.text}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h3 className="font-semibold text-sm text-slate-200">
              ₹0 Architecture Highlights
            </h3>
            <ul className="text-xs text-slate-400 space-y-2 list-disc pl-4">
              <li>Gap-free WS replay with server buffer + client seq dedup</li>
              <li>Non-blocking free AI commentary queue with rule fallback</li>
              <li>MongoDB compound UNIQUE index locks predictions at DB level</li>
              <li>Browser Web Speech API for ₹0 voice Ask-the-Match</li>
            </ul>
          </div>
        </aside>
      </main>

      {/* Auth Modal */}
      {showAuth && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg">
                {authMode === "signup" ? "Create Fan Account" : "Login to Krikbuzz Live"}
              </h2>
              <button
                onClick={() => setShowAuth(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {authMode === "signup" && (
                <input
                  required
                  placeholder="Your Name"
                  value={authForm.name}
                  onChange={(e) =>
                    setAuthForm({ ...authForm, name: e.target.value })
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                />
              )}
              <input
                required
                type="email"
                placeholder="Email"
                value={authForm.email}
                onChange={(e) =>
                  setAuthForm({ ...authForm, email: e.target.value })
                }
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
              <input
                required
                type="password"
                minLength={6}
                placeholder="Password (min 6 chars)"
                value={authForm.password}
                onChange={(e) =>
                  setAuthForm({ ...authForm, password: e.target.value })
                }
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
              {authError && <p className="text-xs text-red-400">{authError}</p>}
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400"
              >
                {authMode === "signup" ? "Sign Up" : "Login"}
              </button>
            </form>
            <button
              onClick={() => {
                setAuthMode(authMode === "signup" ? "login" : "signup");
                setAuthError("");
              }}
              className="w-full text-xs text-slate-400 hover:text-emerald-400"
            >
              {authMode === "signup"
                ? "Already have an account? Login"
                : "New here? Create an account"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}