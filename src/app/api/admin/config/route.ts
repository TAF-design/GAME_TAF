import { NextRequest, NextResponse } from "next/server";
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
