import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function GET(req: NextRequest) {
  try {
    const playerId =
      req.nextUrl.searchParams.get("playerId")?.trim() ||
      req.nextUrl.searchParams.get("userId")?.trim() ||
      "";

    let query = supabaseAdmin
      .from("queue")
      .select("id, player_id, kind, method, amount, wd_source, status, created_at")
      .order("created_at", { ascending: false })
      .limit(50);

    if (playerId) {
      query = query.eq("player_id", playerId);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, queue: data ?? [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const playerId = String(body?.playerId || body?.userId || "").trim();
    const kind = String(body?.kind || "DEPO").trim().toUpperCase();
    const method = String(body?.method || "QRIS").trim().toUpperCase();
    const amount = Math.floor(Number(body?.amount));
    const idempotencyKey = String(body?.idempotencyKey || "").trim();

    if (!playerId) {
      return NextResponse.json({ error: "Sesi pemain tidak valid" }, { status: 400 });
    }
    if (kind !== "DEPO" && kind !== "WD") {
      return NextResponse.json({ error: "Jenis antrean tidak valid" }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "Nominal tidak valid" }, { status: 400 });
    }

    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("id, deposit_balance, ad_reward_balance, payout_number")
      .eq("id", playerId)
      .maybeSingle();

    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 500 });
    }
    if (!profile) {
      return NextResponse.json({ error: "Profil tidak ditemukan" }, { status: 404 });
    }

    let wdSource: string | null = null;

    if (kind === "DEPO") {
      if (amount < 20000) {
        return NextResponse.json({ error: "Minimal deposit Rp 20.000" }, { status: 400 });
      }
    } else {
      if (amount < 50000) {
        return NextResponse.json({ error: "Minimal WD Rp 50.000" }, { status: 400 });
      }
      if (!String(profile.payout_number || "").trim()) {
        return NextResponse.json(
          { error: "Atur rekening penarikan di tab Profil dulu" },
          { status: 400 }
        );
      }

      const adBal = Math.max(0, Math.floor(Number(profile.ad_reward_balance) || 0));
      const depBal = Math.max(0, Math.floor(Number(profile.deposit_balance) || 0));

      if (adBal >= amount) {
        wdSource = "AD_REWARD";
        const { error: updErr } = await supabaseAdmin
          .from("profiles")
          .update({ ad_reward_balance: adBal - amount })
          .eq("id", playerId)
          .eq("ad_reward_balance", adBal);
        if (updErr) {
          return NextResponse.json({ error: updErr.message }, { status: 500 });
        }
      } else if (depBal >= amount) {
        wdSource = "DEPOSIT";
        const { error: updErr } = await supabaseAdmin
          .from("profiles")
          .update({ deposit_balance: depBal - amount })
          .eq("id", playerId)
          .eq("deposit_balance", depBal);
        if (updErr) {
          return NextResponse.json({ error: updErr.message }, { status: 500 });
        }
      } else {
        return NextResponse.json(
          { error: "Saldo tidak mencukupi untuk WD" },
          { status: 400 }
        );
      }
    }

    const { data, error } = await supabaseAdmin
      .from("queue")
      .insert({
        player_id: playerId,
        kind,
        method,
        amount,
        wd_source: wdSource,
        status: "PENDING",
        idempotency_key: idempotencyKey || null,
      })
      .select("id, player_id, kind, method, amount, wd_source, status, created_at")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, item: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
