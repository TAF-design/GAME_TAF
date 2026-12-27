import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function GET(req: NextRequest) {
  try {
    const playerId =
      req.nextUrl.searchParams.get("playerId")?.trim() ||
      req.nextUrl.searchParams.get("userId")?.trim() ||
      "";

    if (!playerId) {
      return NextResponse.json({ error: "playerId wajib diisi" }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("id, payout_method, payout_number, payout_holder, payout_locked")
      .eq("id", playerId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      account: data
        ? {
            method: data.payout_method || "SHOPEEPAY",
            number: data.payout_number || "",
            holder: data.payout_holder || "",
            locked: Boolean(data.payout_locked),
          }
        : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const playerId = String(body?.playerId || body?.userId || "").trim();
    const method = String(
      body?.method || body?.provider || body?.payout_method || "SHOPEEPAY"
    )
      .trim()
      .toUpperCase();
    const number = String(
      body?.number || body?.accountNumber || body?.payout_number || ""
    ).trim();
    const holder = String(
      body?.holder || body?.accountName || body?.payout_holder || ""
    ).trim();

    if (!playerId) {
      return NextResponse.json({ error: "Sesi pemain tidak valid" }, { status: 400 });
    }
    if (!method || !number || !holder) {
      return NextResponse.json({ error: "Data rekening tidak lengkap" }, { status: 400 });
    }

    const { data: existing, error: checkErr } = await supabaseAdmin
      .from("profiles")
      .select("id, payout_locked")
      .eq("id", playerId)
      .maybeSingle();

    if (checkErr) {
      return NextResponse.json({ error: checkErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json({ error: "Profil tidak ditemukan" }, { status: 404 });
    }
    if (existing.payout_locked) {
      return NextResponse.json(
        { error: "Rekening penarikan sudah terkunci" },
        { status: 403 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("profiles")
      .update({
        payout_method: method,
        payout_number: number,
        payout_holder: holder,
      })
      .eq("id", playerId)
      .select("id, payout_method, payout_number, payout_holder, payout_locked")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, account: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
