create extension if not exists "pgcrypto";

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
