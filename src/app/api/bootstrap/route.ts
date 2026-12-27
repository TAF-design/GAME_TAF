import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function GET(req: NextRequest) {
  try {
    const playerId =
      req.nextUrl.searchParams.get("playerId")?.trim() ||
      req.nextUrl.searchParams.get("userId")?.trim() ||
      "";

    const { data: config } = await supabaseAdmin
      .from("app_config")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (!playerId) {
      return NextResponse.json({
        ok: true,
        config: config ?? {},
        profile: null,
        queue: [],
      });
    }

    const { data: rawProfile, error } = await supabaseAdmin
      .from("profiles")
      .select(
        "id, phone_wa, full_name, deposit_balance, ad_reward_balance, coins, ref_code, referred_by, ref_earned_idr, ref_earned_coins, payout_method, payout_number, payout_holder, payout_locked"
      )
      .eq("id", playerId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const profile = rawProfile
      ? {
          id: rawProfile.id,
          phone_wa: rawProfile.phone_wa,
          full_name: rawProfile.full_name,
          deposit_balance: Number(rawProfile.deposit_balance ?? 0),
          ad_reward_balance: Number(rawProfile.ad_reward_balance ?? 0),
          coins: Number(rawProfile.coins ?? 0),
          ref_code: rawProfile.ref_code ?? "",
          referred_by: rawProfile.referred_by ?? null,
          ref_earned_idr: Number(rawProfile.ref_earned_idr ?? 0),
          ref_earned_coins: Number(rawProfile.ref_earned_coins ?? 0),
          payout_method: rawProfile.payout_method ?? "SHOPEEPAY",
          payout_number: rawProfile.payout_number ?? "",
          payout_holder: rawProfile.payout_holder ?? "",
          payout_locked: Boolean(rawProfile.payout_locked),
        }
      : null;

    let queue: any[] = [];
    const { data: queueRows, error: queueError } = await supabaseAdmin
      .from("queue")
      .select("id, kind, method, amount, wd_source, status")
      .eq("player_id", playerId)
      .limit(25);

    if (!queueError && Array.isArray(queueRows)) {
      queue = queueRows;
    }

    return NextResponse.json({
      ok: true,
      config: config ?? {},
      profile,
      queue,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
