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
        ? { ...cfgRow.data, id: cfgRow.id, updated_at: cfgRow.updated_at }
        : cfgRow;

    return NextResponse.json(
      { ok: true, config, queue, players },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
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
    const incomingData =
      body.data && typeof body.data === "object" ? body.data : body;

    const nextData: Record<string, any> = { ...incomingData };
    delete nextData.id;
    delete nextData.data;
    delete nextData.updated_at;

    const { data: currentRow } = await supabaseAdmin
      .from("app_config")
      .select("id, data")
      .eq("id", rowId)
      .maybeSingle();

    const existingData =
      currentRow?.data && typeof currentRow.data === "object" ? currentRow.data : {};

    const mergedData = {
      ...existingData,
      ...nextData,
    };

    const { data: saved, error } = await supabaseAdmin
      .from("app_config")
      .upsert(
        {
          id: rowId,
          data: mergedData,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      )
      .select("*")
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, saved });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
