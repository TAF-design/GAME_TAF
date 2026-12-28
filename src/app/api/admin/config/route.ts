import { NextRequest, NextResponse } from "next/server";
import { verifyAdminToken } from "../../../../lib/admin-auth";
import { supabaseAdmin } from "../../../../lib/supabase-admin";

export const dynamic = "force-dynamic";

function isAuthorized(req: NextRequest): boolean {
  const token = req.cookies.get("admin_session")?.value;
  return verifyAdminToken(token);
}

async function fetchQueueRows() {
  const candidates = [
    { table: "transactions", orderCol: "created_at" },
    { table: "tx_queue", orderCol: "created_at" },
    { table: "queue", orderCol: "created_at" },
  ];

  for (const { table, orderCol } of candidates) {
    const res = await supabaseAdmin
      .from(table)
      .select("*")
      .order(orderCol, { ascending: false })
      .limit(100);
    if (!res.error) return res.data ?? [];
    if (res.error.code !== "42P01" && res.error.code !== "PGRST205") {
      return [];
    }
  }
  return [];
}

async function fetchPlayerRows() {
  const candidates = [
    { table: "profiles", orderCol: "created_at" },
    { table: "players", orderCol: "created_at" },
  ];

  for (const { table, orderCol } of candidates) {
    const res = await supabaseAdmin
      .from(table)
      .select("*")
      .order(orderCol, { ascending: false })
      .limit(200);
    if (!res.error) return res.data ?? [];
    if (res.error.code !== "42P01" && res.error.code !== "PGRST205") {
      return [];
    }
  }
  return [];
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("app_config")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (error && error.code !== "42P01" && error.code !== "PGRST205") {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 }
      );
    }

    const [queue, players] = await Promise.all([
      fetchQueueRows(),
      fetchPlayerRows(),
    ]);

    const configRow = data ?? {};
    const mergedConfig =
      configRow && typeof configRow.data === "object" && configRow.data !== null
        ? { ...configRow.data, ...configRow }
        : configRow;

    return NextResponse.json({
      ok: true,
      config: mergedConfig,
      queue,
      players,
      missingTable: error?.code === "42P01" || error?.code === "PGRST205",
    });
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

    const payload = {
      id: body.id ?? "default",
      data: body.data ?? body,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabaseAdmin
      .from("app_config")
      .upsert(payload, { onConflict: "id" });

    if (error) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
