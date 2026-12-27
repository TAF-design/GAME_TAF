import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { supabaseAdmin } from "../../../lib/supabase-admin";

function hashPin(pin: string) {
  return crypto.createHash("sha256").update(pin).digest("hex");
}

function generateRefCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode = body?.mode === "login" ? "login" : "register";
    const phoneWa = String(body?.phoneWa || "").trim();
    const fullName = String(body?.fullName || "").trim();
    const pin = String(body?.pin || "").trim();
    const refCodeInput = String(body?.refCode || "").trim().toUpperCase();

    if (!phoneWa) {
      return NextResponse.json(
        { error: "No. WhatsApp wajib diisi" },
        { status: 400 }
      );
    }

    if (mode === "register" && !fullName) {
      return NextResponse.json(
        { error: "Nama lengkap wajib diisi" },
        { status: 400 }
      );
    }

    if (pin.length < 4) {
      return NextResponse.json(
        { error: "PIN minimal 4 digit" },
        { status: 400 }
      );
    }

    const pinHash = hashPin(pin);

    // Cari akun berdasarkan phone_wa
    const { data: existing, error: findError } = await supabaseAdmin
      .from("profiles")
      .select(
        "id, phone_wa, full_name, pin_hash, deposit_balance, ad_reward_balance, coins, ref_code, referred_by"
      )
      .eq("phone_wa", phoneWa)
      .maybeSingle();

    if (findError) {
      return NextResponse.json({ error: findError.message }, { status: 500 });
    }

    if (mode === "login") {
      if (!existing) {
        return NextResponse.json(
          { error: "Akun tidak ditemukan" },
          { status: 404 }
        );
      }
      if (existing.pin_hash !== pinHash) {
        return NextResponse.json({ error: "PIN salah" }, { status: 401 });
      }
      const { pin_hash: _, ...safeProfile } = existing;
      return NextResponse.json({ ok: true, profile: safeProfile });
    }

    // Mode register
    if (existing) {
      return NextResponse.json(
        { error: "No. WhatsApp sudah terdaftar, silakan Login" },
        { status: 409 }
      );
    }

    // Cek kode referral jika diisi
    let referredById: string | null = null;
    if (refCodeInput) {
      const { data: refUser } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("ref_code", refCodeInput)
        .maybeSingle();
      if (refUser) {
        referredById = refUser.id;
      }
    }

    const { data: created, error: insertError } = await supabaseAdmin
      .from("profiles")
      .insert({
        phone_wa: phoneWa,
        full_name: fullName,
        pin_hash: pinHash,
        deposit_balance: 0,
        ad_reward_balance: 0,
        coins: 0,
        ref_code: generateRefCode(),
        referred_by: referredById,
      })
      .select(
        "id, phone_wa, full_name, deposit_balance, ad_reward_balance, coins, ref_code, referred_by"
      )
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, profile: created });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
