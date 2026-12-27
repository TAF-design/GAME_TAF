import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const playerId = String(body?.playerId || body?.userId || "").trim();

    if (!playerId) {
      return NextResponse.json({ error: "Sesi pemain tidak valid" }, { status: 400 });
    }

    const { data: cfg } = await supabaseAdmin
      .from("app_config")
      .select("coins_per_convert, convert_payout_idr")
      .limit(1)
      .maybeSingle();

    const coinsPerConvert = Math.max(100, Math.floor(Number(cfg?.coins_per_convert ?? 10000)));
    const payoutIdr = Math.max(100, Math.floor(Number(cfg?.convert_payout_idr ?? 5000)));

    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("id, coins, ad_reward_balance")
      .eq("id", playerId)
      .maybeSingle();

    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 500 });
    }
    if (!profile) {
      return NextResponse.json({ error: "Profil tidak ditemukan" }, { status: 404 });
    }

    const currentCoins = Math.max(0, Math.floor(Number(profile.coins) || 0));
    const currentAdBal = Math.max(0, Math.floor(Number(profile.ad_reward_balance) || 0));

    if (currentCoins < coinsPerConvert) {
      return NextResponse.json(
        { error: `Butuh minimal ${coinsPerConvert.toLocaleString("id-ID")} koin` },
        { status: 400 }
      );
    }

    const nextCoins = currentCoins - coinsPerConvert;
    const nextAdBal = currentAdBal + payoutIdr;

    const { error: updErr } = await supabaseAdmin
      .from("profiles")
      .update({
        coins: nextCoins,
        ad_reward_balance: nextAdBal,
      })
      .eq("id", playerId)
      .eq("coins", currentCoins);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      converted_coins: coinsPerConvert,
      payout_idr: payoutIdr,
      coins: nextCoins,
      ad_reward_balance: nextAdBal,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
