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
      .select("ad_coins_reward")
      .limit(1)
      .maybeSingle();

    const rewardCoins = Math.max(1, Math.floor(Number(cfg?.ad_coins_reward ?? 2500)));

    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("id, coins")
      .eq("id", playerId)
      .maybeSingle();

    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 500 });
    }
    if (!profile) {
      return NextResponse.json({ error: "Profil tidak ditemukan" }, { status: 404 });
    }

    const currentCoins = Math.max(0, Math.floor(Number(profile.coins) || 0));
    const nextCoins = currentCoins + rewardCoins;

    const { error: updErr } = await supabaseAdmin
      .from("profiles")
      .update({ coins: nextCoins })
      .eq("id", playerId)
      .eq("coins", currentCoins);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      reward_coins: rewardCoins,
      coins: nextCoins,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
