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

    const { data: profile, error } = await supabaseAdmin
      .from("profiles")
      .select(
        "id, phone_wa, full_name, deposit_balance, ad_reward_balance, coins, ref_code, referred_by"
      )
      .eq("id", playerId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Jika tabel queue/transactions ada, ambil riwayatnya; jika belum ada, tetap kembalikan []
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
      profile: profile ?? null,
      queue,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
