import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const username = String(body?.username || "").trim();
    if (!username) {
      return NextResponse.json({ error: "username wajib diisi" }, { status: 400 });
    }

    const { data: existing } = await supabaseAdmin
      .from("users")
      .select("id, username, balance")
      .eq("username", username)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ ok: true, user: existing });
    }

    const { data: created, error } = await supabaseAdmin
      .from("users")
      .insert({ username, balance: 0 })
      .select("id, username, balance")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, user: created });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
