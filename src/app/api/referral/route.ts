import { NextRequest, NextResponse } from "next/server";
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
