"use client";

import { useEffect, useState } from "react";

const rp = (n: number) =>
  "Rp " + Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("id-ID");

type AdjDraft = { deposit: number; ad: number; coins: number };

export default function AdminPage() {
  const [unlocked, setUnlocked] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [cfg, setCfg] = useState<any>(null);
  const [queue, setQueue] = useState<any[]>([]);
  const [players, setPlayers] = useState<any[]>([]);
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [adjMap, setAdjMap] = useState<Record<string, AdjDraft>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const res = await fetch("/api/admin/config", { cache: "no-store" });
    if (res.status === 401) {
      setUnlocked(false);
      return;
    }
    if (!res.ok) {
      setMsg("Gagal memuat data admin");
      return;
    }
    const data = await res.json();
    setUnlocked(true);
    setCfg(data.config);
    setQueue(data.queue || []);
    setPlayers(data.players || []);
  }

  useEffect(() => {
    refresh();
  }, []);

  async function login() {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: keyInput }),
      });
      if (res.ok) {
        await refresh();
      } else {
        setMsg("Kunci admin salah");
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveCfg() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cfg),
      });
      setMsg(res.ok ? "Konfigurasi tersimpan" : "Gagal simpan konfigurasi");
      if (res.ok) await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function savePayment() {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("qris_image_url", cfg?.qris_image_url || "");
      fd.append("rek_dana", cfg?.rek_dana || "");
      fd.append("rek_ovo", cfg?.rek_ovo || "");
      fd.append("rek_bca", cfg?.rek_bca || "");
      fd.append("rek_shopeepay", cfg?.rek_shopeepay || "");
      if (qrFile) fd.append("qr_file", qrFile);

      const res = await fetch("/api/admin/payment", { method: "POST", body: fd });
      setMsg(res.ok ? "QRIS & rekening tersimpan" : "Gagal upload QRIS/rekening");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function decide(txId: string, decision: "APPROVED" | "REJECTED") {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          txId,
          decision,
          note: noteMap[txId] || "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(data?.error || "Gagal memproses antrean");
      } else {
        setMsg(decision === "APPROVED" ? "Transaksi di-ACC" : "Transaksi ditolak");
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function adjustPlayer(
    playerId: string,
    opts?: { unlockPayout?: boolean; isBlocked?: boolean }
  ) {
    setBusy(true);
    try {
      const d = adjMap[playerId] || { deposit: 0, ad: 0, coins: 0 };
      const res = await fetch("/api/admin/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId,
          deltaDeposit: Number(d.deposit || 0),
          deltaAdReward: Number(d.ad || 0),
          deltaCoins: Number(d.coins || 0),
          unlockPayout: Boolean(opts?.unlockPayout),
          isBlocked: opts?.isBlocked,
        }),
      });
      const data = await res.json().catch(() => ({}));
      setMsg(res.ok ? "Data pemain diperbarui" : data?.error || "Gagal update pemain");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!unlocked) {
    return (
      <main className="wrap" style={{ maxWidth: 420 }}>
        <div className="card">
          <h2>Admin Panel Terpisah</h2>
          <input
            type="password"
            placeholder="ADMIN_PORTAL_KEY"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            style={{ width: "100%" }}
          />
          <div className="row">
            <button className="btn gold" disabled={busy} onClick={login}>
              {busy ? "Memeriksa..." : "Masuk Admin"}
            </button>
          </div>
          {msg && <p className="muted">{msg}</p>}
        </div>
      </main>
    );
  }

  return (
    <main className="wrap">
      <div className="card">
        <strong>Admin Control Center</strong>{" "}
        {msg && <span className="muted">• {msg}</span>}
      </div>

      {cfg && (
        <div className="grid-2">
          <div className="card">
            <strong>Winrate & Komisi 2 Lapis (%)</strong>
            <div className="row">
              <label className="muted">
                WR Crash{" "}
                <input
                  type="number"
                  value={cfg.wr_crash}
                  onChange={(e) => setCfg({ ...cfg, wr_crash: e.target.value })}
                />
              </label>
              <label className="muted">
                WR Meja{" "}
                <input
                  type="number"
                  value={cfg.wr_table}
                  onChange={(e) => setCfg({ ...cfg, wr_table: e.target.value })}
                />
              </label>
              <label className="muted">
                Koin/Iklan{" "}
                <input
                  type="number"
                  value={cfg.ad_coins_reward}
                  onChange={(e) =>
                    setCfg({ ...cfg, ad_coins_reward: e.target.value })
                  }
                />
              </label>
              <label className="muted">
                Rate Tukar Rp{" "}
                <input
                  type="number"
                  value={cfg.convert_payout_idr}
                  onChange={(e) =>
                    setCfg({ ...cfg, convert_payout_idr: e.target.value })
                  }
                />
              </label>
            </div>
            <div className="row">
              <label className="muted">
                Ref Iklan T1%{" "}
                <input
                  type="number"
                  value={cfg.ref_ad_t1_pct}
                  onChange={(e) =>
                    setCfg({ ...cfg, ref_ad_t1_pct: e.target.value })
                  }
                />
              </label>
              <label className="muted">
                Ref Iklan T2%{" "}
                <input
                  type="number"
                  value={cfg.ref_ad_t2_pct}
                  onChange={(e) =>
                    setCfg({ ...cfg, ref_ad_t2_pct: e.target.value })
                  }
                />
              </label>
              <label className="muted">
                Ref Game T1%{" "}
                <input
                  type="number"
                  step="0.1"
                  value={cfg.ref_bet_t1_pct}
                  onChange={(e) =>
                    setCfg({ ...cfg, ref_bet_t1_pct: e.target.value })
                  }
                />
              </label>
              <label className="muted">
                Ref Game T2%{" "}
                <input
                  type="number"
                  step="0.1"
                  value={cfg.ref_bet_t2_pct}
                  onChange={(e) =>
                    setCfg({ ...cfg, ref_bet_t2_pct: e.target.value })
                  }
                />
              </label>
            </div>
            <div className="row">
              <label>
                <input
                  type="checkbox"
                  checked={Boolean(cfg.maintenance_mode)}
                  onChange={(e) =>
                    setCfg({ ...cfg, maintenance_mode: e.target.checked })
                  }
                />{" "}
                Maintenance
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={Boolean(cfg.deposits_enabled)}
                  onChange={(e) =>
                    setCfg({ ...cfg, deposits_enabled: e.target.checked })
                  }
                />{" "}
                Buka Depo
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={Boolean(cfg.withdrawals_enabled)}
                  onChange={(e) =>
                    setCfg({ ...cfg, withdrawals_enabled: e.target.checked })
                  }
                />{" "}
                Buka WD
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={Boolean(cfg.ads_enabled)}
                  onChange={(e) =>
                    setCfg({ ...cfg, ads_enabled: e.target.checked })
                  }
                />{" "}
                Buka Iklan
              </label>
            </div>
            <div className="row">
              <input
                value={cfg.banner_text || ""}
                onChange={(e) => setCfg({ ...cfg, banner_text: e.target.value })}
                style={{ flex: 1 }}
              />
              <button className="btn emerald" disabled={busy} onClick={saveCfg}>
                Simpan Kontrol
              </button>
            </div>
          </div>

          <div className="card">
            <strong>Metode Deposit (QRIS + Rekening)</strong>
            <div className="row">
              <input
                placeholder="DANA"
                value={cfg.rek_dana || ""}
                onChange={(e) => setCfg({ ...cfg, rek_dana: e.target.value })}
              />
              <input
                placeholder="OVO"
                value={cfg.rek_ovo || ""}
                onChange={(e) => setCfg({ ...cfg, rek_ovo: e.target.value })}
              />
              <input
                placeholder="BCA"
                value={cfg.rek_bca || ""}
                onChange={(e) => setCfg({ ...cfg, rek_bca: e.target.value })}
              />
              <input
                placeholder="ShopeePay"
                value={cfg.rek_shopeepay || ""}
                onChange={(e) =>
                  setCfg({ ...cfg, rek_shopeepay: e.target.value })
                }
              />
            </div>
            <div className="row">
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setQrFile(e.target.files?.[0] || null)}
              />
              <button className="btn gold" disabled={busy} onClick={savePayment}>
                Simpan QR & Rekening
              </button>
            </div>
            {cfg.qris_image_url && (
              <img
                src={cfg.qris_image_url}
                alt="QRIS"
                style={{ width: 110, marginTop: 10, borderRadius: 8 }}
              />
            )}
          </div>
        </div>
      )}

      <div className="card">
        <strong>ACC / Tolak Depo & WD</strong>
        <table>
          <thead>
            <tr>
              <th>Pemain</th>
              <th>Jenis</th>
              <th>Nominal</th>
              <th>Catatan</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {queue.map((q) => (
              <tr key={q.id}>
                <td>{q.profiles?.full_name || q.player_id}</td>
                <td>
                  {q.kind} • {q.method} {q.wd_source ? `(${q.wd_source})` : ""}
                </td>
                <td>{rp(q.amount)}</td>
                <td>
                  <input
                    placeholder="Catatan"
                    value={noteMap[q.id] || ""}
                    onChange={(e) =>
                      setNoteMap({ ...noteMap, [q.id]: e.target.value })
                    }
                    style={{ width: 120 }}
                  />
                </td>
                <td>{q.status}</td>
                <td>
                  {q.status === "PENDING" && (
                    <>
                      <button
                        className="btn emerald"
                        disabled={busy}
                        onClick={() => decide(q.id, "APPROVED")}
                      >
                        ACC
                      </button>{" "}
                      <button
                        className="btn rose"
                        disabled={busy}
                        onClick={() => decide(q.id, "REJECTED")}
                      >
                        Tolak
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <strong>Info Pemain & Kontrol 3 Saldo</strong>
        <table>
          <thead>
            <tr>
              <th>Pemain</th>
              <th>Rekening</th>
              <th>Depo/Iklan/Koin</th>
              <th>+/- Depo/Iklan/Koin</th>
              <th>Kontrol</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => {
              const d = adjMap[p.id] || { deposit: 0, ad: 0, coins: 0 };
              return (
                <tr key={p.id}>
                  <td>
                    {p.full_name} ({p.phone_wa}) {p.is_blocked ? "• BLOKIR" : ""}
                  </td>
                  <td className="muted">
                    {p.payout_method} {p.payout_number || "-"}{" "}
                    {p.payout_locked ? "(Terkunci)" : ""}
                  </td>
                  <td>
                    {rp(p.deposit_balance)} / {rp(p.ad_reward_balance)} /{" "}
                    {Number(p.coins).toLocaleString("id-ID")}
                  </td>
                  <td>
                    <input
                      type="number"
                      placeholder="Depo"
                      style={{ width: 80 }}
                      value={d.deposit || ""}
                      onChange={(e) =>
                        setAdjMap({
                          ...adjMap,
                          [p.id]: { ...d, deposit: Number(e.target.value) },
                        })
                      }
                    />{" "}
                    <input
                      type="number"
                      placeholder="Iklan"
                      style={{ width: 80 }}
                      value={d.ad || ""}
                      onChange={(e) =>
                        setAdjMap({
                          ...adjMap,
                          [p.id]: { ...d, ad: Number(e.target.value) },
                        })
                      }
                    />{" "}
                    <input
                      type="number"
                      placeholder="Koin"
                      style={{ width: 75 }}
                      value={d.coins || ""}
                      onChange={(e) =>
                        setAdjMap({
                          ...adjMap,
                          [p.id]: { ...d, coins: Number(e.target.value) },
                        })
                      }
                    />{" "}
                    <button
                      className="btn gold"
                      disabled={busy}
                      onClick={() => adjustPlayer(p.id)}
                    >
                      Terapkan
                    </button>
                  </td>
                  <td>
                    {p.payout_locked && (
                      <button
                        className="btn"
                        disabled={busy}
                        onClick={() =>
                          adjustPlayer(p.id, { unlockPayout: true })
                        }
                      >
                        Unlock Rek
                      </button>
                    )}{" "}
                    <button
                      className="btn rose"
                      disabled={busy}
                      onClick={() =>
                        adjustPlayer(p.id, { isBlocked: !p.is_blocked })
                      }
                    >
                      {p.is_blocked ? "Buka Blokir" : "Blokir"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
