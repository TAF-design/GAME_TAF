import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const userId = String(body?.userId || "").trim();
    if (!userId) {
      return NextResponse.json({ error: "userId wajib diisi" }, { status: 400 });
    }

    const { data: user, error: userErr } = await supabaseAdmin
      .from("users")
      .select("id, balance")
      .eq("id", userId)
      .single();

    if (userErr || !user) {
      return NextResponse.json({ error: "User tidak ditemukan" }, { status: 404 });
    }

    const reward = 100;
    const nextBalance = Number(user.balance || 0) + reward;

    const { error: updErr } = await supabaseAdmin
      .from("users")
      .update({ balance: nextBalance })
      .eq("id", userId);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, reward, balance: nextBalance });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
