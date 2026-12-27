"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type TabId = "arena" | "wallet" | "referral" | "profile" | "history";

const GAMES = [
  { id: "crash", name: "Crash Rocket", mult: 2.1, ico: "🚀" },
  { id: "aviator", name: "Sky Curve", mult: 1.95, ico: "✈️" },
  { id: "roulette", name: "Roulette", mult: 2.0, ico: "🎡" },
  { id: "baccarat", name: "Baccarat Mini", mult: 1.95, ico: "🃏" },
  { id: "mines", name: "Mines Grid", mult: 2.25, ico: "💎" },
  { id: "dice", name: "Sic Bo Rush", mult: 1.9, ico: "🎲" },
];

const PAYOUT_METHODS = ["SHOPEEPAY", "DANA", "BCA", "SEABANK"] as const;

const rp = (n: unknown) =>
  "Rp " + Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("id-ID");

const num = (n: unknown) =>
  Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("id-ID");

function roundCrashPoint(roundIndex: number, gameId: string) {
  let h = 2166136261;
  const s = `${gameId}:${roundIndex}:aurelia`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const u = (h >>> 0) / 4294967296;
  if (u < 0.08) return 1.0;
  const val = 1.02 + Math.pow(u, 2.3) * 14.5;
  return Number(Math.min(120, val).toFixed(2));
}

const ui = {
  page: {
    minHeight: "100dvh",
    background:
      "radial-gradient(circle at 18% 0%, rgba(245, 158, 11, 0.14), transparent 42%), radial-gradient(circle at 85% 12%, rgba(16, 185, 129, 0.12), transparent 45%), #070b14",
    color: "#f8fafc",
    padding: "14px 14px 96px",
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
  } as const,
  container: {
    maxWidth: 920,
    margin: "0 auto",
    display: "flex",
    flexDirection: "column" as const,
    gap: 12,
  },
  surface: {
    background: "rgba(15, 23, 42, 0.84)",
    border: "1px solid rgba(148, 163, 184, 0.16)",
    borderRadius: 18,
    padding: 14,
    boxShadow: "0 12px 30px rgba(0, 0, 0, 0.32)",
    backdropFilter: "blur(10px)",
  },
  input: {
    width: "100%",
    padding: "11px 13px",
    borderRadius: 12,
    border: "1px solid rgba(148, 163, 184, 0.24)",
    background: "rgba(2, 6, 23, 0.78)",
    color: "#f8fafc",
    fontSize: 14,
    outline: "none",
    boxSizing: "border-box" as const,
  },
  btnBase: {
    padding: "10px 13px",
    borderRadius: 12,
    border: "1px solid rgba(148, 163, 184, 0.22)",
    background: "rgba(30, 41, 59, 0.85)",
    color: "#f1f5f9",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
  },
  btnGold: {
    background: "linear-gradient(135deg, #f59e0b 0%, #eab308 100%)",
    color: "#090d16",
    border: "1px solid rgba(254, 240, 138, 0.45)",
  },
  btnEmerald: {
    background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
    color: "#04130d",
    border: "1px solid rgba(110, 231, 183, 0.45)",
  },
};

