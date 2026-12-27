import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  const { playerId, idempotencyKey } = await req.json();
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc("convert_coins_rpc", {
    p_player_id: playerId, p_idem: String(idempotencyKey || crypto.randomUUID())
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
