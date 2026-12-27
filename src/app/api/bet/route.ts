import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  const { playerId, gameId, amount, multiplier, idempotencyKey } = await req.json();
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc("place_bet_rpc", {
    p_player_id: playerId, p_game_id: String(gameId || "crash"),
    p_amount: Number(amount || 0), p_multiplier: Number(multiplier || 2),
    p_idem: String(idempotencyKey || crypto.randomUUID())
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