export default function PlayPage() {
  const [tab, setTab] = useState<TabId>("arena");
  const [playerId, setPlayerId] = useState("");
  const [origin, setOrigin] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [phoneWa, setPhoneWa] = useState("");
  const [fullName, setFullName] = useState("");
  const [pin, setPin] = useState("");
  const [refCode, setRefCode] = useState("");
  const [config, setConfig] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [queue, setQueue] = useState<any[]>([]);
  const [refSummary, setRefSummary] = useState<{ t1_count: number; t2_count: number }>({
    t1_count: 0,
    t2_count: 0,
  });

  const [gameId, setGameId] = useState("crash");
  const [betAmt, setBetAmt] = useState(25000);
  const [depMethod, setDepMethod] = useState("QRIS");
  const [depAmt, setDepAmt] = useState(100000);
  const [wdMethod, setWdMethod] = useState("SHOPEEPAY");
  const [wdAmt, setWdAmt] = useState(50000);
  const [payoutNum, setPayoutNum] = useState("");
  const [payoutHolder, setPayoutHolder] = useState("");
  const [savedAccounts, setSavedAccounts] = useState<
    Array<{ method: string; number: string; holder: string }>
  >([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // Crash live state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tick, setTick] = useState(0);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [autoTarget, setAutoTarget] = useState(2.0);
  const [activeRound, setActiveRound] = useState<number | null>(null);
  const [remainingStake, setRemainingStake] = useState(0);
  const [halfTaken, setHalfTaken] = useState(false);
  const [cashedOut, setCashedOut] = useState(false);

  // Table games state
  const [roulPick, setRoulPick] = useState<"red" | "black" | "green">("red");
  const [roulDeg, setRoulDeg] = useState(0);
  const [cardPick, setCardPick] = useState<"low" | "high">("high");
  const [cardFace, setCardFace] = useState("?");
  const [dicePick, setDicePick] = useState<"low" | "mid" | "high">("high");
  const [diceFaces, setDiceFaces] = useState(["🎲", "🎲"]);

  const isCrash = gameId === "crash" || gameId === "aviator";
  const activeGame = GAMES.find((x) => x.id === gameId) || GAMES[0];

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 120);
    return () => clearInterval(id);
  }, []);

  const roundInfo = useMemo(() => {
    const betMs = 8000;
    const flyMs = 11000;
    const crashMs = 3500;
    const period = betMs + flyMs + crashMs;
    const now = Date.now();
    const roundIndex = Math.floor(now / period);
    const elapsed = now % period;
    const crashAt = roundCrashPoint(roundIndex, gameId);

    let phase: "BETTING" | "FLYING" | "CRASHED" = "BETTING";
    let mult = 1.0;
    let progress = 0;
    let leftSec = Math.ceil((betMs - elapsed) / 1000);

    if (elapsed >= betMs && elapsed < betMs + flyMs) {
      const flyElapsed = (elapsed - betMs) / 1000;
      const raw = Number(Math.exp(0.23 * flyElapsed).toFixed(2));
      progress = Math.min(1, (elapsed - betMs) / flyMs);
      if (raw >= crashAt) {
        phase = "CRASHED";
        mult = crashAt;
        progress = 1;
        leftSec = Math.ceil((period - elapsed) / 1000);
      } else {
        phase = "FLYING";
        mult = raw;
        leftSec = 0;
      }
    } else if (elapsed >= betMs + flyMs) {
      phase = "CRASHED";
      mult = crashAt;
      progress = 1;
      leftSec = Math.ceil((period - elapsed) / 1000);
    }

    const history = Array.from({ length: 18 }, (_, i) =>
      roundCrashPoint(roundIndex - 1 - i, gameId)
    );

    return { roundIndex, phase, mult, crashAt, progress, leftSec, history };
  }, [gameId, tick]);

  async function loadAll(pid?: string) {
    const id = (pid ?? playerId).trim();
    const res = await fetch(`/api/bootstrap?playerId=${encodeURIComponent(id)}`, {
      cache: "no-store",
    });
    const data = await res.json();
    setConfig(data.config || null);
    setProfile(data.profile || null);
    setQueue(Array.isArray(data.queue) ? data.queue : []);

    if (data.profile) {
      const resolvedId = data.profile.id || id;
      setPlayerId(resolvedId);
      setPayoutNum(data.profile.payout_number || "");
      setPayoutHolder(data.profile.payout_holder || "");
      setWdMethod(data.profile.payout_method || "SHOPEEPAY");

      if (data.profile.payout_number) {
        setSavedAccounts((prev) => {
          const entry = {
            method: data.profile.payout_method || "SHOPEEPAY",
            number: data.profile.payout_number,
            holder: data.profile.payout_holder || data.profile.full_name || "Pemilik",
          };
          const exists = prev.some(
            (x) => x.method === entry.method && x.number === entry.number
          );
          return exists ? prev : [entry, ...prev];
        });
      }

      const r = await fetch(
        `/api/referral?playerId=${encodeURIComponent(resolvedId)}&userId=${encodeURIComponent(resolvedId)}`,
        { cache: "no-store" }
      );
      if (r.ok) {
        const rj = await r.json();
        if (rj.summary) setRefSummary(rj.summary);
      }
    }
  }

  useEffect(() => {
    setOrigin(window.location.origin);
    const savedId = localStorage.getItem("aa_player_id") || "";
    const urlRef = new URLSearchParams(window.location.search).get("ref") || "";
    if (urlRef) setRefCode(urlRef);
    if (savedId) {
      setPlayerId(savedId);
      loadAll(savedId);
    } else {
      loadAll("");
    }
  }, []);

  async function settleBet(payload: {
    action: "bet" | "cashout50" | "cashout" | "table";
    amount: number;
    multiplier: number;
    win?: boolean;
    label: string;
  }) {
    if (!playerId) {
      setMsg("Sesi pemain belum siap.");
      return false;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/bet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId,
          gameId: activeGame.id,
          action: payload.action,
          amount: payload.amount,
          multiplier: payload.multiplier,
          win: payload.win,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Taruhan gagal");
        return false;
      }
      if (payload.action === "bet") {
        setMsg(`Taruhan ${payload.label} terpasang.`);
      } else {
        setMsg(
          data.win
            ? `${payload.label} • Menang +${rp(data.payout)}`
            : `${payload.label} • Kalah`
        );
      }
      await loadAll(playerId);
      return true;
    } finally {
      setBusy(false);
    }
  }

  // Reset ronde Crash saat berganti ronde
  useEffect(() => {
    if (!isCrash) return;
    if (activeRound !== null && activeRound !== roundInfo.roundIndex) {
      if (remainingStake > 0 && !cashedOut) {
        setMsg(`Ronde #${activeRound} crash — taruhan hangus.`);
      }
      setActiveRound(null);
      setRemainingStake(0);
      setHalfTaken(false);
      setCashedOut(false);
    }
  }, [isCrash, roundInfo.roundIndex, activeRound, remainingStake, cashedOut]);

  // Auto Tarik Crash
  useEffect(() => {
    if (!isCrash || !autoEnabled || busy || cashedOut) return;
    if (
      activeRound === roundInfo.roundIndex &&
      roundInfo.phase === "FLYING" &&
      remainingStake > 0 &&
      roundInfo.mult >= autoTarget
    ) {
      const stake = remainingStake;
      setCashedOut(true);
      setRemainingStake(0);
      settleBet({
        action: "cashout",
        amount: stake,
        multiplier: roundInfo.mult,
        win: true,
        label: `Auto Tarik ${roundInfo.mult.toFixed(2)}x`,
      });
    }
  }, [
    isCrash,
    autoEnabled,
    autoTarget,
    busy,
    cashedOut,
    activeRound,
    roundInfo.roundIndex,
    roundInfo.phase,
    roundInfo.mult,
    remainingStake,
  ]);

  // Gambar canvas Crash
  useEffect(() => {
    if (!isCrash || tab !== "arena") return;
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const w = cv.width;
    const h = cv.height;
    ctx.clearRect(0, 0, w, h);

    const p = roundInfo.phase === "BETTING" ? 0.08 : roundInfo.progress;
    const startX = 36;
    const startY = h - 30;
    const endX = startX + (w - 96) * Math.pow(p, 0.72);
    const endY = startY - (h - 76) * Math.pow(p, 0.65);

    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo((startX + endX) / 2, startY, endX, endY);
    ctx.strokeStyle = roundInfo.phase === "CRASHED" ? "#f87171" : "#facc15";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.font = "30px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      roundInfo.phase === "CRASHED" ? "💥" : gameId === "aviator" ? "✈️" : "🚀",
      endX,
      endY
    );
  }, [isCrash, tab, gameId, roundInfo.phase, roundInfo.progress]);

  async function submitAuth() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: authMode, phoneWa, fullName, pin, refCode }),
      });
      const data = await res.json();
      if (!res.ok || !data?.profile?.id) {
        setMsg(data?.error || "Gagal auth");
        return;
      }
      localStorage.setItem("aa_player_id", data.profile.id);
      setPlayerId(data.profile.id);
      setMsg("Berhasil masuk.");
      setTab("arena");
      await loadAll(data.profile.id);
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    localStorage.removeItem("aa_player_id");
    setPlayerId("");
    setProfile(null);
    setQueue([]);
    setMsg("Keluar dari sesi.");
  }

  async function handleCrashBet() {
    if (busy || roundInfo.phase !== "BETTING") return setMsg("Tunggu fase TARUHAN dimulai.");
    if (activeRound === roundInfo.roundIndex) return setMsg("Taruhan ronde ini sudah aktif.");
    const amt = Math.floor(Number(betAmt) || 0);
    const ok = await settleBet({
      action: "bet",
      amount: amt,
      multiplier: 0,
      win: false,
      label: `${activeGame.name} #${roundInfo.roundIndex}`,
    });
    if (ok) {
      setActiveRound(roundInfo.roundIndex);
      setRemainingStake(amt);
      setHalfTaken(false);
      setCashedOut(false);
    }
  }

  async function handleTake50() {
    if (busy || roundInfo.phase !== "FLYING" || halfTaken || remainingStake <= 0) return;
    const half = Math.max(1, Math.floor(remainingStake * 0.5));
    const ok = await settleBet({
      action: "cashout50",
      amount: half,
      multiplier: roundInfo.mult,
      win: true,
      label: `Ambil 50% @ ${roundInfo.mult.toFixed(2)}x`,
    });
    if (ok) {
      setHalfTaken(true);
      setRemainingStake((s) => Math.max(0, s - half));
    }
  }

  async function handleCashout() {
    if (busy || roundInfo.phase !== "FLYING" || cashedOut || remainingStake <= 0) return;
    const stake = remainingStake;
    setCashedOut(true);
    setRemainingStake(0);
    await settleBet({
      action: "cashout",
      amount: stake,
      multiplier: roundInfo.mult,
      win: true,
      label: `Cashout @ ${roundInfo.mult.toFixed(2)}x`,
    });
  }

  async function handleTablePlay() {
    if (busy) return;
    const amt = Math.floor(Number(betAmt) || 0);
    let mult = activeGame.mult;
    let win = false;
    let label = activeGame.name;

    if (gameId === "roulette") {
      const roll = Math.random();
      win = roulPick === "green" ? roll < 0.08 : roll < 0.48;
      mult = roulPick === "green" ? 36 : 2;
      setRoulDeg((d) => d + 720 + Math.floor(Math.random() * 360));
      label = `Roulette ${roulPick.toUpperCase()}`;
    } else if (gameId === "dice") {
      const a = Math.floor(Math.random() * 6) + 1;
      const b = Math.floor(Math.random() * 6) + 1;
      const faces = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
      setDiceFaces([faces[a - 1], faces[b - 1]]);
      const sum = a + b;
      const out = sum === 7 ? "mid" : sum >= 8 ? "high" : "low";
      win = out === dicePick;
      mult = dicePick === "mid" ? 5 : 1.9;
      label = `Dadu total ${sum}`;
    } else {
      const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
      const idx = Math.floor(Math.random() * ranks.length);
      setCardFace(ranks[idx]);
      const isHigh = idx >= 7;
      win = (cardPick === "high") === isHigh;
      mult = activeGame.mult;
      label = `Kartu ${ranks[idx]}`;
    }

    await settleBet({ action: "table", amount: amt, multiplier: mult, win, label });
  }

  async function claimAd() {
    if (busy || !playerId) return;
    setBusy(true);
    try {
      const res = await fetch("/api/ad-claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, idempotencyKey: crypto.randomUUID() }),
      });
      const data = await res.json();
      setMsg(res.ok ? `Klaim iklan +${num(data.reward_coins)} koin` : data.error || "Iklan gagal");
      await loadAll(playerId);
    } finally {
      setBusy(false);
    }
  }

  async function convertCoins() {
    if (busy || !playerId) return;
    setBusy(true);
    try {
      const res = await fetch("/api/convert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, idempotencyKey: crypto.randomUUID() }),
      });
      const data = await res.json();
      setMsg(res.ok ? "Koin ditukar ke Saldo Hasil Iklan" : data.error || "Tukar gagal");
      await loadAll(playerId);
    } finally {
      setBusy(false);
    }
  }

  async function savePayout() {
    if (busy || !playerId) return;
    if (!payoutNum.trim() || !payoutHolder.trim()) {
      return setMsg("Isi nomor rekening/HP dan atas nama.");
    }
    setBusy(true);
    try {
      const res = await fetch("/api/payout-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId,
          method: wdMethod,
          number: payoutNum.trim(),
          holder: payoutHolder.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) return setMsg(data.error || "Gagal simpan rekening");
      setSavedAccounts((prev) => [
        { method: wdMethod, number: payoutNum.trim(), holder: payoutHolder.trim() },
        ...prev.filter((x) => !(x.method === wdMethod && x.number === payoutNum.trim())),
      ]);
      setMsg("Rekening penarikan tersimpan.");
      await loadAll(playerId);
    } finally {
      setBusy(false);
    }
  }

  async function submitQueue(kind: "DEPO" | "WD") {
    if (busy || !playerId) return;
    setBusy(true);
    try {
      const res = await fetch("/api/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          playerId,
          method: kind === "DEPO" ? depMethod : wdMethod,
          amount: kind === "DEPO" ? depAmt : wdAmt,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const data = await res.json();
      setMsg(res.ok ? `${kind} masuk antrean Admin` : data.error || "Gagal ajukan");
      await loadAll(playerId);
      if (res.ok) setTab("history");
    } finally {
      setBusy(false);
    }
  }

  if (!profile) {
    return (
      <main style={{ ...ui.page, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ ...ui.surface, width: "100%", maxWidth: 420 }}>
          <div style={{ fontSize: 11, letterSpacing: 1.4, color: "#fbbf24", fontWeight: 800 }}>
            AURELIA ARENA
          </div>
          <h2 style={{ margin: "4px 0 12px", fontSize: 22 }}>
            {authMode === "login" ? "Masuk ke Akun" : "Daftar Pemain Baru"}
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
            <button
              type="button"
              style={{ ...ui.btnBase, ...(authMode === "login" ? ui.btnGold : {}) }}
              onClick={() => setAuthMode("login")}
              disabled={busy}
            >
              Login
            </button>
            <button
              type="button"
              style={{ ...ui.btnBase, ...(authMode === "register" ? ui.btnGold : {}) }}
              onClick={() => setAuthMode("register")}
              disabled={busy}
            >
              Daftar
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            <input style={ui.input} placeholder="No. WhatsApp" value={phoneWa} onChange={(e) => setPhoneWa(e.target.value)} />
            {authMode === "register" && (
              <input style={ui.input} placeholder="Nama Lengkap" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            )}
            <input style={ui.input} type="password" placeholder="PIN (min 4 digit)" value={pin} onChange={(e) => setPin(e.target.value)} />
            {authMode === "register" && (
              <input style={ui.input} placeholder="Kode Referral (opsional)" value={refCode} onChange={(e) => setRefCode(e.target.value)} />
            )}
            <button type="button" style={{ ...ui.btnBase, ...ui.btnEmerald, marginTop: 4 }} onClick={submitAuth} disabled={busy}>
              {busy ? "Memproses..." : authMode === "login" ? "Masuk Sekarang" : "Daftar Sekarang"}
            </button>
          </div>
          {msg && <p style={{ marginTop: 10, fontSize: 12, color: "#cbd5e1" }}>{msg}</p>}
        </div>
      </main>
    );
  }

  const rekMap: Record<string, string> = {
    DANA: config?.rek_dana || "-",
    BCA: config?.rek_bca || "-",
    SHOPEEPAY: config?.rek_shopeepay || "-",
    SEABANK: config?.rek_seabank || "-",
  };
  const refUrl = origin ? `${origin}/play?ref=${profile.ref_code || ""}` : "";

  return (
    <main style={ui.page}>
      <div style={ui.container}>
        <header style={{ ...ui.surface, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 11, fontWeight: 800, padding: "4px 9px", borderRadius: 999, background: "rgba(16, 185, 129, 0.16)", color: "#6ee7b7" }}>
              LIVE
            </span>
            <strong style={{ fontSize: 15 }}>{config?.banner_text || "Aurelia Arena"}</strong>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, padding: "5px 11px", borderRadius: 999, background: "rgba(30, 41, 59, 0.9)" }}>
            {profile.full_name || profile.phone_wa}
          </div>
          {msg && (
            <div style={{ width: "100%", fontSize: 12, color: "#fde68a", background: "rgba(245, 158, 11, 0.12)", border: "1px solid rgba(245, 158, 11, 0.28)", borderRadius: 10, padding: "7px 11px" }}>
              {msg}
            </div>
          )}
        </header>

        <section style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <div style={{ ...ui.surface, borderTop: "3px solid #f59e0b" }}>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>Saldo Deposit (Game)</div>
            <div style={{ fontSize: 21, fontWeight: 900, marginTop: 4 }}>{rp(profile.deposit_balance)}</div>
          </div>
          <div style={{ ...ui.surface, borderTop: "3px solid #10b981" }}>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>Saldo Hasil Iklan</div>
            <div style={{ fontSize: 21, fontWeight: 900, marginTop: 4 }}>{rp(profile.ad_reward_balance)}</div>
          </div>
          <div style={{ ...ui.surface, borderTop: "3px solid #a855f7" }}>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>Koin Iklan</div>
            <div style={{ fontSize: 21, fontWeight: 900, marginTop: 4 }}>{num(profile.coins)}</div>
          </div>
          <div style={{ ...ui.surface, borderTop: "3px solid #38bdf8" }}>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>Ref 2 Lapis (T1:{refSummary.t1_count} • T2:{refSummary.t2_count})</div>
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 6 }}>
              {rp(profile.ref_earned_idr)} • {num(profile.ref_earned_coins)} Koin
            </div>
          </div>
        </section>

        {tab === "arena" && (
          <section style={ui.surface}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, marginBottom: 12 }}>
              {GAMES.map((g) => {
                const active = gameId === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGameId(g.id)}
                    disabled={busy}
                    style={{
                      ...ui.btnBase,
                      textAlign: "left",
                      background: active ? "rgba(245,158,11,0.22)" : "rgba(2, 6, 23, 0.7)",
                      borderColor: active ? "#f59e0b" : "rgba(148, 163, 184, 0.16)",
                    }}
                  >
                    <div>{g.ico} {g.mult}x</div>
                    <div style={{ fontSize: 12 }}>{g.name}</div>
                  </button>
                );
              })}
            </div>

            {isCrash ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ borderRadius: 16, overflow: "hidden", background: "radial-gradient(circle at 50% 35%, #2e1065, #090512 80%)", padding: 12 }}>
                  <canvas ref={canvasRef} width={640} height={210} style={{ width: "100%", height: 180, display: "block" }} />
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
                    <span style={{ fontSize: 12, color: "#cbd5e1" }}>
                      RONDE #{roundInfo.roundIndex} • {roundInfo.phase === "BETTING" ? `TARUHAN ${roundInfo.leftSec}s` : roundInfo.phase}
                    </span>
                    <strong style={{ fontSize: 28, color: roundInfo.phase === "CRASHED" ? "#f87171" : "#4ade80" }}>
                      {roundInfo.phase === "BETTING" ? `${roundInfo.leftSec}s` : `${roundInfo.mult.toFixed(2)}x`}
                    </strong>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6 }}>
                  {[10000, 25000, 50000, 100000].map((v) => (
                    <button key={v} type="button" style={ui.btnBase} onClick={() => setBetAmt(v)}>
                      {rp(v)}
                    </button>
                  ))}
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input style={{ ...ui.input, flex: 1, minWidth: 110 }} type="number" value={betAmt} onChange={(e) => setBetAmt(Number(e.target.value))} />
                  <button type="button" style={{ ...ui.btnBase, ...ui.btnEmerald }} onClick={handleCrashBet} disabled={busy || roundInfo.phase !== "BETTING" || activeRound === roundInfo.roundIndex}>
                    Pasang
                  </button>
                  <button type="button" style={{ ...ui.btnBase, background: "#7c3aed", color: "#fff" }} onClick={handleTake50} disabled={busy || roundInfo.phase !== "FLYING" || halfTaken || remainingStake <= 0}>
                    Ambil 50%
                  </button>
                  <button type="button" style={{ ...ui.btnBase, ...ui.btnGold }} onClick={handleCashout} disabled={busy || roundInfo.phase !== "FLYING" || cashedOut || remainingStake <= 0}>
                    Cashout
                  </button>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "#cbd5e1" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input type="checkbox" checked={autoEnabled} onChange={(e) => setAutoEnabled(e.target.checked)} />
                    Auto Tarik
                  </label>
                  <div>
                    Target:{" "}
                    <input type="number" step="0.1" min="1.1" value={autoTarget} onChange={(e) => setAutoTarget(Math.max(1.1, Number(e.target.value) || 2))} style={{ width: 70, padding: "4px 6px", borderRadius: 8, background: "#020617", color: "#fff", border: "1px solid #334155" }} />{" "}
                    x
                  </div>
                </div>

                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  {roundInfo.history.map((m, idx) => (
                    <span key={idx} style={{ fontSize: 11, padding: "3px 7px", borderRadius: 7, background: m >= 2 ? "#15803d" : m > 1 ? "#334155" : "#991b1b", color: "#fff" }}>
                      {m.toFixed(2)}x
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ padding: 14, borderRadius: 16, background: "rgba(2,6,23,0.7)", border: "1px solid rgba(148,163,184,0.18)" }}>
                {gameId === "roulette" && (
                  <div style={{ textAlign: "center", marginBottom: 12 }}>
                    <div style={{ width: 110, height: 110, margin: "0 auto 10px", borderRadius: "50%", border: "5px solid #facc15", background: "conic-gradient(#dc2626 0 150deg, #111827 150deg 320deg, #16a34a 320deg 360deg)", transform: `rotate(${roulDeg}deg)`, transition: "transform 1.1s ease-out" }} />
                    <div style={{ display: "flex", gap: 8 }}>
                      {(["red", "black", "green"] as const).map((p) => (
                        <button key={p} type="button" onClick={() => setRoulPick(p)} style={{ ...ui.btnBase, flex: 1, borderColor: roulPick === p ? "#facc15" : undefined }}>
                          {p === "red" ? "Merah (2x)" : p === "black" ? "Hitam (2x)" : "Hijau 0 (36x)"}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {gameId === "dice" && (
                  <div style={{ textAlign: "center", marginBottom: 12 }}>
                    <div style={{ fontSize: 38, marginBottom: 8 }}>{diceFaces[0]} {diceFaces[1]}</div>
                    <div style={{ display: "flex", gap: 8 }}>
                      {(["low", "mid", "high"] as const).map((p) => (
                        <button key={p} type="button" onClick={() => setDicePick(p)} style={{ ...ui.btnBase, flex: 1, borderColor: dicePick === p ? "#facc15" : undefined }}>
                          {p === "low" ? "Kecil (1.9x)" : p === "mid" ? "Seri 7 (5x)" : "Besar (1.9x)"}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {gameId !== "roulette" && gameId !== "dice" && (
                  <div style={{ textAlign: "center", marginBottom: 12 }}>
                    <div style={{ width: 84, height: 112, margin: "0 auto 10px", borderRadius: 12, background: "#fff", color: "#0f172a", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32, fontWeight: 900 }}>
                      {cardFace}
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      {(["low", "high"] as const).map((p) => (
                        <button key={p} type="button" onClick={() => setCardPick(p)} style={{ ...ui.btnBase, flex: 1, borderColor: cardPick === p ? "#facc15" : undefined }}>
                          {p === "low" ? "Kecil A-7" : "Besar 8-K"}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", gap: 8 }}>
                  <input style={{ ...ui.input, flex: 1 }} type="number" value={betAmt} onChange={(e) => setBetAmt(Number(e.target.value))} />
                  <button type="button" style={{ ...ui.btnBase, ...ui.btnEmerald }} onClick={handleTablePlay} disabled={busy}>
                    Main ({activeGame.mult}x)
                  </button>
                </div>
              </div>
            )}

            <div style={{ height: 1, background: "rgba(148, 163, 184, 0.14)", margin: "16px 0" }} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button type="button" style={ui.btnBase} onClick={claimAd} disabled={busy}>
                Klaim Iklan (+{num(config?.ad_coins_reward || 2500)})
              </button>
              <button type="button" style={{ ...ui.btnBase, ...ui.btnGold }} onClick={convertCoins} disabled={busy}>
                Tukar {num(config?.coins_per_convert || 10000)} → {rp(config?.convert_payout_idr || 5000)}
              </button>
            </div>
          </section>
        )}

        {tab === "wallet" && (
          <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 12 }}>
            <div style={ui.surface}>
              <strong style={{ fontSize: 15 }}>Deposit Saldo Game</strong>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
                <select style={ui.input} value={depMethod} onChange={(e) => setDepMethod(e.target.value)}>
                  <option value="QRIS">QRIS</option>
                  <option value="DANA">DANA</option>
                  <option value="BCA">BCA</option>
                  <option value="SHOPEEPAY">ShopeePay</option>
                  <option value="SEABANK">SeaBank</option>
                </select>
                <input style={ui.input} type="number" value={depAmt} onChange={(e) => setDepAmt(Number(e.target.value))} />
                <button type="button" style={{ ...ui.btnBase, ...ui.btnEmerald }} onClick={() => submitQueue("DEPO")} disabled={busy}>
                  Ajukan Depo
                </button>
              </div>
              <div style={{ marginTop: 10, fontSize: 12, color: "#94a3b8" }}>
                {depMethod === "QRIS"
                  ? config?.qris_image_url
                    ? <img src={config.qris_image_url} alt="QRIS" style={{ width: 140, borderRadius: 10 }} />
                    : "QRIS belum diupload admin"
                  : `Tujuan: ${rekMap[depMethod] || "-"}`}
              </div>
            </div>

            <div style={ui.surface}>
              <strong style={{ fontSize: 15 }}>Penarikan (WD)</strong>
              <div style={{ marginTop: 10, padding: 10, borderRadius: 12, background: "rgba(2, 6, 23, 0.65)", fontSize: 12 }}>
                Rekening aktif: <strong>{wdMethod}</strong> • {payoutNum || "Belum diatur"} ({payoutHolder || "-"})
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
                <input style={ui.input} type="number" value={wdAmt} onChange={(e) => setWdAmt(Number(e.target.value))} />
                <button type="button" style={{ ...ui.btnBase, ...ui.btnGold }} onClick={() => submitQueue("WD")} disabled={busy}>
                  Ajukan WD
                </button>
                <button type="button" style={ui.btnBase} onClick={() => setTab("profile")}>
                  Kelola Rekening di Profil
                </button>
              </div>
            </div>
          </section>
        )}

        {tab === "referral" && (
          <section style={ui.surface}>
            <strong style={{ fontSize: 15 }}>Program Referral 2 Lapis</strong>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <input style={{ ...ui.input, flex: 1 }} readOnly value={refUrl} />
              <button type="button" style={{ ...ui.btnBase, ...ui.btnGold }} onClick={() => { if (refUrl && navigator.clipboard) navigator.clipboard.writeText(refUrl).catch(() => {}); setMsg("Link referral disalin."); }}>
                Salin
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 12 }}>
              <div style={{ ...ui.surface, background: "rgba(2, 6, 23, 0.65)" }}>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>Undangan Tier 1</div>
                <div style={{ fontSize: 22, fontWeight: 900, marginTop: 4 }}>{refSummary.t1_count}</div>
              </div>
              <div style={{ ...ui.surface, background: "rgba(2, 6, 23, 0.65)" }}>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>Undangan Tier 2</div>
                <div style={{ fontSize: 22, fontWeight: 900, marginTop: 4 }}>{refSummary.t2_count}</div>
              </div>
            </div>
          </section>
        )}

        {tab === "profile" && (
          <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 12 }}>
            <div style={ui.surface}>
              <strong style={{ fontSize: 15 }}>Profil Akun</strong>
              <div style={{ fontSize: 13, color: "#cbd5e1", marginTop: 10, display: "grid", gap: 6 }}>
                <div>Nama: <strong>{profile.full_name || "-"}</strong></div>
                <div>No. WA: <strong>{profile.phone_wa || "-"}</strong></div>
                <div>Kode Ref: <strong>{profile.ref_code || "-"}</strong></div>
              </div>
              <button type="button" style={{ ...ui.btnBase, marginTop: 14 }} onClick={logout}>
                Keluar Akun
              </button>
            </div>

            <div style={ui.surface}>
              <strong style={{ fontSize: 15 }}>Tambah / Ubah Metode Penarikan</strong>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
                <select style={ui.input} value={wdMethod} onChange={(e) => setWdMethod(e.target.value)}>
                  {PAYOUT_METHODS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                <input style={ui.input} placeholder="No. Rekening / HP" value={payoutNum} onChange={(e) => setPayoutNum(e.target.value)} />
                <input style={ui.input} placeholder="Atas Nama" value={payoutHolder} onChange={(e) => setPayoutHolder(e.target.value)} />
                <button type="button" style={{ ...ui.btnBase, ...ui.btnEmerald }} onClick={savePayout} disabled={busy || Boolean(profile.payout_locked)}>
                  {profile.payout_locked ? "Terkunci" : "Simpan Rekening"}
                </button>
              </div>
              {savedAccounts.map((acc, i) => (
                <div key={`${acc.method}-${acc.number}-${i}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderTop: "1px solid rgba(148,163,184,0.14)", fontSize: 12 }}>
                  <div><strong>{acc.method}</strong> • {acc.number} ({acc.holder})</div>
                  <button type="button" style={{ ...ui.btnBase, padding: "5px 10px", fontSize: 11 }} onClick={() => { setWdMethod(acc.method); setPayoutNum(acc.number); setPayoutHolder(acc.holder); setMsg("Metode aktif dipilih."); }}>
                    Pakai
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === "history" && (
          <section style={{ ...ui.surface, overflowX: "auto" }}>
            <strong style={{ fontSize: 15, display: "block", marginBottom: 10 }}>Riwayat Transaksi</strong>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ color: "#94a3b8", borderBottom: "1px solid rgba(148,163,184,0.18)" }}>
                  <th style={{ textAlign: "left", padding: "8px 6px" }}>Jenis</th>
                  <th style={{ textAlign: "left", padding: "8px 6px" }}>Metode</th>
                  <th style={{ textAlign: "left", padding: "8px 6px" }}>Nominal</th>
                  <th style={{ textAlign: "left", padding: "8px 6px" }}>Sumber WD</th>
                  <th style={{ textAlign: "left", padding: "8px 6px" }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {queue.length === 0 ? (
                  <tr><td colSpan={5} style={{ padding: 12, color: "#94a3b8" }}>Belum ada transaksi.</td></tr>
                ) : (
                  queue.map((q) => (
                    <tr key={q.id} style={{ borderBottom: "1px solid rgba(148,163,184,0.1)" }}>
                      <td style={{ padding: "9px 6px" }}>{q.kind}</td>
                      <td style={{ padding: "9px 6px" }}>{q.method}</td>
                      <td style={{ padding: "9px 6px" }}>{rp(q.amount)}</td>
                      <td style={{ padding: "9px 6px" }}>{q.wd_source || "-"}</td>
                      <td style={{ padding: "9px 6px" }}>{q.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        )}
      </div>

      <nav style={{ position: "fixed", left: 10, right: 10, bottom: 10, maxWidth: 920, margin: "0 auto", display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 5, padding: 6, borderRadius: 18, background: "rgba(9, 13, 24, 0.92)", border: "1px solid rgba(148, 163, 184, 0.22)", zIndex: 30 }}>
        {(
          [
            ["arena", "🎮", "Game"],
            ["wallet", "💳", "Depo/WD"],
            ["referral", "👥", "Undang"],
            ["profile", "👤", "Profil"],
            ["history", "🧾", "Riwayat"],
          ] as Array<[TabId, string, string]>
        ).map(([id, ico, label]) => {
          const active = tab === id;
          return (
            <button key={id} type="button" onClick={() => setTab(id)} style={{ border: "none", borderRadius: 13, padding: "7px 4px", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 2, background: active ? "linear-gradient(135deg, #f59e0b, #eab308)" : "transparent", color: active ? "#090d16" : "#cbd5e1", fontWeight: 800, fontSize: 11 }}>
              <span style={{ fontSize: 14, lineHeight: 1 }}>{ico}</span>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </main>
  );
}
