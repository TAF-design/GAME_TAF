"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Props = {
  gameId: string;
  gameName: string;
  baseMult: number;
  depositBalance: number;
  busy: boolean;
  onSettleBet: (payload: {
    action: "bet" | "cashout50" | "cashout" | "table";
    amount: number;
    multiplier: number;
    win?: boolean;
    label: string;
  }) => Promise<boolean>;
};

const rp = (n: number) =>
  "Rp " + Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("id-ID");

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

export default function GameArena({
  gameId,
  gameName,
  baseMult,
  depositBalance,
  busy,
  onSettleBet,
}: Props) {
  const isCrash = gameId === "crash" || gameId === "aviator";
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [amount, setAmount] = useState(25000);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [autoTarget, setAutoTarget] = useState(2.0);
  const [activeRound, setActiveRound] = useState<number | null>(null);
  const [remainingStake, setRemainingStake] = useState(0);
  const [halfTaken, setHalfTaken] = useState(false);
  const [cashedOut, setCashedOut] = useState(false);
  const [statusTxt, setStatusTxt] = useState("Siap pasang taruhan di ronde berikutnya.");

  // Table states
  const [roulPick, setRoulPick] = useState<"red" | "black" | "green">("red");
  const [roulDeg, setRoulDeg] = useState(0);
  const [cardPick, setCardPick] = useState<"low" | "high">("high");
  const [cardFace, setCardFace] = useState("?");
  const [dicePick, setDicePick] = useState<"low" | "mid" | "high">("high");
  const [diceFaces, setDiceFaces] = useState(["🎲", "🎲"]);

  const [tick, setTick] = useState(0);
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

  // Reset ronde jika berganti ronde
  useEffect(() => {
    if (!isCrash) return;
    if (activeRound !== null && activeRound !== roundInfo.roundIndex) {
      if (remainingStake > 0 && !cashedOut) {
        setStatusTxt(`Ronde #${activeRound} crash — taruhan hangus.`);
      }
      setActiveRound(null);
      setRemainingStake(0);
      setHalfTaken(false);
      setCashedOut(false);
    }
  }, [isCrash, roundInfo.roundIndex, activeRound, remainingStake, cashedOut]);

  // Auto tarik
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
      onSettleBet({
        action: "cashout",
        amount: stake,
        multiplier: roundInfo.mult,
        win: true,
        label: `Auto Tarik ${roundInfo.mult.toFixed(2)}x`,
      }).then((ok) => {
        if (ok) setStatusTxt(`Auto Tarik @ ${roundInfo.mult.toFixed(2)}x berhasil.`);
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
    onSettleBet,
  ]);

  // Gambar canvas Crash
  useEffect(() => {
    if (!isCrash) return;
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
  }, [isCrash, gameId, roundInfo.phase, roundInfo.progress]);

  async function handleCrashBet() {
    if (busy || roundInfo.phase !== "BETTING") {
      return setStatusTxt("Tunggu fase TARUHAN dimulai.");
    }
    if (activeRound === roundInfo.roundIndex) {
      return setStatusTxt("Taruhan ronde ini sudah aktif.");
    }
    const amt = Math.floor(Number(amount) || 0);
    if (amt < 1000) return setStatusTxt("Minimal taruhan Rp 1.000.");
    if (amt > depositBalance) return setStatusTxt("Saldo deposit tidak mencukupi.");

    const ok = await onSettleBet({
      action: "bet",
      amount: amt,
      multiplier: 0,
      win: false,
      label: `${gameName} #${roundInfo.roundIndex}`,
    });
    if (ok) {
      setActiveRound(roundInfo.roundIndex);
      setRemainingStake(amt);
      setHalfTaken(false);
      setCashedOut(false);
      setStatusTxt(`Aktif ${rp(amt)} di Ronde #${roundInfo.roundIndex}.`);
    }
  }

  async function handleTake50() {
    if (busy || roundInfo.phase !== "FLYING" || halfTaken || remainingStake <= 0) return;
    const half = Math.max(1, Math.floor(remainingStake * 0.5));
    const ok = await onSettleBet({
      action: "cashout50",
      amount: half,
      multiplier: roundInfo.mult,
      win: true,
      label: `Ambil 50% @ ${roundInfo.mult.toFixed(2)}x`,
    });
    if (ok) {
      setHalfTaken(true);
      setRemainingStake((s) => Math.max(0, s - half));
      setStatusTxt(`50% diamankan @ ${roundInfo.mult.toFixed(2)}x.`);
    }
  }

  async function handleCashout() {
    if (busy || roundInfo.phase !== "FLYING" || cashedOut || remainingStake <= 0) return;
    const stake = remainingStake;
    setCashedOut(true);
    setRemainingStake(0);
    const ok = await onSettleBet({
      action: "cashout",
      amount: stake,
      multiplier: roundInfo.mult,
      win: true,
      label: `Cashout @ ${roundInfo.mult.toFixed(2)}x`,
    });
    if (ok) setStatusTxt(`Cashout @ ${roundInfo.mult.toFixed(2)}x berhasil.`);
  }

  async function handleTablePlay() {
    if (busy) return;
    const amt = Math.floor(Number(amount) || 0);
    if (amt < 1000) return setStatusTxt("Minimal taruhan Rp 1.000.");
    if (amt > depositBalance) return setStatusTxt("Saldo deposit tidak mencukupi.");

    let mult = baseMult;
    let win = false;
    let label = gameName;

    if (gameId === "roulette") {
      const roll = Math.random();
      const hit = roulPick === "green" ? roll < 0.08 : roll < 0.48;
      mult = roulPick === "green" ? 36 : 2;
      win = hit;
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
      mult = baseMult;
      label = `Kartu ${ranks[idx]}`;
    }

    const ok = await onSettleBet({ action: "table", amount: amt, multiplier: mult, win, label });
    if (ok) {
      setStatusTxt(win ? `${label} • MENANG (${mult}x)` : `${label} • KALAH`);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
      {isCrash ? (
        <>
          <div
            style={{
              position: "relative",
              borderRadius: 16,
              overflow: "hidden",
              background: "radial-gradient(circle at 50% 35%, #2e1065, #090512 80%)",
              border: "1px solid rgba(148,163,184,0.2)",
              padding: 12,
            }}
          >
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

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              style={{ flex: 1, minWidth: 110, padding: 10, borderRadius: 10, background: "#020617", color: "#fff", border: "1px solid #334155" }}
            />
            <button type="button" onClick={handleCrashBet} disabled={busy || roundInfo.phase !== "BETTING" || activeRound === roundInfo.roundIndex} style={{ padding: "10px 14px", borderRadius: 10, background: "#10b981", color: "#04130d", fontWeight: 800, border: "none", cursor: "pointer" }}>
              Pasang
            </button>
            <button type="button" onClick={handleTake50} disabled={busy || roundInfo.phase !== "FLYING" || halfTaken || remainingStake <= 0} style={{ padding: "10px 14px", borderRadius: 10, background: "#7c3aed", color: "#fff", fontWeight: 800, border: "none", cursor: "pointer" }}>
              Ambil 50%
            </button>
            <button type="button" onClick={handleCashout} disabled={busy || roundInfo.phase !== "FLYING" || cashedOut || remainingStake <= 0} style={{ padding: "10px 14px", borderRadius: 10, background: "#f59e0b", color: "#090d16", fontWeight: 800, border: "none", cursor: "pointer" }}>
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
              <input
                type="number"
                step="0.1"
                min="1.1"
                value={autoTarget}
                onChange={(e) => setAutoTarget(Math.max(1.1, Number(e.target.value) || 2))}
                style={{ width: 70, padding: "4px 6px", borderRadius: 8, background: "#020617", color: "#fff", border: "1px solid #334155" }}
              />{" "}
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
        </>
      ) : (
        <div style={{ padding: 14, borderRadius: 16, background: "rgba(2,6,23,0.7)", border: "1px solid rgba(148,163,184,0.18)" }}>
          {gameId === "roulette" && (
            <div style={{ textAlign: "center", marginBottom: 12 }}>
              <div style={{ width: 110, height: 110, margin: "0 auto 10px", borderRadius: "50%", border: "5px solid #facc15", background: "conic-gradient(#dc2626 0 150deg, #111827 150deg 320deg, #16a34a 320deg 360deg)", transform: `rotate(${roulDeg}deg)`, transition: "transform 1.1s ease-out" }} />
              <div style={{ display: "flex", gap: 8 }}>
                {(["red", "black", "green"] as const).map((p) => (
                  <button key={p} type="button" onClick={() => setRoulPick(p)} style={{ flex: 1, padding: 9, borderRadius: 10, border: roulPick === p ? "2px solid #facc15" : "1px solid #334155", background: "#0f172a", color: "#fff", fontWeight: 700 }}>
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
                  <button key={p} type="button" onClick={() => setDicePick(p)} style={{ flex: 1, padding: 9, borderRadius: 10, border: dicePick === p ? "2px solid #facc15" : "1px solid #334155", background: "#0f172a", color: "#fff", fontWeight: 700 }}>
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
                  <button key={p} type="button" onClick={() => setCardPick(p)} style={{ flex: 1, padding: 9, borderRadius: 10, border: cardPick === p ? "2px solid #facc15" : "1px solid #334155", background: "#0f172a", color: "#fff", fontWeight: 700 }}>
                    {p === "low" ? "Kecil A-7" : "Besar 8-K"}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              style={{ flex: 1, padding: 10, borderRadius: 10, background: "#020617", color: "#fff", border: "1px solid #334155" }}
            />
            <button type="button" onClick={handleTablePlay} disabled={busy} style={{ padding: "10px 16px", borderRadius: 10, background: "#10b981", color: "#04130d", fontWeight: 800, border: "none", cursor: "pointer" }}>
              Main ({baseMult}x)
            </button>
          </div>
        </div>
      )}

      <div style={{ fontSize: 12, color: "#fde68a" }}>{statusTxt}</div>
    </div>
  );
}
