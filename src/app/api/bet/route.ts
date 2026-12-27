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
    const action = String(body?.action || "table").trim();
    const amount = Math.floor(Number(body?.amount));
    const multiplier = Number(body?.multiplier ?? 0);
    const clientWin = Boolean(body?.win);
    const idempotencyKey = String(body?.idempotencyKey || "").trim();

    if (!playerId) {
      return NextResponse.json({ error: "Sesi pemain tidak valid" }, { status: 400 });
    }
    if (!ALLOWED_GAMES.has(gameId)) {
      return NextResponse.json({ error: "Game tidak dikenal" }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount < 1) {
      return NextResponse.json({ error: "Nominal taruhan tidak valid" }, { status: 400 });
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

    let nextDeposit = currentDeposit;
    let win = false;
    let payout = 0;

    if (action === "bet") {
      if (amount < 1000) {
        return NextResponse.json({ error: "Minimal taruhan Rp 1.000" }, { status: 400 });
      }
      if (currentDeposit < amount) {
        return NextResponse.json({ error: "Saldo deposit tidak mencukupi" }, { status: 400 });
      }
      nextDeposit = currentDeposit - amount;
    } else if (action === "cashout50" || action === "cashout") {
      if (!Number.isFinite(multiplier) || multiplier < 1 || multiplier > 5000) {
        return NextResponse.json({ error: "Multiplier tidak valid" }, { status: 400 });
      }
      win = true;
      payout = Math.floor(amount * multiplier);
      nextDeposit = currentDeposit + payout;
    } else {
      if (amount < 1000) {
        return NextResponse.json({ error: "Minimal taruhan Rp 1.000" }, { status: 400 });
      }
      if (currentDeposit < amount) {
        return NextResponse.json({ error: "Saldo deposit tidak mencukupi" }, { status: 400 });
      }
      win = clientWin && multiplier > 0 && multiplier <= 5000;
      payout = win ? Math.floor(amount * multiplier) : 0;
      nextDeposit = currentDeposit - amount + payout;
    }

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
