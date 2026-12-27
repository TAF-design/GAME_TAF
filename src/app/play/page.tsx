"use client";

import { useEffect, useState } from "react";

type TabId = "arena" | "wallet" | "referral" | "profile" | "history";

const GAMES = [
  { id: "crash", name: "Crash Rocket", mult: 2.1 },
  { id: "aviator", name: "Sky Curve", mult: 1.95 },
  { id: "roulette", name: "Roulette", mult: 2.0 },
  { id: "baccarat", name: "Baccarat Mini", mult: 1.95 },
  { id: "mines", name: "Mines Grid", mult: 2.25 },
  { id: "dice", name: "Sic Bo Rush", mult: 1.9 },
];

const PAYOUT_METHODS = ["SHOPEEPAY", "DANA", "BCA", "SEABANK"] as const;

const rp = (n: unknown) =>
  "Rp " + Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("id-ID");

const num = (n: unknown) =>
  Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("id-ID");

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
      if (!res.ok) return setMsg(data.error || "Taruhan gagal");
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
      setSavedAccounts((prev) => {
        const next = [
          { method: wdMethod, number: payoutNum.trim(), holder: payoutHolder.trim() },
          ...prev.filter(
            (x) => !(x.method === wdMethod && x.number === payoutNum.trim())
          ),
        ];
        return next.slice(0, 8);
      });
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

  const refUrl = origin ? `${origin}/play?ref=${profile.ref_code || ""}` : "";

  return (
    <main className="wrap" style={{ paddingBottom: 84 }}>
      {/* Header Ringkas */}
      <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <strong>{config?.banner_text || "Aurelia Arena"}</strong>
          {msg && <span className="muted"> • {msg}</span>}
        </div>
        <div className="muted">{profile.full_name || profile.phone_wa}</div>
      </div>

      {/* Ringkasan 2 Saldo & Koin */}
      <div className="grid-4">
        <div className="card">
          <div className="muted">Saldo Deposit (Game)</div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>{rp(profile.deposit_balance)}</div>
        </div>
        <div className="card">
          <div className="muted">Saldo Hasil Iklan</div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>{rp(profile.ad_reward_balance)}</div>
        </div>
        <div className="card">
          <div className="muted">Koin Iklan</div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>{num(profile.coins)}</div>
        </div>
        <div className="card">
          <div className="muted">Ref 2 Lapis (T1:{refSummary.t1_count} • T2:{refSummary.t2_count})</div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>
            {rp(profile.ref_earned_idr)} • {num(profile.ref_earned_coins)} Koin
          </div>
        </div>
      </div>

      {/* TAB 1: ARENA GAME & IKLAN */}
      {tab === "arena" && (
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
            {[10000, 25000, 50000, 100000].map((v) => (
              <button key={v} type="button" className="btn" onClick={() => setBetAmt(v)}>
                {rp(v)}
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

          <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "16px 0" }} />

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
        </div>
      )}

      {/* TAB 2: DEPOSIT & WD */}
      {tab === "wallet" && (
        <div className="grid-2">
          <div className="card">
            <strong>Deposit Saldo Game</strong>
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
            <div className="muted" style={{ marginTop: 8 }}>
              {depMethod === "QRIS" ? (
                config?.qris_image_url ? (
                  <img
                    src={config.qris_image_url}
                    alt="QRIS"
                    style={{ width: 140, borderRadius: 8 }}
                  />
                ) : (
                  "QRIS belum diupload admin"
                )
              ) : (
                `Tujuan: ${rekMap[depMethod] || "-"}`
              )}
            </div>
          </div>

          <div className="card">
            <strong>Penarikan (WD)</strong>
            <div className="muted" style={{ marginBottom: 8 }}>
              Rekening aktif: <strong>{wdMethod}</strong> • {payoutNum || "Belum diatur"} (
              {payoutHolder || "-"})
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
            <button
              type="button"
              className="btn"
              style={{ marginTop: 10 }}
              onClick={() => setTab("profile")}
            >
              Kelola Rekening di Profil
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: UNDANG TEMAN (REFERRAL) */}
      {tab === "referral" && (
        <div className="card">
          <strong>Program Referral 2 Lapis</strong>
          <p className="muted">Bagikan link ini untuk komisi Tier 1 & Tier 2.</p>
          <div className="row">
            <input readOnly value={refUrl} style={{ flex: 1 }} />
            <button
              type="button"
              className="btn gold"
              onClick={() => {
                if (refUrl && navigator.clipboard) {
                  navigator.clipboard.writeText(refUrl).catch(() => {});
                  setMsg("Link referral disalin.");
                }
              }}
            >
              Salin Link
            </button>
          </div>
          <div className="grid-2" style={{ marginTop: 12 }}>
            <div className="card">
              <div className="muted">Undangan Tier 1</div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>{refSummary.t1_count}</div>
            </div>
            <div className="card">
              <div className="muted">Undangan Tier 2</div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>{refSummary.t2_count}</div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PROFIL & METODE PENARIKAN */}
      {tab === "profile" && (
        <div className="grid-2">
          <div className="card">
            <strong>Profil Akun</strong>
            <div className="muted" style={{ marginTop: 8 }}>
              Nama: {profile.full_name || "-"}
            </div>
            <div className="muted">No. WA: {profile.phone_wa || "-"}</div>
            <div className="muted">Kode Ref: {profile.ref_code || "-"}</div>
            <button
              type="button"
              className="btn"
              style={{ marginTop: 14 }}
              onClick={logout}
            >
              Keluar Akun
            </button>
          </div>

          <div className="card">
            <strong>Tambah / Ubah Metode Penarikan</strong>
            <div className="row">
              <select value={wdMethod} onChange={(e) => setWdMethod(e.target.value)}>
                {PAYOUT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                placeholder="No. Rekening / HP"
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
                className="btn emerald"
                onClick={savePayout}
                disabled={busy || Boolean(profile.payout_locked)}
              >
                {profile.payout_locked ? "Terkunci" : "Simpan Rekening"}
              </button>
            </div>

            {savedAccounts.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div className="muted" style={{ marginBottom: 6 }}>
                  Metode Tersimpan
                </div>
                {savedAccounts.map((acc, i) => (
                  <div
                    key={`${acc.method}-${acc.number}-${i}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "8px 0",
                      borderTop: "1px solid var(--line)",
                    }}
                  >
                    <div>
                      <strong>{acc.method}</strong> • {acc.number} ({acc.holder})
                    </div>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setWdMethod(acc.method);
                        setPayoutNum(acc.number);
                        setPayoutHolder(acc.holder);
                        setMsg("Metode aktif dipilih.");
                      }}
                    >
                      Pakai
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: RIWAYAT TRANSAKSI */}
      {tab === "history" && (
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
              {queue.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted">
                    Belum ada transaksi.
                  </td>
                </tr>
              ) : (
                queue.map((q) => (
                  <tr key={q.id}>
                    <td>{q.kind}</td>
                    <td>{q.method}</td>
                    <td>{rp(q.amount)}</td>
                    <td>{q.wd_source || "-"}</td>
                    <td>{q.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Navigasi Bawah Terpisah */}
      <nav
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          display: "grid",
          gridTemplateColumns: "repeat(5, 1fr)",
          gap: 4,
          padding: 8,
          background: "#0b0f17",
          borderTop: "1px solid var(--line)",
          zIndex: 30,
        }}
      >
        {(
          [
            ["arena", "Game"],
            ["wallet", "Depo/WD"],
            ["referral", "Undang"],
            ["profile", "Profil"],
            ["history", "Riwayat"],
          ] as Array<[TabId, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`btn ${tab === id ? "gold" : ""}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
    </main>
  );
}
