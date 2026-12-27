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
  Lock,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  Flame,
  AlertCircle,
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
  const [selectedBucket, setSelectedBucket] = useState(null);
  const [lockedOver, setLockedOver] = useState(null);
  const [commFilter, setCommFilter] = useState("all"); // "all" | "wickets" | "boundaries"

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
  const [showPassword, setShowPassword] = useState(false);
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });
  const [authError, setAuthError] = useState("");

  // Toast notification
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showToast = (message, type = "info") => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  };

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
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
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

  const isPredictionLocked = lockedOver === score.nextOver;

  const filteredBalls = useMemo(() => {
    if (commFilter === "wickets") return balls.filter((b) => b.isWicket);
    if (commFilter === "boundaries")
      return balls.filter((b) => b.runs === 4 || b.runs === 6);
    return balls;
  }, [balls, commFilter]);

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
      setShowPassword(false);
      showToast(`Welcome back, ${data.user.name}!`, "success");
    } catch {
      setAuthError("Backend not reachable.");
    }
  };

  const logout = () => {
    setToken("");
    setUser(null);
    localStorage.removeItem("cl_token");
    localStorage.removeItem("cl_user");
    showToast("Logged out successfully.", "info");
  };

  const submitPrediction = async (bucket) => {
    if (!token) {
      showToast("Please login first to place a prediction.", "error");
      setShowAuth(true);
      return;
    }
    if (isPredictionLocked) return;

    setSelectedBucket(bucket);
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
        showToast(data.error || "Could not lock prediction.", "error");
        if ((data.error || "").toLowerCase().includes("already")) {
          setLockedOver(score.nextOver);
        }
        return;
      }
      setLockedOver(score.nextOver);
      showToast(`Locked ${bucket} runs for Over ${score.nextOver}!`, "success");
    } catch {
      showToast("Backend not reachable.", "error");
    }
  };

  const sendChat = async (e) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    if (!token) {
      showToast("Please login first to chat.", "error");
      setShowAuth(true);
      return;
    }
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
        showToast(data.error || "Message rejected.", "error");
        return;
      }
      setChatText("");
    } catch {
      showToast("Backend not reachable.", "error");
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
    if (!SpeechRecognition) {
      showToast("Voice API not supported in this browser.", "error");
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = "en-IN";
    rec.onresult = (e) => setQuestion(e.results[0][0].transcript);
    rec.start();
  };

  const recent = balls.slice(0, 6).reverse();

  return (
    <div className="min-h-screen overflow-x-hidden stadium-bg text-slate-100">
      {/* Floating Toast */}
      {toast && (
        <div
          className={`fixed top-16 right-3 sm:right-5 z-50 flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium shadow-2xl backdrop-blur-md transition ${
            toast.type === "success"
              ? "bg-emerald-950/90 border-emerald-500/50 text-emerald-200"
              : toast.type === "error"
              ? "bg-red-950/90 border-red-500/50 text-red-200"
              : "bg-slate-900/95 border-slate-700 text-slate-200"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span className="max-w-[240px] sm:max-w-xs break-words">
            {toast.message}
          </span>
          <button
            onClick={() => setToast(null)}
            className="ml-1 opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-xl px-3 sm:px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 font-extrabold text-base sm:text-lg tracking-tight shrink-0">
              <Radio className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400 animate-pulse shrink-0" />
              <span className="whitespace-nowrap">
                Krikbuzz <span className="text-emerald-400">Live</span>
              </span>
            </div>
            <span
              className={`text-[10px] sm:text-xs font-semibold px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full border shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                wsStatus === "LIVE"
                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/40"
                  : "bg-amber-500/15 text-amber-400 border-amber-500/40"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  wsStatus === "LIVE" ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
                }`}
              />
              {wsStatus}
            </span>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            {user ? (
              <button
                onClick={logout}
                className="flex items-center gap-1.5 text-xs px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 min-w-0 transition"
                title="Logout"
              >
                <span className="truncate max-w-[90px] sm:max-w-[150px] font-medium">
                  {user.name}
                </span>
                <LogOut className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            ) : (
              <button
                onClick={() => {
                  setAuthMode("login");
                  setAuthError("");
                  setShowAuth(true);
                }}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-emerald-500 text-slate-950 font-bold hover:bg-emerald-400 shrink-0 transition"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>Login</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-3 sm:p-4 space-y-4">
        {/* Top Row: Side-by-side Scoreboard + Predict Next Over */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Scoreboard Card */}
          <section className="rounded-2xl border border-emerald-500/30 scoreboard-glow p-4 sm:p-5 flex flex-col justify-between min-w-0">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-emerald-400 truncate">
                  IND vs AUS • Live Demo
                </span>
                <span className="text-[11px] sm:text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-950/70 border border-slate-700/70 text-slate-200 shrink-0">
                  CRR {score.crr}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 sm:gap-4 my-2">
                <div className="flex flex-col items-center gap-1 shrink-0">
                  <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-slate-950/70 border border-slate-700/70 flex items-center justify-center text-2xl shadow-lg">
                    🇮🇳
                  </div>
                  <span className="text-[10px] font-bold tracking-wider text-slate-300">
                    IND
                  </span>
                </div>

                <div className="text-center min-w-0">
                  <div className="text-4xl sm:text-5xl font-black tracking-tight text-white drop-shadow">
                    {score.runs}/{score.wickets}
                  </div>
                  <div className="text-xs sm:text-sm text-emerald-200/80 font-medium mt-0.5">
                    ({score.overs} ov)
                  </div>
                </div>

                <div className="flex flex-col items-center gap-1 shrink-0">
                  <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-slate-950/70 border border-slate-700/70 flex items-center justify-center text-2xl shadow-lg">
                    🇦🇺
                  </div>
                  <span className="text-[10px] font-bold tracking-wider text-slate-300">
                    AUS
                  </span>
                </div>
              </div>
            </div>

            {/* Recent Balls with Flame on 6 */}
            <div className="mt-4 pt-3 border-t border-slate-700/40 flex items-center justify-center sm:justify-start gap-2.5 flex-wrap">
              <span className="text-[11px] font-medium text-slate-400">
                Recent:
              </span>
              {recent.length === 0 ? (
                <div className="flex gap-2">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="w-8 h-8 rounded-full bg-slate-800/80 animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                recent.map((b) => {
                  const isSix = !b.isWicket && b.runs === 6;
                  const isFour = !b.isWicket && b.runs === 4;
                  return (
                    <div key={b.seq} className="relative shrink-0">
                      <span
                        className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-xs sm:text-sm font-extrabold border ${
                          b.isWicket
                            ? "bg-red-500/20 text-red-300 border-red-400/80 ball-wicket"
                            : isSix
                            ? "bg-amber-500/25 text-amber-300 border-amber-400 ball-six"
                            : isFour
                            ? "bg-emerald-500/25 text-emerald-300 border-emerald-400 ball-four"
                            : "bg-slate-900/90 text-slate-200 border-slate-600/80"
                        }`}
                      >
                        {b.isWicket ? "W" : b.extraType === "wide" ? "WD" : b.runs}
                      </span>
                      {isSix && (
                        <Flame className="w-3.5 h-3.5 text-orange-400 fill-amber-400 absolute -top-1.5 -right-1.5 drop-shadow" />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Predict Next Over Card */}
          <section className="rounded-2xl border border-amber-500/25 predict-glow p-4 sm:p-5 flex flex-col justify-between min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-4">
              <div>
                <h2 className="font-bold text-sm sm:text-base text-white">
                  Predict Next Over
                </h2>
                <p className="text-xs text-slate-400">Over {score.nextOver}</p>
              </div>
              <span className="self-start text-[10px] sm:text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 whitespace-nowrap">
                +10 PTS EXACT • +3 ADJACENT
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {["0-5", "6-10", "11+"].map((b) => {
                const isSelected = selectedBucket === b && isPredictionLocked;
                return (
                  <button
                    key={b}
                    disabled={isPredictionLocked}
                    onClick={() => submitPrediction(b)}
                    className={`py-4 sm:py-5 px-2 rounded-2xl border flex flex-col items-center justify-center gap-1.5 transition ${
                      isSelected
                        ? "bg-gradient-to-b from-emerald-500/90 to-emerald-600/80 text-white border-emerald-300 shadow-lg shadow-emerald-500/25"
                        : isPredictionLocked
                        ? "bg-slate-900/60 text-slate-500 border-slate-800 cursor-not-allowed opacity-70"
                        : "bg-slate-900/80 text-slate-100 border-slate-700/80 hover:border-emerald-400/60 hover:bg-slate-800/80"
                    }`}
                  >
                    {isSelected ? (
                      <CheckCircle2 className="w-4 h-4 text-white" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-500" />
                    )}
                    <span className="text-base sm:text-lg font-extrabold leading-none">
                      {b}
                    </span>
                    <span
                      className={`text-[10px] sm:text-xs font-medium ${
                        isSelected ? "text-emerald-50" : "text-slate-400"
                      }`}
                    >
                      runs
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-700/40 flex items-center justify-center gap-1.5 text-xs">
              {isPredictionLocked ? (
                <span className="flex items-center gap-1.5 text-amber-300 font-medium">
                  <Lock className="w-3.5 h-3.5" />
                  Locked: You already predicted Over {score.nextOver}
                </span>
              ) : (
                <span className="text-slate-400">
                  Pick a run range before Over {score.nextOver} locks
                </span>
              )}
            </div>
          </section>
        </div>

        {/* Bottom Row: Tabs + Content (2 cols) & Architecture Highlights (1 col) */}
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="lg:col-span-2 rounded-2xl border border-slate-800/90 bg-slate-900/75 backdrop-blur p-3 sm:p-4 min-w-0">
            <div className="flex flex-nowrap gap-1.5 sm:gap-2 mb-3 border-b border-slate-800 pb-2 text-xs sm:text-sm overflow-x-auto">
              {[
                { id: "commentary", label: "Commentary", icon: Radio },
                { id: "ask", label: "Ask AI", icon: Sparkles },
                { id: "board", label: "Leaderboard", icon: Trophy },
                { id: "chat", label: "Chat", icon: MessageSquare },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap shrink-0 transition ${
                    tab === id
                      ? "bg-emerald-500/15 text-emerald-400 border-b-2 border-emerald-400"
                      : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {tab === "commentary" && (
              <div className="space-y-3">
                {/* Filter Chips */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { id: "all", label: "All" },
                    { id: "wickets", label: "Wickets (W)" },
                    { id: "boundaries", label: "4s & 6s" },
                  ].map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setCommFilter(f.id)}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border transition ${
                        commFilter === f.id
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/50"
                          : "bg-slate-950/60 text-slate-400 border-slate-800 hover:text-slate-200"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Ball Feed or Skeleton Loader */}
                <div className="space-y-2 max-h-80 sm:max-h-96 overflow-y-auto pr-1">
                  {balls.length === 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-400 mb-2">
                        Connecting to live feed... (free server may take ~30–50s to wake up)
                      </p>
                      {[1, 2, 3, 4].map((i) => (
                        <div
                          key={i}
                          className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 animate-pulse flex items-center gap-3"
                        >
                          <div className="w-8 h-4 rounded bg-slate-800" />
                          <div className="h-4 rounded bg-slate-800 flex-1" />
                        </div>
                      ))}
                    </div>
                  ) : filteredBalls.length === 0 ? (
                    <p className="text-sm text-slate-400 py-4 text-center">
                      No balls match this filter yet.
                    </p>
                  ) : (
                    filteredBalls.map((b, idx) => (
                      <div
                        key={b.seq}
                        className={`p-3 rounded-xl border text-sm break-words flex items-start gap-2.5 ${
                          idx === 0 && commFilter === "all"
                            ? "bg-emerald-500/10 border-emerald-500/40"
                            : "bg-slate-950/65 border-slate-800/80"
                        }`}
                      >
                        <span className="font-mono text-xs text-emerald-400 shrink-0 mt-0.5">
                          #{b.seq}
                        </span>
                        <span className="flex-1 min-w-0 text-slate-200">
                          {b.commentary}
                        </span>
                        {idx === 0 && commFilter === "all" && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                            LIVE
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === "ask" && (
              <div className="space-y-3">
                <form onSubmit={askAI} className="flex items-center gap-2">
                  <input
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask: Who is the top scorer? CRR?"
                    className="flex-1 min-w-0 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={startVoiceAsk}
                    className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 shrink-0"
                    title="Voice ask"
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm flex items-center gap-1 shrink-0 hover:bg-emerald-400"
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">Ask</span>
                  </button>
                </form>
                {aiAnswer && (
                  <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30 text-sm text-slate-200 break-words">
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
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950/65 border border-slate-800/70 text-sm"
                  >
                    <span className="truncate min-w-0">
                      <span className="font-mono text-emerald-400 mr-2">
                        #{u.rank}
                      </span>
                      {u.name}
                    </span>
                    <span className="font-bold text-amber-400 shrink-0">
                      {u.points} pts
                    </span>
                  </div>
                ))}
              </div>
            )}

            {tab === "chat" && (
              <div className="space-y-3">
                <form onSubmit={sendChat} className="flex items-center gap-2">
                  <input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder={
                      user
                        ? "Say something about the match..."
                        : "Login to join live chat..."
                    }
                    className="flex-1 min-w-0 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                    maxLength={280}
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm shrink-0 hover:bg-emerald-400"
                  >
                    Send
                  </button>
                </form>
                <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                  {chat.length === 0 && (
                    <p className="text-xs text-slate-400">
                      No messages yet. (Rate limit: 5 msgs / 10s, moderated)
                    </p>
                  )}
                  {chat.map((c, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-slate-950/65 border border-slate-800/70 text-sm break-words"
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
          </section>

          <aside className="rounded-2xl border border-slate-800/90 bg-slate-900/75 backdrop-blur p-4 space-y-3 h-fit min-w-0">
            <div>
              <h3 className="font-bold text-sm text-white">
                ₹0 Architecture Highlights
              </h3>
              <p className="text-[11px] text-slate-400">
                Production-grade MERN & WebSockets
              </p>
            </div>
            <ul className="text-xs text-slate-300 space-y-2.5">
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
                <span>Gap-free WS replay with server buffer + client seq dedup</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
                <span>Non-blocking free AI commentary queue with rule fallback</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
                <span>MongoDB compound UNIQUE index locks predictions at DB level</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
                <span>Browser Web Speech API for ₹0 voice Ask-the-Match</span>
              </li>
            </ul>
          </aside>
        </div>
      </main>

      {/* Auth Modal */}
      {showAuth && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700/80 p-4 sm:p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-base sm:text-lg">
                {authMode === "signup"
                  ? "Create Fan Account"
                  : "Login to Krikbuzz Live"}
              </h2>
              <button
                onClick={() => setShowAuth(false)}
                className="text-slate-400 hover:text-white shrink-0"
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
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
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
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
              <div className="relative">
                <input
                  required
                  type={showPassword ? "text" : "password"}
                  minLength={6}
                  placeholder="Password (min 6 chars)"
                  value={authForm.password}
                  onChange={(e) =>
                    setAuthForm({ ...authForm, password: e.target.value })
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 pr-10 text-sm focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {authError && (
                <p className="text-xs text-red-400 break-words">{authError}</p>
              )}
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm hover:bg-emerald-400 transition"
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