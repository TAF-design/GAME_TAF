import { NextRequest, NextResponse } from "next/server";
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
