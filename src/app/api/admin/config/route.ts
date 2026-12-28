import { NextRequest, NextResponse } from "next/server";
import { verifyAdminToken } from "../../../../lib/admin-auth";
import { supabaseAdmin } from "../../../../lib/supabase-admin";

export const dynamic = "force-dynamic";

function isAuthorized(req: NextRequest): boolean {
  const token = req.cookies.get("admin_session")?.value;
  return verifyAdminToken(token);
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [cfgRes, queueRes, playersRes] = await Promise.all([
      supabaseAdmin.from("app_config").select("*").limit(1).maybeSingle(),
      supabaseAdmin.from("queue").select("*").limit(100),
      supabaseAdmin.from("profiles").select("*").limit(200),
    ]);

    const players = playersRes.error ? [] : playersRes.data ?? [];
    const playerMap = new Map(players.map((p: any) => [p.id, p]));

    const queue = (queueRes.error ? [] : queueRes.data ?? []).map((q: any) => {
      const pid = q.player_id ?? q.user_id ?? q.profile_id;
      const prof = pid ? playerMap.get(pid) : null;
      return {
        ...q,
        profiles: q.profiles ?? (prof ? { full_name: prof.full_name } : null),
      };
    });

    const cfgRow: any = cfgRes.error ? {} : cfgRes.data ?? {};
    const config =
      cfgRow && typeof cfgRow.data === "object" && cfgRow.data !== null
        ? { ...cfgRow.data, ...cfgRow }
        : cfgRow;

    return NextResponse.json({ ok: true, config, queue, players });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Payload tidak valid" }, { status: 400 });
    }

    const rowId = body.id ?? "default";
    const cleanPayload: Record<string, any> = { ...body };
    delete cleanPayload.data;

    // Coba simpan ke kolom JSON `data` dulu; jika schema tidak punya kolom `data`, fallback ke upsert langsung
    const withData = {
      id: rowId,
      data: cleanPayload,
      updated_at: new Date().toISOString(),
    };

    const res1 = await supabaseAdmin
      .from("app_config")
      .upsert(withData, { onConflict: "id" })
      .select("*")
      .maybeSingle();

    if (!res1.error) {
      return NextResponse.json({ ok: true, saved: res1.data });
    }

    const res2 = await supabaseAdmin
      .from("app_config")
      .upsert({ id: rowId, ...cleanPayload }, { onConflict: "id" })
      .select("*")
      .maybeSingle();

    if (res2.error) {
      return NextResponse.json(
        { error: res2.error.message, code: res2.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, saved: res2.data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
