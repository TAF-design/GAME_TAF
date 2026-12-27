import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function GET(req: NextRequest) {
  try {
    const userId = req.nextUrl.searchParams.get("userId")?.trim();

    const { data: config } = await supabaseAdmin
      .from("app_config")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (!userId) {
      return NextResponse.json({ ok: true, config: config ?? {}, user: null });
    }

    const { data: user, error } = await supabaseAdmin
      .from("users")
      .select("id, username, balance")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, config: config ?? {}, user: user ?? null });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
