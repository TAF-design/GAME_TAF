import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  const { kind, playerId, method, amount, idempotencyKey } = await req.json();
  const db = getSupabaseAdmin();
  const idem = String(idempotencyKey || crypto.randomUUID());
  if (kind === "WD") {
    const { data, error } = await db.rpc("request_withdraw_dual_rpc", {
      p_player_id: playerId, p_amount: Number(amount || 0), p_method: String(method || "SHOPEEPAY").toUpperCase(), p_idem: idem
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json(data);
  }
  const { data: cfg } = await db.from("site_config").select("deposits_enabled,min_deposit,max_deposit").eq("id", 1).single();
  if (!cfg?.deposits_enabled) return NextResponse.json({ error: "DEPO_DISABLED" }, { status: 400 });
  const amt = Number(amount || 0);
  if (amt < Number(cfg.min_deposit) || amt > Number(cfg.max_deposit)) return NextResponse.json({ error: "AMOUNT_OUT_OF_RANGE" }, { status: 400 });
  const { data: prof } = await db.from("profiles").select("payout_number,payout_holder").eq("id", playerId).single();
  const { data, error } = await db.from("tx_queue").insert({
    player_id: playerId, kind: "DEPO", method: String(method || "QRIS").toUpperCase(),
    payout_number: prof?.payout_number || "", payout_holder: prof?.payout_holder || "", amount: amt, idempotency_key: idem
  }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, tx_id: data.id });
}
