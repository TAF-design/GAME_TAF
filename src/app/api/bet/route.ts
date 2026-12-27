import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

const ALLOWED_GAMES = new Set([
  "crash",
  "aviator",
  "roulette",
  "baccarat",
  "mines",
  "dice",
]);

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const playerId = String(body?.playerId || body?.userId || "").trim();
    const gameId = String(body?.gameId || "crash").trim();
    const amount = Math.floor(Number(body?.amount));
    const multiplier = Number(body?.multiplier ?? 0);
    const idempotencyKey = String(body?.idempotencyKey || "").trim();

    if (!playerId) {
      return NextResponse.json({ error: "Sesi pemain tidak valid" }, { status: 400 });
    }
    if (!ALLOWED_GAMES.has(gameId)) {
      return NextResponse.json({ error: "Game tidak dikenal" }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount < 1000) {
      return NextResponse.json(
        { error: "Minimal taruhan Rp 1.000" },
        { status: 400 }
      );
    }
    if (!Number.isFinite(multiplier) || multiplier <= 0 || multiplier > 5000) {
      return NextResponse.json(
        { error: "Multiplier taruhan tidak valid" },
        { status: 400 }
      );
    }

    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("id, deposit_balance")
      .eq("id", playerId)
      .maybeSingle();

    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 500 });
    }
    if (!profile) {
      return NextResponse.json({ error: "Profil tidak ditemukan" }, { status: 404 });
    }

    const currentDeposit = Math.max(0, Math.floor(Number(profile.deposit_balance) || 0));
    if (currentDeposit < amount) {
      return NextResponse.json(
        { error: "Saldo deposit tidak mencukupi" },
        { status: 400 }
      );
    }

    // Evaluasi hasil di server (lebih aman dari sekadar percaya klien)
    const winChance =
      gameId === "roulette"
        ? 0.48
        : gameId === "dice"
        ? 0.45
        : gameId === "crash" || gameId === "aviator"
        ? 0.45
        : 0.5;

    const win = Math.random() < winChance;
    const payout = win ? Math.floor(amount * multiplier) : 0;
    const nextDeposit = currentDeposit - amount + payout;

    const { error: updErr } = await supabaseAdmin
      .from("profiles")
      .update({ deposit_balance: nextDeposit })
      .eq("id", playerId)
      .eq("deposit_balance", currentDeposit);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      win,
      payout,
      deposit_balance: nextDeposit,
      idempotencyKey: idempotencyKey || undefined,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
