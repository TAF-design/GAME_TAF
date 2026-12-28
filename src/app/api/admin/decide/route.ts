import { NextRequest, NextResponse } from "next/server";
import { verifyAdminToken } from "../../../../lib/admin-auth";
import { supabaseAdmin } from "../../../../lib/supabase-admin";

export const dynamic = "force-dynamic";

function isAuthorized(req: NextRequest): boolean {
  const token = req.cookies.get("admin_session")?.value;
  return verifyAdminToken(token);
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const requestId = String(body?.requestId || body?.txId || "").trim();
    const rawDecision = String(body?.decision || body?.action || "").toLowerCase();
    const isApprove = rawDecision === "approved" || rawDecision === "approve";
    const status = isApprove ? "APPROVED" : "REJECTED";
    const note = typeof body?.note === "string" ? body.note.trim() : "";

    if (!requestId) {
      return NextResponse.json({ error: "requestId wajib diisi" }, { status: 400 });
    }

    // Cari baris di tabel queue berdasarkan id atau request_id
    let { data: existing, error: findErr } = await supabaseAdmin
      .from("queue")
      .select("*")
      .eq("id", requestId)
      .maybeSingle();

    if (!existing && !findErr) {
      const byReq = await supabaseAdmin
        .from("queue")
        .select("*")
        .eq("request_id", requestId)
        .maybeSingle();
      existing = byReq.data;
      findErr = byReq.error;
    }

    if (findErr) {
      return NextResponse.json({ error: findErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json({ error: "Antrean tidak ditemukan di queue" }, { status: 404 });
    }

    const prevStatus = String(existing.status || "").toUpperCase();
    const updatePayload: Record<string, any> = {
      status,
      decided_at: new Date().toISOString(),
    };
    if (note) updatePayload.note = note;

    const { data: updated, error: updErr } = await supabaseAdmin
      .from("queue")
      .update(updatePayload)
      .eq("id", existing.id)
      .select("*")
      .single();

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    // Jika baru di-ACC dari PENDING dan jenisnya DEPO, tambahkan deposit_balance ke profiles
    const kind = String(existing.kind || "").toUpperCase();
    const playerId = existing.player_id ?? existing.user_id ?? existing.profile_id;
    const amount = Number(existing.amount || 0);

    if (isApprove && prevStatus === "PENDING" && kind === "DEPO" && playerId && amount > 0) {
      const { data: prof } = await supabaseAdmin
        .from("profiles")
        .select("id, deposit_balance")
        .eq("id", playerId)
        .maybeSingle();

      if (prof) {
        const nextDeposit = Number(prof.deposit_balance || 0) + amount;
        await supabaseAdmin
          .from("profiles")
          .update({ deposit_balance: nextDeposit })
          .eq("id", playerId);
      }
    }

    return NextResponse.json({ ok: true, data: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
