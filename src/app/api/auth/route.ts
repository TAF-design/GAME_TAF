import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
const hashPin = (pin: string) => crypto.createHash("sha256").update(pin).digest("hex");
export async function POST(req: NextRequest) {
  const { mode, phoneWa, fullName, pin, refCode } = await req.json();
  const cleanPhone = String(phoneWa || "").replace(/\D/g, "");
  if (cleanPhone.length < 7 || String(pin || "").length < 4) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  const db = getSupabaseAdmin();
  const pinHash = hashPin(String(pin));
  if (mode === "register") {
    let inviterId: string | null = null;
    if (refCode) {
      const { data: inv } = await db.from("profiles").select("id").eq("ref_code", String(refCode).trim()).maybeSingle();
      if (inv) inviterId = inv.id;
    }
    const newRef = "AR-" + crypto.randomBytes(3).toString("hex").toUpperCase();
    const { data, error } = await db.from("profiles").insert({
      phone_wa: cleanPhone, full_name: String(fullName || "Pemain").trim() || "Pemain",
      pin_hash: pinHash, ref_code: newRef, referred_by: inviterId
    }).select("id, phone_wa, full_name, ref_code").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, profile: data });
  }
  const { data: prof } = await db.from("profiles").select("*").eq("phone_wa", cleanPhone).maybeSingle();
  if (!prof || prof.pin_hash !== pinHash) return NextResponse.json({ error: "INVALID_CREDENTIALS" }, { status: 401 });
  return NextResponse.json({ ok: true, profile: { id: prof.id, phone_wa: prof.phone_wa, full_name: prof.full_name, ref_code: prof.ref_code } });
}
