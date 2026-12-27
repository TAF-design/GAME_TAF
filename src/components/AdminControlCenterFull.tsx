"use client";

import React, { useEffect, useMemo, useState } from "react";

type QueueItem = {
  id: string;
  player: string;
  type: "DEPO" | "WD";
  amount: number;
  method?: string;
  account?: string;
  note?: string;
  status: "pending" | "approved" | "rejected";
  created_at?: string;
};

type PlayerItem = {
  id: string;
  name: string;
  account?: string;
  depo: number;
  iklan: number;
  koin: number;
  banned?: boolean;
  frozen?: boolean;
};

type AuditEntry = {
  id: string;
  time: string;
  action: string;
  detail: string;
};

type FullConfig = {
  // Bawaan (jangan dihapus)
  wr_crash: string;
  wr_meja: string;
  koin_iklan: string;
  rate_tukar_rp: string;
  ref_iklan_t1: string;
  ref_iklan_t2: string;
  ref_game_t1: string;
  ref_game_t2: string;
  maintenance: boolean;
  buka_depo: boolean;
  buka_wd: boolean;
  buka_iklan: boolean;
  banner_note: string;
  dana: string;
  ovo: string;
  bca: string;
  shopeepay: string;
  seabank: string;
  qris_url: string;

  // Tambahan proyek sebelumnya
  crash_min_bet: string;
  crash_max_bet: string;
  crash_max_mult: string;
  roulette_min_bet: string;
  roulette_max_bet: string;
  tap_reward: string;
  tap_cooldown_sec: string;
  min_depo: string;
  max_depo: string;
  min_wd: string;
  max_wd: string;
  ref_t3: string;
  ref_first_depo_bonus: string;
  popup_active: boolean;
  popup_text: string;
  auto_reject_note: string;
};

const DEFAULT_CONFIG: FullConfig = {
  wr_crash: "",
  wr_meja: "",
  koin_iklan: "",
  rate_tukar_rp: "",
  ref_iklan_t1: "",
  ref_iklan_t2: "",
  ref_game_t1: "",
  ref_game_t2: "",
  maintenance: false,
  buka_depo: true,
  buka_wd: true,
  buka_iklan: true,
  banner_note: "",
  dana: "",
  ovo: "",
  bca: "",
  shopeepay: "",
  seabank: "",
  qris_url: "",
  crash_min_bet: "",
  crash_max_bet: "",
  crash_max_mult: "",
  roulette_min_bet: "",
  roulette_max_bet: "",
  tap_reward: "",
  tap_cooldown_sec: "",
  min_depo: "",
  max_depo: "",
  min_wd: "",
  max_wd: "",
  ref_t3: "",
  ref_first_depo_bonus: "",
  popup_active: false,
  popup_text: "",
  auto_reject_note: "Data tidak sesuai / saldo kurang",
};

