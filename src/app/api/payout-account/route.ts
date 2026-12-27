import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  const { playerId, method, number, holder } = await req.json();
  const db = getSupabaseAdmin();
  const { data: prof } = await db.from("profiles").select("payout_locked").eq("id", playerId).single();
  if (prof?.payout_locked) return NextResponse.json({ error: "PAYOUT_LOCKED_AFTER_WD" }, { status: 403 });
  const { error } = await db.from("profiles").update({
    payout_method: String(method || "SHOPEEPAY").toUpperCase(),
    payout_number: String(number || "").trim(),
    payout_holder: String(holder || "").trim()
  }).eq("id", playerId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
