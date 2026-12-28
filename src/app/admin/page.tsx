"use client";

import { useEffect, useMemo, useState } from "react";

const rp = (n: number) =>
  "Rp " + Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("id-ID");

type AdjDraft = { deposit: number; ad: number; coins: number };
type AuditEntry = { id: string; time: string; action: string; detail: string };

export default function AdminPage() {
  const [unlocked, setUnlocked] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [cfg, setCfg] = useState<any>(null);
  const [queue, setQueue] = useState<any[]>([]);
  const [players, setPlayers] = useState<any[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [adjMap, setAdjMap] = useState<Record<string, AdjDraft>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [section, setSection] = useState<
    "all" | "game" | "pay" | "queue" | "players" | "audit"
  >("all");
  const [queueFilter, setQueueFilter] = useState<
    "ALL" | "PENDING" | "APPROVED" | "REJECTED"
  >("ALL");
  const [search, setSearch] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  function pushAudit(action: string, detail: string) {
    setAudit((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: new Date().toLocaleTimeString("id-ID"),
        action,
        detail,
      },
      ...prev.slice(0, 99),
    ]);
  }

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

    const rawCfg = data.config;
    const normalizedCfg =
      rawCfg && typeof rawCfg.data === "object" && rawCfg.data !== null
        ? { ...rawCfg.data, ...rawCfg }
        : rawCfg || {};
    setCfg(normalizedCfg);

    setQueue(Array.isArray(data.queue) ? data.queue : []);
    setPlayers(Array.isArray(data.players) ? data.players : []);

    const [qRes, pRes] = await Promise.allSettled([
      fetch("/api/admin/queues", { cache: "no-store" }),
      fetch("/api/admin/players", { cache: "no-store" }),
    ]);
    if (qRes.status === "fulfilled" && qRes.value.ok) {
      const qJson = await qRes.value.json().catch(() => ({}));
      if (Array.isArray(qJson?.items)) setQueue(qJson.items);
    }
    if (pRes.status === "fulfilled" && pRes.value.ok) {
      const pJson = await pRes.value.json().catch(() => ({}));
      if (Array.isArray(pJson?.items)) setPlayers(pJson.items);
    }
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
        pushAudit("LOGIN", "Masuk ke Admin Control Center");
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
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(json?.error || `Gagal simpan konfigurasi (${res.status})`);
        return;
      }
      setMsg("Konfigurasi tersimpan");
      pushAudit("SAVE_CONFIG", "Simpan kontrol game, komisi & limit");
      await refresh();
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
      fd.append("rek_seabank", cfg?.rek_seabank || "");
      fd.append("min_depo", String(cfg?.min_depo ?? ""));
      fd.append("max_depo", String(cfg?.max_depo ?? ""));
      fd.append("min_wd", String(cfg?.min_wd ?? ""));
      fd.append("max_wd", String(cfg?.max_wd ?? ""));
      fd.append("auto_reject_note", cfg?.auto_reject_note || "");
      if (qrFile) fd.append("qr_file", qrFile);

      const res = await fetch("/api/admin/deposit-payment", {
        method: "POST",
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(json?.error || `Gagal upload QRIS/rekening (${res.status})`);
        return;
      }
      setQrFile(null);
      setMsg("QRIS & rekening tersimpan");
      pushAudit("SAVE_PAYMENT", "Update QRIS & rekening deposit");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function decide(txId: string, decision: "APPROVED" | "REJECTED") {
    setBusy(true);
    try {
      const row = queue.find((item) => String(item.id) === String(txId));
      const requestId =
        row?.request_id ?? row?.requestId ?? row?.request_uuid ?? txId;
      const note =
        noteMap[txId] ||
        (decision === "REJECTED" ? cfg?.auto_reject_note || "" : "");
      const res = await fetch("/api/admin/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, txId, decision, note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(data?.error || "Gagal memproses antrean");
      } else {
        setMsg(decision === "APPROVED" ? "Transaksi di-ACC" : "Transaksi ditolak");
        pushAudit("DECIDE_QUEUE", `${decision} requestId=${requestId} tx=${txId}`);
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function adjustPlayer(
    playerId: string,
    opts?: { unlockPayout?: boolean; isBlocked?: boolean; isFrozen?: boolean }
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
          isFrozen: opts?.isFrozen,
        }),
      });
      const data = await res.json().catch(() => ({}));
      setMsg(res.ok ? "Data pemain diperbarui" : data?.error || "Gagal update pemain");
      if (res.ok) {
        pushAudit(
          "ADJUST_PLAYER",
          `player=${playerId} depo=${d.deposit || 0} iklan=${d.ad || 0} koin=${d.coins || 0}`
        );
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  function exportJson() {
    const blob = new Blob(
      [JSON.stringify({ config: cfg, queue, players, audit }, null, 2)],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `taf-admin-backup-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushAudit("EXPORT_JSON", "Backup konfigurasi, antrean & pemain");
  }

  const filteredQueue = useMemo(
    () =>
      queue.filter((q) => {
        const status = String(q.status || "").toUpperCase();
        const okStatus = queueFilter === "ALL" || status === queueFilter;
        const hay = `${q.profiles?.full_name || ""} ${q.player_id || ""} ${q.method || ""} ${q.kind || ""}`.toLowerCase();
        return okStatus && (!search || hay.includes(search.toLowerCase()));
      }),
    [queue, queueFilter, search]
  );

  const filteredPlayers = useMemo(
    () =>
      players.filter((p) => {
        const hay = `${p.full_name || ""} ${p.phone_wa || ""} ${p.payout_number || ""}`.toLowerCase();
        return !search || hay.includes(search.toLowerCase());
      }),
    [players, search]
  );

  const show = (s: typeof section) => section === "all" || section === s;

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
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <strong>Admin Control Center (All-in-One)</strong>{" "}
            {msg && <span className="muted">• {msg}</span>}
          </div>
          <div className="row">
            <button className="btn" disabled={busy} onClick={refresh}>
              Refresh
            </button>
            <button className="btn" disabled={busy} onClick={exportJson}>
              Export JSON
            </button>
            <button className="btn emerald" disabled={busy} onClick={saveCfg}>
              Simpan Semua
            </button>
          </div>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          {(
            [
              ["all", "Semua"],
              ["game", "WR & Game"],
              ["pay", "Deposit & Limit"],
              ["queue", "ACC Depo/WD"],
              ["players", "Pemain & Saldo"],
              ["audit", "Audit Log"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              className={section === k ? "btn gold" : "btn"}
              onClick={() => setSection(k)}
            >
              {label}
            </button>
          ))}
          <input
            placeholder="Cari pemain / WA / rekening..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ minWidth: 200 }}
          />
        </div>
      </div>

      {cfg && (
        <div className="grid-2">
          {show("game") && (
            <div className="card">
              <strong>Winrate, Komisi & Kontrol Game</strong>
              <div className="row">
                <label className="muted">
                  WR Crash{" "}
                  <input
                    type="number"
                    value={cfg.wr_crash ?? ""}
                    onChange={(e) => setCfg({ ...cfg, wr_crash: e.target.value })}
                  />
                </label>
                <label className="muted">
                  WR Meja{" "}
                  <input
                    type="number"
                    value={cfg.wr_table ?? ""}
                    onChange={(e) => setCfg({ ...cfg, wr_table: e.target.value })}
                  />
                </label>
                <label className="muted">
                  Koin/Iklan{" "}
                  <input
                    type="number"
                    value={cfg.ad_coins_reward ?? ""}
                    onChange={(e) =>
                      setCfg({ ...cfg, ad_coins_reward: e.target.value })
                    }
                  />
                </label>
                <label className="muted">
                  Rate Tukar Rp{" "}
                  <input
                    type="number"
                    value={cfg.convert_payout_idr ?? ""}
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
                    value={cfg.ref_ad_t1_pct ?? ""}
                    onChange={(e) =>
                      setCfg({ ...cfg, ref_ad_t1_pct: e.target.value })
                    }
                  />
                </label>
                <label className="muted">
                  Ref Iklan T2%{" "}
                  <input
                    type="number"
                    value={cfg.ref_ad_t2_pct ?? ""}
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
                    value={cfg.ref_bet_t1_pct ?? ""}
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
                    value={cfg.ref_bet_t2_pct ?? ""}
                    onChange={(e) =>
                      setCfg({ ...cfg, ref_bet_t2_pct: e.target.value })
                    }
                  />
                </label>
              </div>
              <div className="row">
                <label className="muted">
                  Ref T3%{" "}
                  <input
                    type="number"
                    step="0.1"
                    value={cfg.ref_t3_pct ?? ""}
                    onChange={(e) =>
                      setCfg({ ...cfg, ref_t3_pct: e.target.value })
                    }
                  />
                </label>
                <label className="muted">
                  Bonus First Depo%{" "}
                  <input
                    type="number"
                    value={cfg.first_depo_bonus_pct ?? ""}
                    onChange={(e) =>
                      setCfg({ ...cfg, first_depo_bonus_pct: e.target.value })
                    }
                  />
                </label>
                <label className="muted">
                  Crash Min/Max{" "}
                  <input
                    type="number"
                    placeholder="Min"
                    style={{ width: 75 }}
                    value={cfg.crash_min_bet ?? ""}
                    onChange={(e) =>
                      setCfg({ ...cfg, crash_min_bet: e.target.value })
                    }
                  />{" "}
                  <input
                    type="number"
                    placeholder="Max"
                    style={{ width: 75 }}
                    value={cfg.crash_max_bet ?? ""}
                    onChange={(e) =>
                      setCfg({ ...cfg, crash_max_bet: e.target.value })
                    }
                  />
                </label>
                <label className="muted">
                  Tap Reward / CD(s){" "}
                  <input
                    type="number"
                    placeholder="Reward"
                    style={{ width: 70 }}
                    value={cfg.tap_reward ?? ""}
                    onChange={(e) =>
                      setCfg({ ...cfg, tap_reward: e.target.value })
                    }
                  />{" "}
                  <input
                    type="number"
                    placeholder="CD"
                    style={{ width: 60 }}
                    value={cfg.tap_cooldown_sec ?? ""}
                    onChange={(e) =>
                      setCfg({ ...cfg, tap_cooldown_sec: e.target.value })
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
                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.popup_active)}
                    onChange={(e) =>
                      setCfg({ ...cfg, popup_active: e.target.checked })
                    }
                  />{" "}
                  Popup
                </label>
              </div>
              <div className="row">
                <input
                  placeholder="Banner kontrol"
                  value={cfg.banner_text || ""}
                  onChange={(e) =>
                    setCfg({ ...cfg, banner_text: e.target.value })
                  }
                  style={{ flex: 1 }}
                />
                <input
                  placeholder="Teks popup pengumuman"
                  value={cfg.popup_text || ""}
                  onChange={(e) =>
                    setCfg({ ...cfg, popup_text: e.target.value })
                  }
                  style={{ flex: 1 }}
                />
                <button className="btn emerald" disabled={busy} onClick={saveCfg}>
                  Simpan Kontrol
                </button>
              </div>
            </div>
          )}

          {show("pay") && (
            <div className="card">
              <strong>Metode Deposit (QRIS + Rekening) & Limit</strong>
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
                <input
                  placeholder="SeaBank"
                  value={cfg.rek_seabank || ""}
                  onChange={(e) =>
                    setCfg({ ...cfg, rek_seabank: e.target.value })
                  }
                />
              </div>
              <div className="row">
                <input
                  type="number"
                  placeholder="Min Depo"
                  value={cfg.min_depo ?? ""}
                  onChange={(e) => setCfg({ ...cfg, min_depo: e.target.value })}
                />
                <input
                  type="number"
                  placeholder="Max Depo"
                  value={cfg.max_depo ?? ""}
                  onChange={(e) => setCfg({ ...cfg, max_depo: e.target.value })}
                />
                <input
                  type="number"
                  placeholder="Min WD"
                  value={cfg.min_wd ?? ""}
                  onChange={(e) => setCfg({ ...cfg, min_wd: e.target.value })}
                />
                <input
                  type="number"
                  placeholder="Max WD"
                  value={cfg.max_wd ?? ""}
                  onChange={(e) => setCfg({ ...cfg, max_wd: e.target.value })}
                />
              </div>
              <div className="row">
                <input
                  placeholder="Catatan default tolak"
                  value={cfg.auto_reject_note || ""}
                  onChange={(e) =>
                    setCfg({ ...cfg, auto_reject_note: e.target.value })
                  }
                  style={{ flex: 1 }}
                />
              </div>
              <div className="row">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setQrFile(e.target.files?.[0] || null)}
                />
                <button
                  className="btn gold"
                  disabled={busy}
                  onClick={savePayment}
                >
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
          )}
        </div>
      )}

      {show("queue") && (
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <strong>ACC / Tolak Depo & WD</strong>
            <div className="row">
              {(["ALL", "PENDING", "APPROVED", "REJECTED"] as const).map(
                (f) => (
                  <button
                    key={f}
                    className={queueFilter === f ? "btn gold" : "btn"}
                    onClick={() => setQueueFilter(f)}
                  >
                    {f}
                  </button>
                )
              )}
            </div>
          </div>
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
              {filteredQueue.map((q) => (
                <tr key={q.id}>
                  <td>{q.profiles?.full_name || q.player_id}</td>
                  <td>
                    {q.kind} • {q.method}{" "}
                    {q.wd_source ? `(${q.wd_source})` : ""}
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
                    {String(q.status || "").toUpperCase() === "PENDING" && (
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
      )}

      {show("players") && (
        <div className="card">
          <strong>Info Pemain, Moderasi & Kontrol 3 Saldo</strong>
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
              {filteredPlayers.map((p) => {
                const d = adjMap[p.id] || { deposit: 0, ad: 0, coins: 0 };
                return (
                  <tr key={p.id}>
                    <td>
                      {p.full_name} ({p.phone_wa}){" "}
                      {p.is_blocked ? "• BLOKIR" : ""}{" "}
                      {p.is_frozen ? "• FREEZE" : ""}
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
                        className="btn"
                        disabled={busy}
                        onClick={() =>
                          adjustPlayer(p.id, { isFrozen: !p.is_frozen })
                        }
                      >
                        {p.is_frozen ? "Unfreeze" : "Freeze"}
                      </button>{" "}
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
      )}

      {show("audit") && (
        <div className="card">
          <strong>Audit Log Admin (Sesi Ini)</strong>
          {audit.length === 0 ? (
            <p className="muted">Belum ada aktivitas tercatat.</p>
          ) : (
            <ul>
              {audit.map((a) => (
                <li key={a.id} className="muted">
                  [{a.time}] <strong>{a.action}</strong> — {a.detail}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </main>
  );
}
