import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const userId = String(body?.userId || "").trim();
    const amount = Number(body?.amount);

    if (!userId || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "Jumlah konversi tidak valid" }, { status: 400 });
    }

    const { data: user, error: userErr } = await supabaseAdmin
      .from("users")
      .select("id, balance")
      .eq("id", userId)
      .single();

    if (userErr || !user) {
      return NextResponse.json({ error: "User tidak ditemukan" }, { status: 404 });
    }

    const currentBalance = Number(user.balance || 0);
    if (currentBalance < amount) {
      return NextResponse.json({ error: "Saldo tidak mencukupi" }, { status: 400 });
    }

    const nextBalance = currentBalance - amount;
    const { error: updErr } = await supabaseAdmin
      .from("users")
      .update({ balance: nextBalance })
      .eq("id", userId);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, converted: amount, balance: nextBalance });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
