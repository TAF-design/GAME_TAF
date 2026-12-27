"use client";

import { useEffect, useState } from "react";

const GAMES = [
  { id: "crash", name: "Crash Rocket", mult: 2.1 },
  { id: "aviator", name: "Sky Curve", mult: 1.95 },
  { id: "roulette", name: "Roulette", mult: 2.0 },
  { id: "baccarat", name: "Baccarat Mini", mult: 1.95 },
  { id: "mines", name: "Mines Grid", mult: 2.25 },
  { id: "dice", name: "Sic Bo Rush", mult: 1.9 },
];

const rp = (n: unknown) =>
  "Rp " + Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("id-ID");

const num = (n: unknown) =>
  Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("id-ID");

export default function PlayPage() {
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
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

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
      setPlayerId(data.profile.id || id);
      setPayoutNum(data.profile.payout_number || "");
      setPayoutHolder(data.profile.payout_holder || "");
      setWdMethod(data.profile.payout_method || "SHOPEEPAY");

      const r = await fetch(`/api/referral?playerId=${encodeURIComponent(data.profile.id || id)}`, {
        cache: "no-store",
      });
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
      await loadAll(data.profile.id);
    } finally {
      setBusy(false);
    }
  }

  async function placeBet() {
    if (busy) return;
    if (!playerId) return setMsg("Sesi pemain belum siap, silakan masuk ulang.");
    const g = GAMES.find((x) => x.id === gameId) || GAMES[0];
    setBusy(true);
    try {
      const res = await fetch("/api/bet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId,
          gameId: g.id,
          amount: betAmt,
          multiplier: g.mult,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Taruhan gagal");
        return;
      }
      setMsg(data.win ? `Menang +${rp(data.payout)}` : `Kalah -${rp(betAmt)}`);
      await loadAll(playerId);
    } finally {
      setBusy(false);
    }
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
    setBusy(true);
    try {
      const res = await fetch("/api/payout-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId,
          method: wdMethod,
          number: payoutNum,
          holder: payoutHolder,
        }),
      });
      const data = await res.json();
      setMsg(res.ok ? "Rekening tersimpan" : data.error || "Gagal simpan rekening");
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
    } finally {
      setBusy(false);
    }
  }

  if (!profile) {
    return (
      <main className="wrap" style={{ maxWidth: 440 }}>
        <div className="card">
          <h2>Aurelia Arena — Masuk</h2>
          <div className="row">
            <button
              type="button"
              className={`btn ${authMode === "login" ? "gold" : ""}`}
              onClick={() => setAuthMode("login")}
              disabled={busy}
            >
              Login
            </button>
            <button
              type="button"
              className={`btn ${authMode === "register" ? "gold" : ""}`}
              onClick={() => setAuthMode("register")}
              disabled={busy}
            >
              Daftar
            </button>
          </div>
          <div className="row">
            <input
              placeholder="No. WhatsApp"
              value={phoneWa}
              onChange={(e) => setPhoneWa(e.target.value)}
              style={{ width: "100%" }}
            />
            {authMode === "register" && (
              <input
                placeholder="Nama Lengkap"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                style={{ width: "100%" }}
              />
            )}
            <input
              type="password"
              placeholder="PIN (min 4 digit)"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              style={{ width: "100%" }}
            />
            {authMode === "register" && (
              <input
                placeholder="Kode Referral (opsional)"
                value={refCode}
                onChange={(e) => setRefCode(e.target.value)}
                style={{ width: "100%" }}
              />
            )}
            <button
              type="button"
              className="btn emerald"
              style={{ width: "100%" }}
              onClick={submitAuth}
              disabled={busy}
            >
              {busy ? "Memproses..." : authMode === "login" ? "Masuk" : "Daftar"}
            </button>
          </div>
          {msg && <p className="muted">{msg}</p>}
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

  return (
    <main className="wrap">
      <div className="card">
        {config?.banner_text || "Arena Aktif"}{" "}
        {msg && <span className="muted">• {msg}</span>}
      </div>
      <div className="grid-4">
        <div className="card">
          <div className="muted">Saldo Deposit (Game)</div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>
            {rp(profile.deposit_balance)}
          </div>
        </div>
        <div className="card">
          <div className="muted">Saldo Hasil Iklan</div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>
            {rp(profile.ad_reward_balance)}
          </div>
        </div>
        <div className="card">
          <div className="muted">Koin Iklan</div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>
            {num(profile.coins)}
          </div>
        </div>
        <div className="card">
          <div className="muted">
            Ref 2 Lapis (T1:{refSummary.t1_count} • T2:{refSummary.t2_count})
          </div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>
            {rp(profile.ref_earned_idr)} • {num(profile.ref_earned_coins)} Koin
          </div>
        </div>
      </div>
      <div className="grid-2">
        <div className="card">
          <strong>Multi-Game Taruhan (Saldo Deposit)</strong>
          <div className="row">
            {GAMES.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`btn ${gameId === g.id ? "gold" : ""}`}
                onClick={() => setGameId(g.id)}
                disabled={busy}
              >
                {g.name} ({g.mult}x)
              </button>
            ))}
          </div>
          <div className="row">
            <input
              type="number"
              value={betAmt}
              onChange={(e) => setBetAmt(Number(e.target.value))}
            />
            <button type="button" className="btn emerald" onClick={placeBet} disabled={busy}>
              Pasang Taruhan
            </button>
          </div>
          <hr
            style={{
              border: 0,
              borderTop: "1px solid var(--line)",
              margin: "14px 0",
            }}
          />
          <strong>Iklan & Tukar Koin</strong>
          <div className="row">
            <button type="button" className="btn" onClick={claimAd} disabled={busy}>
              Klaim Iklan (+{num(config?.ad_coins_reward || 2500)} Koin)
            </button>
            <button type="button" className="btn gold" onClick={convertCoins} disabled={busy}>
              Tukar {num(config?.coins_per_convert || 10000)} Koin →{" "}
              {rp(config?.convert_payout_idr || 5000)}
            </button>
          </div>
          <div className="muted" style={{ marginTop: 8 }}>
            Link Referral:{" "}
            {origin ? `${origin}/play?ref=${profile.ref_code || ""}` : ""}
          </div>
        </div>
        <div className="card">
          <strong>Deposit & WD (Dari 2 Saldo)</strong>
          <div className="row">
            <select value={depMethod} onChange={(e) => setDepMethod(e.target.value)}>
              <option value="QRIS">QRIS</option>
              <option value="DANA">DANA</option>
              <option value="BCA">BCA</option>
              <option value="SHOPEEPAY">ShopeePay</option>
              <option value="SEABANK">SeaBank</option>
            </select>
            <input
              type="number"
              value={depAmt}
              onChange={(e) => setDepAmt(Number(e.target.value))}
            />
            <button
              type="button"
              className="btn emerald"
              onClick={() => submitQueue("DEPO")}
              disabled={busy}
            >
              Ajukan Depo
            </button>
          </div>
          <div className="muted" style={{ marginTop: 6 }}>
            {depMethod === "QRIS" ? (
              config?.qris_image_url ? (
                <img
                  src={config.qris_image_url}
                  alt="QRIS"
                  style={{ width: 130, borderRadius: 8 }}
                />
              ) : (
                "QRIS belum diupload admin"
              )
            ) : (
              `Tujuan: ${rekMap[depMethod] || "-"}`
            )}
          </div>
          <hr
            style={{
              border: 0,
              borderTop: "1px solid var(--line)",
              margin: "14px 0",
            }}
          />
          <strong>Info Rekening WD</strong>
          <div className="row">
            <select value={wdMethod} onChange={(e) => setWdMethod(e.target.value)}>
              <option value="DANA">DANA</option>
              <option value="BCA">BCA</option>
              <option value="SHOPEEPAY">ShopeePay</option>
              <option value="SEABANK">SeaBank</option>
            </select>
            <input
              placeholder="No. Rekening/HP"
              value={payoutNum}
              onChange={(e) => setPayoutNum(e.target.value)}
            />
            <input
              placeholder="Atas Nama"
              value={payoutHolder}
              onChange={(e) => setPayoutHolder(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              onClick={savePayout}
              disabled={busy || Boolean(profile.payout_locked)}
            >
              {profile.payout_locked ? "Terkunci" : "Simpan"}
            </button>
          </div>
          <div className="row">
            <input
              type="number"
              value={wdAmt}
              onChange={(e) => setWdAmt(Number(e.target.value))}
            />
            <button
              type="button"
              className="btn gold"
              onClick={() => submitQueue("WD")}
              disabled={busy}
            >
              Ajukan WD
            </button>
          </div>
        </div>
      </div>
      <div className="card">
        <strong>Riwayat Transaksi</strong>
        <table>
          <thead>
            <tr>
              <th>Jenis</th>
              <th>Metode</th>
              <th>Nominal</th>
              <th>Sumber WD</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {queue.map((q) => (
              <tr key={q.id}>
                <td>{q.kind}</td>
                <td>{q.method}</td>
                <td>{rp(q.amount)}</td>
                <td>{q.wd_source || "-"}</td>
                <td>{q.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