export default function AdminControlCenterFull() {
  const [cfg, setCfg] = useState<FullConfig>(DEFAULT_CONFIG);
  const [queues, setQueues] = useState<QueueItem[]>([]);
  const [players, setPlayers] = useState<PlayerItem[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);

  const [section, setSection] = useState<"all" | "game" | "pay" | "queue" | "players" | "audit">("all");
  const [queueFilter, setQueueFilter] = useState<"all" | "pending" | "approved" | "rejected">("pending");
  const [search, setSearch] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [saving, setSaving] = useState(false);

  // Adjustment 3 saldo per pemain
  const [adjMap, setAdjMap] = useState<Record<string, { wallet: "depo" | "iklan" | "koin"; delta: string }>>({});

  function pushAudit(action: string, detail: string) {
    setAudit((prev) => [
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, time: new Date().toLocaleTimeString("id-ID"), action, detail },
      ...prev.slice(0, 99),
    ]);
  }

  async function loadAll() {
    setStatusMsg("Memuat data...");
    try {
      const res = await fetch("/api/admin/config", { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json?.config) {
        const raw = typeof json.config.data === "object" && json.config.data !== null ? json.config.data : json.config;
        setCfg((prev) => ({ ...prev, ...raw }));
      }
      // Opsional: jika endpoint queues/players tersedia, ambil tanpa bikin crash
      const [qRes, pRes] = await Promise.allSettled([
        fetch("/api/admin/queues", { cache: "no-store" }),
        fetch("/api/admin/players", { cache: "no-store" }),
      ]);
      if (qRes.status === "fulfilled" && qRes.value.ok) {
        const qJson = await qRes.value.json();
        if (Array.isArray(qJson?.items)) setQueues(qJson.items);
      }
      if (pRes.status === "fulfilled" && pRes.value.ok) {
        const pJson = await pRes.value.json();
        if (Array.isArray(pJson?.items)) setPlayers(pJson.items);
      }
      setStatusMsg("Siap");
    } catch {
      setStatusMsg("Gagal memuat sebagian data");
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveConfig(label: string) {
    setSaving(true);
    setStatusMsg(`Menyimpan ${label}...`);
    try {
      const res = await fetch("/api/admin/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "default", data: cfg, updated_at: new Date().toISOString() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatusMsg(`Gagal simpan: ${json?.error || res.status}`);
        return;
      }
      setStatusMsg(`Tersimpan (${label})`);
      pushAudit("SAVE_CONFIG", label);
    } finally {
      setSaving(false);
    }
  }

  async function handleQrUpload(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCfg((prev) => ({ ...prev, qris_url: String(reader.result || "") }));
      setStatusMsg("QRIS siap disimpan");
    };
    reader.readAsDataURL(file);
  }

  async function actQueue(item: QueueItem, nextStatus: "approved" | "rejected") {
    const res = await fetch("/api/admin/queues", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, status: nextStatus, note: nextStatus === "rejected" ? cfg.auto_reject_note : item.note }),
    });
    if (res.ok) {
      setQueues((prev) => prev.map((q) => (q.id === item.id ? { ...q, status: nextStatus } : q)));
      pushAudit("QUEUE_ACTION", `${nextStatus.toUpperCase()} ${item.type} ${item.player} Rp${item.amount}`);
    }
  }

  async function applySaldo(p: PlayerItem) {
    const state = adjMap[p.id] || { wallet: "koin" as const, delta: "0" };
    const deltaNum = Number(state.delta || 0);
    if (!Number.isFinite(deltaNum) || deltaNum === 0) return;
    const res = await fetch("/api/admin/players", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: p.id, wallet: state.wallet, delta: deltaNum }),
    });
    if (res.ok) {
      setPlayers((prev) =>
        prev.map((row) => (row.id === p.id ? { ...row, [state.wallet]: Number(row[state.wallet] || 0) + deltaNum } : row))
      );
      pushAudit("SALDO_ADJ", `${p.name} ${state.wallet} ${deltaNum > 0 ? "+" : ""}${deltaNum}`);
    }
  }

  async function togglePlayerFlag(p: PlayerItem, flag: "banned" | "frozen") {
    const nextVal = !Boolean(p[flag]);
    const res = await fetch("/api/admin/players", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: p.id, [flag]: nextVal }),
    });
    if (res.ok) {
      setPlayers((prev) => prev.map((row) => (row.id === p.id ? { ...row, [flag]: nextVal } : row)));
      pushAudit("PLAYER_FLAG", `${p.name} ${flag}=${nextVal}`);
    }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify({ config: cfg, queues, players, audit }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `taf-admin-backup-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushAudit("EXPORT_JSON", "Backup konfigurasi & data");
  }

  const filteredQueues = useMemo(
    () =>
      queues.filter((q) => {
        const okStatus = queueFilter === "all" || q.status === queueFilter;
        const okSearch = !search || `${q.player} ${q.method || ""} ${q.account || ""}`.toLowerCase().includes(search.toLowerCase());
        return okStatus && okSearch;
      }),
    [queues, queueFilter, search]
  );

  const filteredPlayers = useMemo(
    () => players.filter((p) => !search || `${p.name} ${p.account || ""}`.toLowerCase().includes(search.toLowerCase())),
    [players, search]
  );

  const show = (s: typeof section) => section === "all" || section === s;

  return (
    <div className="min-h-screen bg-[#0b101b] text-slate-100 p-3 space-y-3">
      {/* Top Bar */}
      <div className="rounded-xl bg-[#131b2e] border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-semibold text-base">Admin Control Center (All-in-One)</div>
          <div className="text-xs text-slate-400">Status: {statusMsg} • Total Antrean: {queues.length} • Pemain: {players.length}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={loadAll} className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs">Refresh</button>
          <button onClick={exportJson} className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs">Export JSON</button>
          <button disabled={saving} onClick={() => saveConfig("Semua Kontrol")} className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs">
            Simpan Semua
          </button>
        </div>
      </div>

      {/* Navigasi Cepat 1 Tempat + Search */}
      <div className="rounded-xl bg-[#131b2e] border border-slate-800 p-2 flex flex-wrap gap-1.5 items-center">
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
            onClick={() => setSection(k)}
            className={`px-2.5 py-1 rounded-lg text-xs ${section === k ? "bg-amber-400 text-slate-950 font-semibold" : "bg-slate-900 text-slate-300"}`}
          >
            {label}
          </button>
        ))}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari pemain / rekening..."
          className="ml-auto px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs min-w-[180px]"
        />
      </div>

      {/* 1. Winrate, Komisi 2/3 Lapis, Switch & Game Limits */}
      {show("game") && (
        <section className="rounded-xl bg-[#131b2e] border border-slate-800 p-3 space-y-3">
          <div className="font-semibold text-sm">Winrate, Komisi & Kontrol Game</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {(
              [
                ["wr_crash", "WR Crash"],
                ["wr_meja", "WR Meja"],
                ["koin_iklan", "Koin/Iklan"],
                ["rate_tukar_rp", "Rate Tukar Rp"],
                ["ref_iklan_t1", "Ref Iklan T1%"],
                ["ref_iklan_t2", "Ref Iklan T2%"],
                ["ref_game_t1", "Ref Game T1%"],
                ["ref_game_t2", "Ref Game T2%"],
                ["ref_t3", "Ref T3% (Extra)"],
                ["ref_first_depo_bonus", "Bonus First Depo%"],
                ["crash_min_bet", "Crash Min Bet"],
                ["crash_max_bet", "Crash Max Bet"],
                ["crash_max_mult", "Crash Max Mult"],
                ["roulette_min_bet", "Roulette Min Bet"],
                ["roulette_max_bet", "Roulette Max Bet"],
                ["tap_reward", "Tap Reward"],
                ["tap_cooldown_sec", "Tap Cooldown (s)"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="space-y-1">
                <span className="text-slate-400">{label}</span>
                <input
                  value={cfg[key]}
                  onChange={(e) => setCfg({ ...cfg, [key]: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                />
              </label>
            ))}
          </div>

          <div className="flex flex-wrap gap-4 text-xs pt-1">
            {(
              [
                ["maintenance", "Maintenance"],
                ["buka_depo", "Buka Depo"],
                ["buka_wd", "Buka WD"],
                ["buka_iklan", "Buka Iklan"],
                ["popup_active", "Popup Pengumuman"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={cfg[key]} onChange={(e) => setCfg({ ...cfg, [key]: e.target.checked })} />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-2 text-xs">
            <input
              value={cfg.banner_note}
              onChange={(e) => setCfg({ ...cfg, banner_note: e.target.value })}
              placeholder="Catatan kontrol / banner"
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
            />
            <input
              value={cfg.popup_text}
              onChange={(e) => setCfg({ ...cfg, popup_text: e.target.value })}
              placeholder="Teks popup pengumuman pemain"
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
            />
          </div>

          <div className="flex justify-end">
            <button onClick={() => saveConfig("Kontrol Game")} className="px-4 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs">
              Simpan Kontrol
            </button>
          </div>
        </section>
      )}

      {/* 2. Metode Deposit (QRIS + Rekening) & Limit */}
      {show("pay") && (
        <section className="rounded-xl bg-[#131b2e] border border-slate-800 p-3 space-y-3">
          <div className="font-semibold text-sm">Metode Deposit (QRIS + Rekening) & Limit Transaksi</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {(
              [
                ["dana", "DANA"],
                ["ovo", "OVO"],
                ["bca", "BCA"],
                ["shopeepay", "ShopeePay"],
                ["seabank", "SeaBank"],
                ["min_depo", "Min Depo"],
                ["max_depo", "Max Depo"],
                ["min_wd", "Min WD"],
                ["max_wd", "Max WD"],
              ] as const
            ).map(([key, label]) => (
              <input
                key={key}
                value={cfg[key]}
                onChange={(e) => setCfg({ ...cfg, [key]: e.target.value })}
                placeholder={label}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
              />
            ))}
          </div>
          <input
            value={cfg.auto_reject_note}
            onChange={(e) => setCfg({ ...cfg, auto_reject_note: e.target.value })}
            placeholder="Alasan default tolak WD/Depo"
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <input type="file" accept="image/*" onChange={(e) => handleQrUpload(e.target.files?.[0] || null)} />
              {cfg.qris_url && <span className="text-emerald-400">QRIS terpasang</span>}
            </div>
            <button onClick={() => saveConfig("QRIS & Rekening")} className="px-4 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold">
              Simpan QR & Rekening
            </button>
          </div>
        </section>
      )}

      {/* 3. ACC / Tolak Depo & WD */}
      {show("queue") && (
        <section className="rounded-xl bg-[#131b2e] border border-slate-800 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-sm">ACC / Tolak Depo & WD</div>
            <div className="flex gap-1 text-xs">
              {(["all", "pending", "approved", "rejected"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setQueueFilter(f)}
                  className={`px-2 py-1 rounded ${queueFilter === f ? "bg-slate-700 text-white" : "bg-slate-950 text-slate-400"}`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left border-collapse">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-1.5 pr-2">Pemain</th>
                  <th className="py-1.5 pr-2">Jenis</th>
                  <th className="py-1.5 pr-2">Nominal</th>
                  <th className="py-1.5 pr-2">Rekening</th>
                  <th className="py-1.5 pr-2">Status</th>
                  <th className="py-1.5">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredQueues.length === 0 ? (
                  <tr><td colSpan={6} className="py-3 text-slate-500">Belum ada antrean.</td></tr>
                ) : (
                  filteredQueues.map((q) => (
                    <tr key={q.id} className="border-b border-slate-900">
                      <td className="py-1.5 pr-2">{q.player}</td>
                      <td className="py-1.5 pr-2">{q.type}</td>
                      <td className="py-1.5 pr-2">{q.amount.toLocaleString("id-ID")}</td>
                      <td className="py-1.5 pr-2">{q.method || ""} {q.account || ""}</td>
                      <td className="py-1.5 pr-2">{q.status}</td>
                      <td className="py-1.5 flex gap-1">
                        <button onClick={() => actQueue(q, "approved")} className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-semibold">ACC</button>
                        <button onClick={() => actQueue(q, "rejected")} className="px-2 py-0.5 rounded bg-rose-500 text-white">Tolak</button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 4. Info Pemain, Moderasi & Kontrol 3 Saldo */}
      {show("players") && (
        <section className="rounded-xl bg-[#131b2e] border border-slate-800 p-3 space-y-2">
          <div className="font-semibold text-sm">Info Pemain, Moderasi & Kontrol 3 Saldo</div>
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left border-collapse">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-1.5 pr-2">Pemain</th>
                  <th className="py-1.5 pr-2">Rekening</th>
                  <th className="py-1.5 pr-2">Depo / Iklan / Koin</th>
                  <th className="py-1.5 pr-2">+/- Saldo</th>
                  <th className="py-1.5">Kontrol</th>
                </tr>
              </thead>
              <tbody>
                {filteredPlayers.length === 0 ? (
                  <tr><td colSpan={5} className="py-3 text-slate-500">Belum ada data pemain.</td></tr>
                ) : (
                  filteredPlayers.map((p) => {
                    const st = adjMap[p.id] || { wallet: "koin" as const, delta: "" };
                    return (
                      <tr key={p.id} className="border-b border-slate-900">
                        <td className="py-1.5 pr-2">{p.name}</td>
                        <td className="py-1.5 pr-2">{p.account || "-"}</td>
                        <td className="py-1.5 pr-2">{p.depo} / {p.iklan} / {p.koin}</td>
                        <td className="py-1.5 pr-2 flex gap-1">
                          <select
                            value={st.wallet}
                            onChange={(e) => setAdjMap({ ...adjMap, [p.id]: { ...st, wallet: e.target.value as "depo" | "iklan" | "koin" } })}
                            className="bg-slate-950 border border-slate-700 rounded px-1 py-0.5"
                          >
                            <option value="depo">depo</option>
                            <option value="iklan">iklan</option>
                            <option value="koin">koin</option>
                          </select>
                          <input
                            value={st.delta}
                            onChange={(e) => setAdjMap({ ...adjMap, [p.id]: { ...st, delta: e.target.value } })}
                            placeholder="+1000 / -500"
                            className="w-24 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5"
                          />
                          <button onClick={() => applySaldo(p)} className="px-2 py-0.5 rounded bg-sky-400 text-slate-950 font-semibold">Terapkan</button>
                        </td>
                        <td className="py-1.5 flex gap-1">
                          <button onClick={() => togglePlayerFlag(p, "frozen")} className="px-2 py-0.5 rounded bg-slate-800">
                            {p.frozen ? "Unfreeze" : "Freeze"}
                          </button>
                          <button onClick={() => togglePlayerFlag(p, "banned")} className="px-2 py-0.5 rounded bg-rose-900 text-rose-100">
                            {p.banned ? "Unban" : "Ban"}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 5. Audit Log Admin */}
      {show("audit") && (
        <section className="rounded-xl bg-[#131b2e] border border-slate-800 p-3 space-y-2">
          <div className="font-semibold text-sm">Audit Log Admin (Sesi Ini)</div>
          {audit.length === 0 ? (
            <div className="text-xs text-slate-500">Belum ada perubahan tercatat.</div>
          ) : (
            <ul className="space-y-1 text-xs">
              {audit.map((a) => (
                <li key={a.id} className="text-slate-300">
                  <span className="text-slate-500">[{a.time}]</span> <b>{a.action}</b> — {a.detail}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
