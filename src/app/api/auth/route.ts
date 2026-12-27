import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode = body?.mode === "login" ? "login" : "register";
    const phoneWa = String(body?.phoneWa || body?.username || "").trim();
    const fullName = String(body?.fullName || "").trim();
    const pin = String(body?.pin || "").trim();
    const refCode = String(body?.refCode || "").trim();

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

    // Sesuaikan kolom tabel di Supabase kamu (mis. profiles / users)
    const { data: existing, error: findError } = await supabaseAdmin
      .from("users")
      .select("id, username, balance")
      .eq("username", phoneWa)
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
      return NextResponse.json({ ok: true, profile: existing });
    }

    if (existing) {
      return NextResponse.json(
        { error: "Akun sudah terdaftar, silakan Login" },
        { status: 409 }
      );
    }

    const { data: created, error: insertError } = await supabaseAdmin
      .from("users")
      .insert({
        username: phoneWa,
        balance: 0,
      })
      .select("id, username, balance")
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, profile: created, refCode });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
