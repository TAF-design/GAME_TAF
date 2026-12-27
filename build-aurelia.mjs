import fs from "fs";
import path from "path";

const files = {
  "package.json": JSON.stringify({
    name: "aurelia-arena",
    version: "1.0.0",
    private: true,
    scripts: { dev: "next dev", build: "next build", start: "next start" },
    dependencies: {
      "@supabase/supabase-js": "^2.47.4",
      next: "15.1.6",
      react: "19.0.0",
      "react-dom": "19.0.0"
    }
  }, null, 2),

  "next.config.mjs": `/** @type {import('next').NextConfig} */
const nextConfig = { images: { unoptimized: true } };
export default nextConfig;
`,

  ".env.example": `NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ADMIN_PORTAL_KEY=
ADMIN_SESSION_SECRET=
`,

  "supabase/schema.sql": `create extension if not exists "pgcrypto";

create table if not exists public.site_config (
  id int primary key default 1 check (id = 1),
  maintenance_mode boolean not null default false,
  deposits_enabled boolean not null default true,
  withdrawals_enabled boolean not null default true,
  ads_enabled boolean not null default true,
  banner_text text not null default 'Pengumuman: Arena aktif • Koin iklan dapat ditukar ke Saldo Hasil Iklan.',
  min_deposit bigint not null default 20000,
  max_deposit bigint not null default 10000000,
  min_withdraw bigint not null default 50000,
  ad_coins_reward int not null default 2500,
  coins_per_convert int not null default 10000,
  convert_payout_idr bigint not null default 5000,
  wr_crash numeric(5,2) not null default 48.00,
  wr_table numeric(5,2) not null default 49.00,
  ref_ad_t1_pct numeric(5,2) not null default 10.00,
  ref_ad_t2_pct numeric(5,2) not null default 3.00,
  ref_bet_t1_pct numeric(5,2) not null default 1.50,
  ref_bet_t2_pct numeric(5,2) not null default 0.50,
  qris_image_url text not null default '',
  rek_dana text not null default '',
  rek_ovo text not null default '',
  rek_bca text not null default '',
  rek_shopeepay text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.site_config (id) values (1) on conflict (id) do nothing;

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  phone_wa text unique not null,
  full_name text not null default 'Pemain',
  pin_hash text not null,
  ref_code text unique not null,
  referred_by uuid references public.profiles(id) on delete set null,
  deposit_balance bigint not null default 0 check (deposit_balance >= 0),
  ad_reward_balance bigint not null default 0 check (ad_reward_balance >= 0),
  coins bigint not null default 0 check (coins >= 0),
  ref_earned_coins bigint not null default 0 check (ref_earned_coins >= 0),
  ref_earned_idr bigint not null default 0 check (ref_earned_idr >= 0),
  payout_method text not null default 'SHOPEEPAY',
  payout_number text not null default '',
  payout_holder text not null default '',
  payout_locked boolean not null default false,
  is_blocked boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.tx_queue (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('DEPO', 'WD')),
  method text not null,
  payout_number text not null default '',
  payout_holder text not null default '',
  wd_source text check (wd_source in ('AD', 'DEPOSIT', 'MIXED')),
  amount bigint not null check (amount > 0),
  from_ad_amount bigint not null default 0,
  from_dep_amount bigint not null default 0,
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  admin_note text not null default '',
  idempotency_key text unique not null,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.profiles(id) on delete cascade,
  entry_type text not null,
  delta_deposit bigint not null default 0,
  delta_ad_reward bigint not null default 0,
  delta_coins bigint not null default 0,
  note text not null default '',
  ref_id text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.idempotency_log (
  idem_key text primary key,
  action_name text not null,
  response_json jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_profiles_referred_by on public.profiles(referred_by);
create index if not exists idx_tx_queue_status_created on public.tx_queue(status, created_at desc);
create index if not exists idx_ledger_player_created on public.ledger_entries(player_id, created_at desc);

create or replace function public.place_bet_rpc(
  p_player_id uuid, p_game_id text, p_amount bigint, p_multiplier numeric, p_idem text
) returns jsonb language plpgsql security definer as $$
declare
  v_cached jsonb; v_cfg public.site_config%rowtype; v_prof public.profiles%rowtype;
  v_wr numeric; v_win boolean; v_payout bigint := 0; v_profit bigint := 0;
  v_t1 uuid; v_t2 uuid; v_comm_t1 bigint := 0; v_comm_t2 bigint := 0;
begin
  select response_json into v_cached from public.idempotency_log where idem_key = p_idem;
  if found then return v_cached; end if;

  select * into v_cfg from public.site_config where id = 1;
  if v_cfg.maintenance_mode then raise exception 'MAINTENANCE_MODE'; end if;

  select * into v_prof from public.profiles where id = p_player_id for update;
  if not found then raise exception 'PLAYER_NOT_FOUND'; end if;
  if v_prof.is_blocked then raise exception 'PLAYER_BLOCKED'; end if;
  if v_prof.deposit_balance < p_amount then raise exception 'INSUFFICIENT_DEPOSIT_BALANCE'; end if;

  v_wr := case when p_game_id in ('crash', 'aviator') then v_cfg.wr_crash else v_cfg.wr_table end;
  v_win := (random() * 100.0) < v_wr;

  update public.profiles set deposit_balance = deposit_balance - p_amount where id = p_player_id;
  insert into public.ledger_entries (player_id, entry_type, delta_deposit, note)
  values (p_player_id, 'BET', -p_amount, 'Taruhan ' || p_game_id);

  if v_win then
    v_payout := floor(p_amount * p_multiplier);
    v_profit := greatest(0, v_payout - p_amount);
    update public.profiles set deposit_balance = deposit_balance + v_payout where id = p_player_id;
    insert into public.ledger_entries (player_id, entry_type, delta_deposit, note)
    values (p_player_id, 'WIN', v_payout, 'Menang ' || p_game_id);

    if v_profit > 0 and v_prof.referred_by is not null then
      v_t1 := v_prof.referred_by;
      v_comm_t1 := floor(v_profit * v_cfg.ref_bet_t1_pct / 100.0);
      if v_comm_t1 > 0 then
        update public.profiles set ad_reward_balance = ad_reward_balance + v_comm_t1, ref_earned_idr = ref_earned_idr + v_comm_t1 where id = v_t1;
        insert into public.ledger_entries (player_id, entry_type, delta_ad_reward, note, ref_id)
        values (v_t1, 'REF_T1_BET', v_comm_t1, 'Komisi T1 taruhan', p_player_id::text);

        select referred_by into v_t2 from public.profiles where id = v_t1;
        if v_t2 is not null then
          v_comm_t2 := floor(v_profit * v_cfg.ref_bet_t2_pct / 100.0);
          if v_comm_t2 > 0 then
            update public.profiles set ad_reward_balance = ad_reward_balance + v_comm_t2, ref_earned_idr = ref_earned_idr + v_comm_t2 where id = v_t2;
            insert into public.ledger_entries (player_id, entry_type, delta_ad_reward, note, ref_id)
            values (v_t2, 'REF_T2_BET', v_comm_t2, 'Komisi T2 taruhan', p_player_id::text);
          end if;
        end if;
      end if;
    end if;
  end if;

  select * into v_prof from public.profiles where id = p_player_id;
  v_cached := jsonb_build_object('ok', true, 'win', v_win, 'payout', v_payout, 'deposit_balance', v_prof.deposit_balance, 'ad_reward_balance', v_prof.ad_reward_balance, 'coins', v_prof.coins);
  insert into public.idempotency_log (idem_key, action_name, response_json) values (p_idem, 'place_bet', v_cached) on conflict do nothing;
  return v_cached;
end; $$;

create or replace function public.claim_ad_rpc(p_player_id uuid, p_idem text)
returns jsonb language plpgsql security definer as $$
declare
  v_cached jsonb; v_cfg public.site_config%rowtype; v_prof public.profiles%rowtype;
  v_t1 uuid; v_t2 uuid; v_c1 bigint := 0; v_c2 bigint := 0;
begin
  select response_json into v_cached from public.idempotency_log where idem_key = p_idem;
  if found then return v_cached; end if;

  select * into v_cfg from public.site_config where id = 1;
  if not v_cfg.ads_enabled then raise exception 'ADS_DISABLED'; end if;

  select * into v_prof from public.profiles where id = p_player_id for update;
  if not found then raise exception 'PLAYER_NOT_FOUND'; end if;
  if v_prof.is_blocked then raise exception 'PLAYER_BLOCKED'; end if;

  update public.profiles set coins = coins + v_cfg.ad_coins_reward where id = p_player_id;
  insert into public.ledger_entries (player_id, entry_type, delta_coins, note)
  values (p_player_id, 'AD_COIN', v_cfg.ad_coins_reward, 'Klaim iklan');

  if v_prof.referred_by is not null then
    v_t1 := v_prof.referred_by;
    v_c1 := floor(v_cfg.ad_coins_reward * v_cfg.ref_ad_t1_pct / 100.0);
    if v_c1 > 0 then
      update public.profiles set coins = coins + v_c1, ref_earned_coins = ref_earned_coins + v_c1 where id = v_t1;
      insert into public.ledger_entries (player_id, entry_type, delta_coins, note, ref_id)
      values (v_t1, 'REF_T1_AD', v_c1, 'Komisi T1 iklan', p_player_id::text);

      select referred_by into v_t2 from public.profiles where id = v_t1;
      if v_t2 is not null then
        v_c2 := floor(v_cfg.ad_coins_reward * v_cfg.ref_ad_t2_pct / 100.0);
        if v_c2 > 0 then
          update public.profiles set coins = coins + v_c2, ref_earned_coins = ref_earned_coins + v_c2 where id = v_t2;
          insert into public.ledger_entries (player_id, entry_type, delta_coins, note, ref_id)
          values (v_t2, 'REF_T2_AD', v_c2, 'Komisi T2 iklan', p_player_id::text);
        end if;
      end if;
    end if;
  end if;

  select * into v_prof from public.profiles where id = p_player_id;
  v_cached := jsonb_build_object('ok', true, 'reward_coins', v_cfg.ad_coins_reward, 'coins', v_prof.coins, 'ad_reward_balance', v_prof.ad_reward_balance);
  insert into public.idempotency_log (idem_key, action_name, response_json) values (p_idem, 'claim_ad', v_cached) on conflict do nothing;
  return v_cached;
end; $$;

create or replace function public.convert_coins_rpc(p_player_id uuid, p_idem text)
returns jsonb language plpgsql security definer as $$
declare
  v_cached jsonb; v_cfg public.site_config%rowtype; v_prof public.profiles%rowtype;
begin
  select response_json into v_cached from public.idempotency_log where idem_key = p_idem;
  if found then return v_cached; end if;

  select * into v_cfg from public.site_config where id = 1;
  select * into v_prof from public.profiles where id = p_player_id for update;
  if not found then raise exception 'PLAYER_NOT_FOUND'; end if;
  if v_prof.coins < v_cfg.coins_per_convert then raise exception 'INSUFFICIENT_COINS'; end if;

  update public.profiles
     set coins = coins - v_cfg.coins_per_convert,
         ad_reward_balance = ad_reward_balance + v_cfg.convert_payout_idr
   where id = p_player_id returning * into v_prof;

  insert into public.ledger_entries (player_id, entry_type, delta_coins, delta_ad_reward, note)
  values (p_player_id, 'CONVERT', -v_cfg.coins_per_convert, v_cfg.convert_payout_idr, 'Tukar koin ke saldo iklan');

  v_cached := jsonb_build_object('ok', true, 'coins', v_prof.coins, 'ad_reward_balance', v_prof.ad_reward_balance, 'deposit_balance', v_prof.deposit_balance);
  insert into public.idempotency_log (idem_key, action_name, response_json) values (p_idem, 'convert_coins', v_cached) on conflict do nothing;
  return v_cached;
end; $$;

create or replace function public.request_withdraw_dual_rpc(p_player_id uuid, p_amount bigint, p_method text, p_idem text)
returns jsonb language plpgsql security definer as $$
declare
  v_cfg public.site_config%rowtype; v_prof public.profiles%rowtype;
  v_take_ad bigint; v_take_dep bigint; v_tx_id uuid;
begin
  select * into v_cfg from public.site_config where id = 1;
  if not v_cfg.withdrawals_enabled then raise exception 'WD_DISABLED'; end if;
  if p_amount < v_cfg.min_withdraw then raise exception 'BELOW_MIN_WD'; end if;
  if exists (select 1 from public.tx_queue where idempotency_key = p_idem) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  select * into v_prof from public.profiles where id = p_player_id for update;
  if not found then raise exception 'PLAYER_NOT_FOUND'; end if;
  if v_prof.is_blocked then raise exception 'PLAYER_BLOCKED'; end if;
  if trim(v_prof.payout_number) = '' then raise exception 'PAYOUT_NOT_SET'; end if;
  if (v_prof.ad_reward_balance + v_prof.deposit_balance) < p_amount then raise exception 'INSUFFICIENT_TOTAL_BALANCE'; end if;

  v_take_ad := least(v_prof.ad_reward_balance, p_amount);
  v_take_dep := p_amount - v_take_ad;

  update public.profiles
     set ad_reward_balance = ad_reward_balance - v_take_ad,
         deposit_balance = deposit_balance - v_take_dep
   where id = p_player_id;

  insert into public.tx_queue (player_id, kind, method, payout_number, payout_holder, wd_source, amount, from_ad_amount, from_dep_amount, idempotency_key)
  values (p_player_id, 'WD', p_method, v_prof.payout_number, v_prof.payout_holder,
    case when v_take_dep = 0 then 'AD' when v_take_ad = 0 then 'DEPOSIT' else 'MIXED' end,
    p_amount, v_take_ad, v_take_dep, p_idem) returning id into v_tx_id;

  insert into public.ledger_entries (player_id, entry_type, delta_ad_reward, delta_deposit, ref_id, note)
  values (p_player_id, 'WD_REQ', -v_take_ad, -v_take_dep, v_tx_id::text, 'Ajukan WD');

  return jsonb_build_object('ok', true, 'tx_id', v_tx_id);
end; $$;

create or replace function public.admin_decide_tx_rpc(p_tx_id uuid, p_decision text, p_note text default '')
returns jsonb language plpgsql security definer as $$
declare v_tx public.tx_queue%rowtype;
begin
  select * into v_tx from public.tx_queue where id = p_tx_id for update;
  if not found then raise exception 'TX_NOT_FOUND'; end if;
  if v_tx.status <> 'PENDING' then raise exception 'TX_ALREADY_DECIDED'; end if;

  update public.tx_queue set status = p_decision, admin_note = coalesce(p_note, ''), decided_at = now() where id = p_tx_id;

  if v_tx.kind = 'DEPO' and p_decision = 'APPROVED' then
    update public.profiles set deposit_balance = deposit_balance + v_tx.amount where id = v_tx.player_id;
    insert into public.ledger_entries (player_id, entry_type, delta_deposit, ref_id, note)
    values (v_tx.player_id, 'DEPO_ACC', v_tx.amount, v_tx.id::text, 'Deposit di-ACC admin');
  elsif v_tx.kind = 'WD' and p_decision = 'REJECTED' then
    update public.profiles set ad_reward_balance = ad_reward_balance + v_tx.from_ad_amount, deposit_balance = deposit_balance + v_tx.from_dep_amount where id = v_tx.player_id;
    insert into public.ledger_entries (player_id, entry_type, delta_ad_reward, delta_deposit, ref_id, note)
    values (v_tx.player_id, 'WD_REFUND', v_tx.from_ad_amount, v_tx.from_dep_amount, v_tx.id::text, 'Refund WD ditolak');
  elsif v_tx.kind = 'WD' and p_decision = 'APPROVED' then
    update public.profiles set payout_locked = true where id = v_tx.player_id;
  end if;

  return jsonb_build_object('ok', true, 'status', p_decision);
end; $$;

create or replace function public.get_referral_summary_rpc(p_player_id uuid)
returns jsonb language plpgsql security definer as $$
declare v_t1 bigint; v_t2 bigint;
begin
  select count(*) into v_t1 from public.profiles where referred_by = p_player_id;
  select count(*) into v_t2 from public.profiles p2 join public.profiles p1 on p1.id = p2.referred_by where p1.referred_by = p_player_id;
  return jsonb_build_object('t1_count', coalesce(v_t1, 0), 't2_count', coalesce(v_t2, 0));
end; $$;
`,

  "src/lib/supabase-admin.ts": `import { createClient } from "@supabase/supabase-js";
export function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_ENV_MISSING");
  return createClient(url, key, { auth: { persistSession: false } });
}
`,

  "src/lib/host.ts": `export function isAdminHost(hostHeader: string | null): boolean {
  const h = (hostHeader || "").toLowerCase().split(":")[0];
  return h.startsWith("admin.") || h.includes("-admin.");
}
`,

  "src/lib/admin-auth.ts": `import crypto from "crypto";
export function createAdminToken(): string {
  const secret = process.env.ADMIN_SESSION_SECRET || "dev-secret";
  const exp = Date.now() + 1000 * 60 * 60 * 12;
  const sig = crypto.createHmac("sha256", secret).update(String(exp)).digest("hex");
  return \`\${exp}.\${sig}\`;
}
export function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const [expStr, sig] = token.split(".");
  if (!expStr || !sig || Number(expStr) < Date.now()) return false;
  const secret = process.env.ADMIN_SESSION_SECRET || "dev-secret";
  const expected = crypto.createHmac("sha256", secret).update(expStr).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}
`,

  "src/middleware.ts": `import { NextRequest, NextResponse } from "next/server";
import { isAdminHost } from "@/lib/host";
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const adminDomain = isAdminHost(req.headers.get("host"));
  if (adminDomain && pathname.startsWith("/play")) return NextResponse.redirect(new URL("/admin", req.url));
  if (!adminDomain && pathname.startsWith("/admin")) return NextResponse.redirect(new URL("/play", req.url));
  return NextResponse.next();
}
export const config = { matcher: ["/play/:path*", "/admin/:path*"] };
`,

  "src/app/globals.css": `:root{--bg:#090d16;--card:#111827;--card-2:#172136;--line:rgba(148,163,184,.16);--text:#f1f5f9;--muted:#94a3b8;--gold:#eab308;--emerald:#10b981;--rose:#f43f5e}*{box-sizing:border-box}body{margin:0;font-family:ui-sans-serif,system-ui,sans-serif;background:var(--bg);color:var(--text)}.wrap{max-width:1180px;margin:0 auto;padding:18px;display:grid;gap:14px}.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px}.grid-4{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}.grid-2{display:grid;grid-template-columns:1.35fr 1fr;gap:14px}@media(max-width:900px){.grid-2{grid-template-columns:1fr}}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}input,select{background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:10px;padding:9px 12px;font-size:13px}.btn{border:1px solid var(--line);background:var(--card-2);color:var(--text);border-radius:10px;padding:9px 14px;font-weight:600;cursor:pointer;font-size:13px}.btn.gold{background:var(--gold);color:#090d16;border-color:transparent}.btn.emerald{background:var(--emerald);color:#052016;border-color:transparent}.btn.rose{background:rgba(244,63,94,.18);color:#fda4af;border-color:rgba(244,63,94,.4)}.muted{color:var(--muted);font-size:12px}table{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px}th,td{text-align:left;padding:8px;border-bottom:1px solid var(--line)}
`,

  "src/app/layout.tsx": `import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Aurelia Arena", description: "Platform multi-game taruhan, iklan koin, dan referral 2 lapis" };
export default function RootLayout({ children }: { children: React.ReactNode }) { return <html lang="id"><body>{children}</body></html>; }
`,

  "src/app/page.tsx": `import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminHost } from "@/lib/host";
export default async function RootPage() {
  const h = await headers();
  redirect(isAdminHost(h.get("host")) ? "/admin" : "/play");
}
`,

  "src/app/api/auth/route.ts": `import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
const hashPin = (pin: string) => crypto.createHash("sha256").update(pin).digest("hex");
export async function POST(req: NextRequest) {
  const { mode, phoneWa, fullName, pin, refCode } = await req.json();
  const cleanPhone = String(phoneWa || "").replace(/\\D/g, "");
  if (cleanPhone.length < 7 || String(pin || "").length < 4) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  const db = getSupabaseAdmin();
  const pinHash = hashPin(String(pin));
  if (mode === "register") {
    let inviterId: string | null = null;
    if (refCode) {
      const { data: inv } = await db.from("profiles").select("id").eq("ref_code", String(refCode).trim()).maybeSingle();
      if (inv) inviterId = inv.id;
    }
    const newRef = "AR-" + crypto.randomBytes(3).toString("hex").toUpperCase();
    const { data, error } = await db.from("profiles").insert({
      phone_wa: cleanPhone, full_name: String(fullName || "Pemain").trim() || "Pemain",
      pin_hash: pinHash, ref_code: newRef, referred_by: inviterId
    }).select("id, phone_wa, full_name, ref_code").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, profile: data });
  }
  const { data: prof } = await db.from("profiles").select("*").eq("phone_wa", cleanPhone).maybeSingle();
  if (!prof || prof.pin_hash !== pinHash) return NextResponse.json({ error: "INVALID_CREDENTIALS" }, { status: 401 });
  return NextResponse.json({ ok: true, profile: { id: prof.id, phone_wa: prof.phone_wa, full_name: prof.full_name, ref_code: prof.ref_code } });
}
`,

  "src/app/api/bootstrap/route.ts": `import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function GET(req: NextRequest) {
  const playerId = req.nextUrl.searchParams.get("playerId");
  const db = getSupabaseAdmin();
  const { data: config } = await db.from("site_config").select("*").eq("id", 1).single();
  if (!playerId) return NextResponse.json({ config, profile: null, queue: [] });
  const [{ data: profile }, { data: queue }] = await Promise.all([
    db.from("profiles").select("*").eq("id", playerId).maybeSingle(),
    db.from("tx_queue").select("*").eq("player_id", playerId).order("created_at", { ascending: false }).limit(30)
  ]);
  return NextResponse.json({ config, profile, queue: queue || [] });
}
`,

  "src/app/api/referral/route.ts": `import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function GET(req: NextRequest) {
  const playerId = req.nextUrl.searchParams.get("playerId");
  if (!playerId) return NextResponse.json({ error: "PLAYER_ID_REQUIRED" }, { status: 400 });
  const db = getSupabaseAdmin();
  const [{ data: summary, error }, { data: recent }] = await Promise.all([
    db.rpc("get_referral_summary_rpc", { p_player_id: playerId }),
    db.from("ledger_entries").select("id, entry_type, delta_coins, delta_ad_reward, note, created_at")
      .eq("player_id", playerId).in("entry_type", ["REF_T1_AD", "REF_T2_AD", "REF_T1_BET", "REF_T2_BET"])
      .order("created_at", { ascending: false }).limit(20)
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ summary, recent: recent || [] });
}
`,

  "src/app/api/bet/route.ts": `import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  const { playerId, gameId, amount, multiplier, idempotencyKey } = await req.json();
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc("place_bet_rpc", {
    p_player_id: playerId, p_game_id: String(gameId || "crash"),
    p_amount: Number(amount || 0), p_multiplier: Number(multiplier || 2),
    p_idem: String(idempotencyKey || crypto.randomUUID())
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
`,

  "src/app/api/ad-claim/route.ts": `import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  const { playerId, idempotencyKey } = await req.json();
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc("claim_ad_rpc", {
    p_player_id: playerId, p_idem: String(idempotencyKey || crypto.randomUUID())
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
`,

  "src/app/api/convert/route.ts": `import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  const { playerId, idempotencyKey } = await req.json();
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc("convert_coins_rpc", {
    p_player_id: playerId, p_idem: String(idempotencyKey || crypto.randomUUID())
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
`,

  "src/app/api/payout-account/route.ts": `import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  const { playerId, method, number, holder } = await req.json();
  const db = getSupabaseAdmin();
  const { data: prof } = await db.from("profiles").select("payout_locked").eq("id", playerId).single();
  if (prof?.payout_locked) return NextResponse.json({ error: "PAYOUT_LOCKED_AFTER_WD" }, { status: 403 });
  const { error } = await db.from("profiles").update({
    payout_method: String(method || "SHOPEEPAY").toUpperCase(),
    payout_number: String(number || "").trim(),
    payout_holder: String(holder || "").trim()
  }).eq("id", playerId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
`,

  "src/app/api/queue/route.ts": `import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  const { kind, playerId, method, amount, idempotencyKey } = await req.json();
  const db = getSupabaseAdmin();
  const idem = String(idempotencyKey || crypto.randomUUID());
  if (kind === "WD") {
    const { data, error } = await db.rpc("request_withdraw_dual_rpc", {
      p_player_id: playerId, p_amount: Number(amount || 0), p_method: String(method || "SHOPEEPAY").toUpperCase(), p_idem: idem
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json(data);
  }
  const { data: cfg } = await db.from("site_config").select("deposits_enabled,min_deposit,max_deposit").eq("id", 1).single();
  if (!cfg?.deposits_enabled) return NextResponse.json({ error: "DEPO_DISABLED" }, { status: 400 });
  const amt = Number(amount || 0);
  if (amt < Number(cfg.min_deposit) || amt > Number(cfg.max_deposit)) return NextResponse.json({ error: "AMOUNT_OUT_OF_RANGE" }, { status: 400 });
  const { data: prof } = await db.from("profiles").select("payout_number,payout_holder").eq("id", playerId).single();
  const { data, error } = await db.from("tx_queue").insert({
    player_id: playerId, kind: "DEPO", method: String(method || "QRIS").toUpperCase(),
    payout_number: prof?.payout_number || "", payout_holder: prof?.payout_holder || "", amount: amt, idempotency_key: idem
  }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, tx_id: data.id });
}
`,

  "src/app/api/admin/login/route.ts": `import { NextRequest, NextResponse } from "next/server";
import { createAdminToken } from "@/lib/admin-auth";
export async function POST(req: NextRequest) {
  const { key } = await req.json();
  if (!process.env.ADMIN_PORTAL_KEY || key !== process.env.ADMIN_PORTAL_KEY) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set("gp_admin_session", createAdminToken(), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
  return res;
}
`,

  "src/app/api/admin/decide/route.ts": `import { NextRequest, NextResponse } from "next/server";
import { verifyAdminToken } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  if (!verifyAdminToken(req.cookies.get("gp_admin_session")?.value)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const { txId, decision, note } = await req.json();
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc("admin_decide_tx_rpc", {
    p_tx_id: txId, p_decision: decision === "APPROVED" ? "APPROVED" : "REJECTED", p_note: String(note || "")
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
`,

  "src/app/api/admin/adjust/route.ts": `import { NextRequest, NextResponse } from "next/server";
import { verifyAdminToken } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  if (!verifyAdminToken(req.cookies.get("gp_admin_session")?.value)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const { playerId, deltaDeposit, deltaAdReward, deltaCoins, unlockPayout, isBlocked } = await req.json();
  const db = getSupabaseAdmin();
  const { data: prof } = await db.from("profiles").select("*").eq("id", playerId).single();
  if (!prof) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const nextDep = Math.max(0, Number(prof.deposit_balance) + Number(deltaDeposit || 0));
  const nextAd = Math.max(0, Number(prof.ad_reward_balance) + Number(deltaAdReward || 0));
  const nextCoins = Math.max(0, Number(prof.coins) + Number(deltaCoins || 0));
  const { error } = await db.from("profiles").update({
    deposit_balance: nextDep, ad_reward_balance: nextAd, coins: nextCoins,
    payout_locked: unlockPayout ? false : prof.payout_locked,
    is_blocked: typeof isBlocked === "boolean" ? isBlocked : prof.is_blocked
  }).eq("id", playerId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await db.from("ledger_entries").insert({
    player_id: playerId, entry_type: "ADMIN_ADJ",
    delta_deposit: Number(deltaDeposit || 0), delta_ad_reward: Number(deltaAdReward || 0), delta_coins: Number(deltaCoins || 0),
    note: "Penyesuaian saldo manual admin"
  });
  return NextResponse.json({ ok: true });
}
`,

  "src/app/api/admin/config/route.ts": `import { NextRequest, NextResponse } from "next/server";
import { verifyAdminToken } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function GET(req: NextRequest) {
  if (!verifyAdminToken(req.cookies.get("gp_admin_session")?.value)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const db = getSupabaseAdmin();
  const [{ data: config }, { data: queue }, { data: players }] = await Promise.all([
    db.from("site_config").select("*").eq("id", 1).single(),
    db.from("tx_queue").select("*, profiles(full_name, phone_wa)").order("created_at", { ascending: false }).limit(80),
    db.from("profiles").select("*").order("created_at", { ascending: false }).limit(100)
  ]);
  return NextResponse.json({ config, queue: queue || [], players: players || [] });
}
export async function POST(req: NextRequest) {
  if (!verifyAdminToken(req.cookies.get("gp_admin_session")?.value)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const body = await req.json();
  const db = getSupabaseAdmin();
  const { error } = await db.from("site_config").update({
    maintenance_mode: Boolean(body.maintenance_mode), deposits_enabled: Boolean(body.deposits_enabled),
    withdrawals_enabled: Boolean(body.withdrawals_enabled), ads_enabled: Boolean(body.ads_enabled),
    banner_text: String(body.banner_text || ""), min_deposit: Number(body.min_deposit || 20000),
    min_withdraw: Number(body.min_withdraw || 50000), ad_coins_reward: Number(body.ad_coins_reward || 2500),
    coins_per_convert: Number(body.coins_per_convert || 10000), convert_payout_idr: Number(body.convert_payout_idr || 5000),
    wr_crash: Number(body.wr_crash || 48), wr_table: Number(body.wr_table || 49),
    ref_ad_t1_pct: Number(body.ref_ad_t1_pct || 10), ref_ad_t2_pct: Number(body.ref_ad_t2_pct || 3),
    ref_bet_t1_pct: Number(body.ref_bet_t1_pct || 1.5), ref_bet_t2_pct: Number(body.ref_bet_t2_pct || 0.5),
    updated_at: new Date().toISOString()
  }).eq("id", 1);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
`,

  "src/app/api/admin/payment/route.ts": `import { NextRequest, NextResponse } from "next/server";
import { verifyAdminToken } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  if (!verifyAdminToken(req.cookies.get("gp_admin_session")?.value)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const form = await req.formData();
  const db = getSupabaseAdmin();
  let qrisUrl = String(form.get("qris_image_url") || "");
  const file = form.get("qr_file") as File | null;
  if (file && file.size > 0) {
    const buf = Buffer.from(await file.arrayBuffer());
    const path = \`qris-\${Date.now()}.png\`;
    const up = await db.storage.from("qris-assets").upload(path, buf, { contentType: file.type || "image/png", upsert: true });
    if (up.error) return NextResponse.json({ error: up.error.message }, { status: 400 });
    qrisUrl = db.storage.from("qris-assets").getPublicUrl(path).data.publicUrl;
  }
  const { error } = await db.from("site_config").update({
    qris_image_url: qrisUrl, rek_dana: String(form.get("rek_dana") || ""),
    rek_ovo: String(form.get("rek_ovo") || ""), rek_bca: String(form.get("rek_bca") || ""),
    rek_shopeepay: String(form.get("rek_shopeepay") || "")
  }).eq("id", 1);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, qris_image_url: qrisUrl });
}
`,

  "src/app/play/page.tsx": `"use client";
import { useEffect, useState } from "react";
const GAMES = [
  { id: "crash", name: "Crash Rocket", mult: 2.1 },
  { id: "aviator", name: "Sky Curve", mult: 1.95 },
  { id: "roulette", name: "Roulette", mult: 2.0 },
  { id: "baccarat", name: "Baccarat Mini", mult: 1.95 },
  { id: "mines", name: "Mines Grid", mult: 2.25 },
  { id: "dice", name: "Sic Bo Rush", mult: 1.9 }
];
const rp = (n: number) => "Rp " + Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("id-ID");
export default function PlayPage() {
  const [playerId, setPlayerId] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [phoneWa, setPhoneWa] = useState("");
  const [fullName, setFullName] = useState("");
  const [pin, setPin] = useState("");
  const [refCode, setRefCode] = useState("");
  const [config, setConfig] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [queue, setQueue] = useState<any[]>([]);
  const [refSummary, setRefSummary] = useState<{ t1_count: number; t2_count: number }>({ t1_count: 0, t2_count: 0 });
  const [gameId, setGameId] = useState("crash");
  const [betAmt, setBetAmt] = useState(25000);
  const [depMethod, setDepMethod] = useState("QRIS");
  const [depAmt, setDepAmt] = useState(100000);
  const [wdMethod, setWdMethod] = useState("SHOPEEPAY");
  const [wdAmt, setWdAmt] = useState(50000);
  const [payoutNum, setPayoutNum] = useState("");
  const [payoutHolder, setPayoutHolder] = useState("");
  const [msg, setMsg] = useState("");
  async function loadAll(pid?: string) {
    const id = pid ?? playerId;
    const res = await fetch(\`/api/bootstrap?playerId=\${encodeURIComponent(id)}\`, { cache: "no-store" });
    const data = await res.json();
    setConfig(data.config || null); setProfile(data.profile || null); setQueue(data.queue || []);
    if (data.profile) {
      setPayoutNum(data.profile.payout_number || ""); setPayoutHolder(data.profile.payout_holder || "");
      setWdMethod(data.profile.payout_method || "SHOPEEPAY");
      const r = await fetch(\`/api/referral?playerId=\${encodeURIComponent(id)}\`, { cache: "no-store" });
      if (r.ok) { const rj = await r.json(); if (rj.summary) setRefSummary(rj.summary); }
    }
  }
  useEffect(() => {
    const savedId = localStorage.getItem("aa_player_id") || "";
    const urlRef = new URLSearchParams(window.location.search).get("ref") || "";
    if (urlRef) setRefCode(urlRef);
    if (savedId) { setPlayerId(savedId); loadAll(savedId); } else { loadAll(""); }
  }, []);
  async function submitAuth() {
    const res = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: authMode, phoneWa, fullName, pin, refCode }) });
    const data = await res.json();
    if (!res.ok) return setMsg(data.error || "Gagal auth");
    localStorage.setItem("aa_player_id", data.profile.id); setPlayerId(data.profile.id); setMsg("Berhasil masuk."); loadAll(data.profile.id);
  }
  async function placeBet() {
    const g = GAMES.find((x) => x.id === gameId) || GAMES[0];
    const res = await fetch("/api/bet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ playerId, gameId: g.id, amount: betAmt, multiplier: g.mult, idempotencyKey: crypto.randomUUID() }) });
    const data = await res.json();
    if (!res.ok) return setMsg(data.error || "Taruhan gagal");
    setMsg(data.win ? \`Menang +\${rp(data.payout)}\` : \`Kalah -\${rp(betAmt)}\`); loadAll(playerId);
  }
  async function claimAd() {
    const res = await fetch("/api/ad-claim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ playerId, idempotencyKey: crypto.randomUUID() }) });
    const data = await res.json();
    setMsg(res.ok ? \`Klaim iklan +\${data.reward_coins} koin\` : (data.error || "Iklan gagal")); loadAll(playerId);
  }
  async function convertCoins() {
    const res = await fetch("/api/convert", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ playerId, idempotencyKey: crypto.randomUUID() }) });
    const data = await res.json();
    setMsg(res.ok ? "Koin ditukar ke Saldo Hasil Iklan" : (data.error || "Tukar gagal")); loadAll(playerId);
  }
  async function savePayout() {
    const res = await fetch("/api/payout-account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ playerId, method: wdMethod, number: payoutNum, holder: payoutHolder }) });
    const data = await res.json();
    setMsg(res.ok ? "Rekening tersimpan" : (data.error || "Gagal simpan rekening")); loadAll(playerId);
  }
  async function submitQueue(kind: "DEPO" | "WD") {
    const res = await fetch("/api/queue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, playerId, method: kind === "DEPO" ? depMethod : wdMethod, amount: kind === "DEPO" ? depAmt : wdAmt, idempotencyKey: crypto.randomUUID() }) });
    const data = await res.json();
    setMsg(res.ok ? \`\${kind} masuk antrean Admin\` : (data.error || "Gagal ajukan")); loadAll(playerId);
  }
  if (!profile) {
    return (
      <main className="wrap" style={{ maxWidth: 440 }}>
        <div className="card">
          <h2>Aurelia Arena — Masuk</h2>
          <div className="row">
            <button className={\`btn \${authMode === "login" ? "gold" : ""}\`} onClick={() => setAuthMode("login")}>Login</button>
            <button className={\`btn \${authMode === "register" ? "gold" : ""}\`} onClick={() => setAuthMode("register")}>Daftar</button>
          </div>
          <div className="row">
            <input placeholder="No. WhatsApp" value={phoneWa} onChange={(e) => setPhoneWa(e.target.value)} style={{ width: "100%" }} />
            {authMode === "register" && <input placeholder="Nama Lengkap" value={fullName} onChange={(e) => setFullName(e.target.value)} style={{ width: "100%" }} />}
            <input type="password" placeholder="PIN (min 4 digit)" value={pin} onChange={(e) => setPin(e.target.value)} style={{ width: "100%" }} />
            {authMode === "register" && <input placeholder="Kode Referral (opsional)" value={refCode} onChange={(e) => setRefCode(e.target.value)} style={{ width: "100%" }} />}
            <button className="btn emerald" style={{ width: "100%" }} onClick={submitAuth}>{authMode === "login" ? "Masuk" : "Daftar"}</button>
          </div>
          {msg && <p className="muted">{msg}</p>}
        </div>
      </main>
    );
  }
  const rekMap: Record<string, string> = { DANA: config?.rek_dana || "-", OVO: config?.rek_ovo || "-", BCA: config?.rek_bca || "-", SHOPEEPAY: config?.rek_shopeepay || "-" };
  return (
    <main className="wrap">
      <div className="card">{config?.banner_text || "Arena Aktif"} {msg && <span className="muted">• {msg}</span>}</div>
      <div className="grid-4">
        <div className="card"><div className="muted">Saldo Deposit (Game)</div><div style={{ fontSize: 22, fontWeight: 800 }}>{rp(profile.deposit_balance)}</div></div>
        <div className="card"><div className="muted">Saldo Hasil Iklan</div><div style={{ fontSize: 22, fontWeight: 800 }}>{rp(profile.ad_reward_balance)}</div></div>
        <div className="card"><div className="muted">Koin Iklan</div><div style={{ fontSize: 22, fontWeight: 800 }}>{Number(profile.coins).toLocaleString("id-ID")}</div></div>
        <div className="card"><div className="muted">Ref 2 Lapis (T1:{refSummary.t1_count} • T2:{refSummary.t2_count})</div><div style={{ fontSize: 16, fontWeight: 700 }}>{rp(profile.ref_earned_idr)} • {Number(profile.ref_earned_coins).toLocaleString("id-ID")} Koin</div></div>
      </div>
      <div className="grid-2">
        <div className="card">
          <strong>Multi-Game Taruhan (Saldo Deposit)</strong>
          <div className="row">{GAMES.map((g) => <button key={g.id} className={\`btn \${gameId === g.id ? "gold" : ""}\`} onClick={() => setGameId(g.id)}>{g.name} ({g.mult}x)</button>)}</div>
          <div className="row"><input type="number" value={betAmt} onChange={(e) => setBetAmt(Number(e.target.value))} /><button className="btn emerald" onClick={placeBet}>Pasang Taruhan</button></div>
          <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "14px 0" }} />
          <strong>Iklan & Tukar Koin</strong>
          <div className="row">
            <button className="btn" onClick={claimAd}>Klaim Iklan (+{config?.ad_coins_reward || 2500} Koin)</button>
            <button className="btn gold" onClick={convertCoins}>Tukar {config?.coins_per_convert || 10000} Koin → {rp(config?.convert_payout_idr || 5000)}</button>
          </div>
          <div className="muted" style={{ marginTop: 8 }}>Link Referral: {typeof window !== "undefined" ? \`\${window.location.origin}/play?ref=\${profile.ref_code}\` : ""}</div>
        </div>
        <div className="card">
          <strong>Deposit & WD (Dari 2 Saldo)</strong>
          <div className="row">
            <select value={depMethod} onChange={(e) => setDepMethod(e.target.value)}>
              <option value="QRIS">QRIS</option><option value="DANA">DANA</option><option value="OVO">OVO</option><option value="BCA">BCA</option><option value="SHOPEEPAY">ShopeePay</option>
            </select>
            <input type="number" value={depAmt} onChange={(e) => setDepAmt(Number(e.target.value))} />
            <button className="btn emerald" onClick={() => submitQueue("DEPO")}>Ajukan Depo</button>
          </div>
          <div className="muted" style={{ marginTop: 6 }}>{depMethod === "QRIS" ? (config?.qris_image_url ? <img src={config.qris_image_url} alt="QRIS" style={{ width: 130, borderRadius: 8 }} /> : "QRIS belum diupload admin") : \`Tujuan: \${rekMap[depMethod]}\`}</div>
          <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "14px 0" }} />
          <strong>Info Rekening WD</strong>
          <div className="row">
            <select value={wdMethod} onChange={(e) => setWdMethod(e.target.value)}>
              <option value="DANA">DANA</option><option value="OVO">OVO</option><option value="BCA">BCA</option><option value="SHOPEEPAY">ShopeePay</option>
            </select>
            <input placeholder="No. Rekening/HP" value={payoutNum} onChange={(e) => setPayoutNum(e.target.value)} />
            <input placeholder="Atas Nama" value={payoutHolder} onChange={(e) => setPayoutHolder(e.target.value)} />
            <button className="btn" onClick={savePayout} disabled={profile.payout_locked}>{profile.payout_locked ? "Terkunci" : "Simpan"}</button>
          </div>
          <div className="row"><input type="number" value={wdAmt} onChange={(e) => setWdAmt(Number(e.target.value))} /><button className="btn gold" onClick={() => submitQueue("WD")}>Ajukan WD</button></div>
        </div>
      </div>
      <div className="card">
        <strong>Riwayat Transaksi</strong>
        <table><thead><tr><th>Jenis</th><th>Metode</th><th>Nominal</th><th>Sumber WD</th><th>Status</th></tr></thead>
          <tbody>{queue.map((q) => <tr key={q.id}><td>{q.kind}</td><td>{q.method}</td><td>{rp(q.amount)}</td><td>{q.wd_source || "-"}</td><td>{q.status}</td></tr>)}</tbody>
        </table>
      </div>
    </main>
  );
}
`,

  "src/app/admin/page.tsx": `"use client";
import { useEffect, useState } from "react";
const rp = (n: number) => "Rp " + Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("id-ID");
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
  async function refresh() {
    const res = await fetch("/api/admin/config", { cache: "no-store" });
    if (res.status === 401) return setUnlocked(false);
    const data = await res.json();
    setUnlocked(true); setCfg(data.config); setQueue(data.queue || []); setPlayers(data.players || []);
  }
  useEffect(() => { refresh(); }, []);
  async function login() {
    const res = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: keyInput }) });
    if (res.ok) refresh(); else setMsg("Kunci admin salah");
  }
  async function saveCfg() {
    const res = await fetch("/api/admin/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cfg) });
    setMsg(res.ok ? "Konfigurasi tersimpan" : "Gagal simpan");
  }
  async function savePayment() {
    const fd = new FormData();
    fd.append("qris_image_url", cfg.qris_image_url || ""); fd.append("rek_dana", cfg.rek_dana || "");
    fd.append("rek_ovo", cfg.rek_ovo || ""); fd.append("rek_bca", cfg.rek_bca || ""); fd.append("rek_shopeepay", cfg.rek_shopeepay || "");
    if (qrFile) fd.append("qr_file", qrFile);
    const res = await fetch("/api/admin/payment", { method: "POST", body: fd });
    setMsg(res.ok ? "QRIS & rekening tersimpan" : "Gagal upload"); refresh();
  }
  async function decide(txId: string, decision: "APPROVED" | "REJECTED") {
    await fetch("/api/admin/decide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ txId, decision, note: noteMap[txId] || "" }) });
    refresh();
  }
  async function adjustPlayer(playerId: string, opts?: { unlockPayout?: boolean; isBlocked?: boolean }) {
    const d = adjMap[playerId] || { deposit: 0, ad: 0, coins: 0 };
    await fetch("/api/admin/adjust", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId, deltaDeposit: Number(d.deposit || 0), deltaAdReward: Number(d.ad || 0), deltaCoins: Number(d.coins || 0), unlockPayout: Boolean(opts?.unlockPayout), isBlocked: opts?.isBlocked })
    });
    setMsg("Data pemain diperbarui"); refresh();
  }
  if (!unlocked) {
    return (
      <main className="wrap" style={{ maxWidth: 420 }}>
        <div className="card">
          <h2>Admin Panel Terpisah</h2>
          <input type="password" placeholder="ADMIN_PORTAL_KEY" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} style={{ width: "100%" }} />
          <div className="row"><button className="btn gold" onClick={login}>Masuk Admin</button></div>
          {msg && <p className="muted">{msg}</p>}
        </div>
      </main>
    );
  }
  return (
    <main className="wrap">
      <div className="card"><strong>Admin Control Center</strong> {msg && <span className="muted">• {msg}</span>}</div>
      {cfg && (
        <div className="grid-2">
          <div className="card">
            <strong>Winrate & Komisi 2 Lapis (%)</strong>
            <div className="row">
              <label className="muted">WR Crash <input type="number" value={cfg.wr_crash} onChange={(e) => setCfg({ ...cfg, wr_crash: e.target.value })} /></label>
              <label className="muted">WR Meja <input type="number" value={cfg.wr_table} onChange={(e) => setCfg({ ...cfg, wr_table: e.target.value })} /></label>
              <label className="muted">Koin/Iklan <input type="number" value={cfg.ad_coins_reward} onChange={(e) => setCfg({ ...cfg, ad_coins_reward: e.target.value })} /></label>
              <label className="muted">Rate Tukar Rp <input type="number" value={cfg.convert_payout_idr} onChange={(e) => setCfg({ ...cfg, convert_payout_idr: e.target.value })} /></label>
            </div>
            <div className="row">
              <label className="muted">Ref Iklan T1% <input type="number" value={cfg.ref_ad_t1_pct} onChange={(e) => setCfg({ ...cfg, ref_ad_t1_pct: e.target.value })} /></label>
              <label className="muted">Ref Iklan T2% <input type="number" value={cfg.ref_ad_t2_pct} onChange={(e) => setCfg({ ...cfg, ref_ad_t2_pct: e.target.value })} /></label>
              <label className="muted">Ref Game T1% <input type="number" step="0.1" value={cfg.ref_bet_t1_pct} onChange={(e) => setCfg({ ...cfg, ref_bet_t1_pct: e.target.value })} /></label>
              <label className="muted">Ref Game T2% <input type="number" step="0.1" value={cfg.ref_bet_t2_pct} onChange={(e) => setCfg({ ...cfg, ref_bet_t2_pct: e.target.value })} /></label>
            </div>
            <div className="row">
              <label><input type="checkbox" checked={cfg.maintenance_mode} onChange={(e) => setCfg({ ...cfg, maintenance_mode: e.target.checked })} /> Maintenance</label>
              <label><input type="checkbox" checked={cfg.deposits_enabled} onChange={(e) => setCfg({ ...cfg, deposits_enabled: e.target.checked })} /> Buka Depo</label>
              <label><input type="checkbox" checked={cfg.withdrawals_enabled} onChange={(e) => setCfg({ ...cfg, withdrawals_enabled: e.target.checked })} /> Buka WD</label>
              <label><input type="checkbox" checked={cfg.ads_enabled} onChange={(e) => setCfg({ ...cfg, ads_enabled: e.target.checked })} /> Buka Iklan</label>
            </div>
            <div className="row"><input value={cfg.banner_text} onChange={(e) => setCfg({ ...cfg, banner_text: e.target.value })} style={{ flex: 1 }} /><button className="btn emerald" onClick={saveCfg}>Simpan Kontrol</button></div>
          </div>
          <div className="card">
            <strong>Metode Deposit (QRIS + Rekening)</strong>
            <div className="row">
              <input placeholder="DANA" value={cfg.rek_dana || ""} onChange={(e) => setCfg({ ...cfg, rek_dana: e.target.value })} />
              <input placeholder="OVO" value={cfg.rek_ovo || ""} onChange={(e) => setCfg({ ...cfg, rek_ovo: e.target.value })} />
              <input placeholder="BCA" value={cfg.rek_bca || ""} onChange={(e) => setCfg({ ...cfg, rek_bca: e.target.value })} />
              <input placeholder="ShopeePay" value={cfg.rek_shopeepay || ""} onChange={(e) => setCfg({ ...cfg, rek_shopeepay: e.target.value })} />
            </div>
            <div className="row"><input type="file" accept="image/*" onChange={(e) => setQrFile(e.target.files?.[0] || null)} /><button className="btn gold" onClick={savePayment}>Simpan QR & Rekening</button></div>
            {cfg.qris_image_url && <img src={cfg.qris_image_url} alt="QRIS" style={{ width: 110, marginTop: 10, borderRadius: 8 }} />}
          </div>
        </div>
      )}
      <div className="card">
        <strong>ACC / Tolak Depo & WD</strong>
        <table><thead><tr><th>Pemain</th><th>Jenis</th><th>Nominal</th><th>Catatan</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>{queue.map((q) => <tr key={q.id}><td>{q.profiles?.full_name || q.player_id}</td><td>{q.kind} • {q.method} {q.wd_source ? \`(\${q.wd_source})\` : ""}</td><td>{rp(q.amount)}</td><td><input placeholder="Catatan" value={noteMap[q.id] || ""} onChange={(e) => setNoteMap({ ...noteMap, [q.id]: e.target.value })} style={{ width: 120 }} /></td><td>{q.status}</td><td>{q.status === "PENDING" && <><button className="btn emerald" onClick={() => decide(q.id, "APPROVED")}>ACC</button> <button className="btn rose" onClick={() => decide(q.id, "REJECTED")}>Tolak</button></>}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="card">
        <strong>Info Pemain & Kontrol 3 Saldo</strong>
        <table><thead><tr><th>Pemain</th><th>Rekening</th><th>Depo/Iklan/Koin</th><th>+/- Depo/Iklan/Koin</th><th>Kontrol</th></tr></thead>
          <tbody>{players.map((p) => {
            const d = adjMap[p.id] || { deposit: 0, ad: 0, coins: 0 };
            return <tr key={p.id}>
              <td>{p.full_name} ({p.phone_wa}) {p.is_blocked ? "• BLOKIR" : ""}</td>
              <td className="muted">{p.payout_method} {p.payout_number || "-"} {p.payout_locked ? "(Terkunci)" : ""}</td>
              <td>{rp(p.deposit_balance)} / {rp(p.ad_reward_balance)} / {Number(p.coins).toLocaleString("id-ID")}</td>
              <td>
                <input type="number" placeholder="Depo" style={{ width: 80 }} value={d.deposit || ""} onChange={(e) => setAdjMap({ ...adjMap, [p.id]: { ...d, deposit: Number(e.target.value) } })} />{" "}
                <input type="number" placeholder="Iklan" style={{ width: 80 }} value={d.ad || ""} onChange={(e) => setAdjMap({ ...adjMap, [p.id]: { ...d, ad: Number(e.target.value) } })} />{" "}
                <input type="number" placeholder="Koin" style={{ width: 75 }} value={d.coins || ""} onChange={(e) => setAdjMap({ ...adjMap, [p.id]: { ...d, coins: Number(e.target.value) } })} />{" "}
                <button className="btn gold" onClick={() => adjustPlayer(p.id)}>Terapkan</button>
              </td>
              <td>{p.payout_locked && <button className="btn" onClick={() => adjustPlayer(p.id, { unlockPayout: true })}>Unlock Rek</button>} <button className="btn rose" onClick={() => adjustPlayer(p.id, { isBlocked: !p.is_blocked })}>{p.is_blocked ? "Buka Blokir" : "Blokir"}</button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </main>
  );
}
`
};

for (const [rel, content] of Object.entries(files)) {
  const full = path.join(process.cwd(), rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}
console.log("Berhasil membuat seluruh file Aurelia Arena.");
