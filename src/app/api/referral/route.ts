import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function GET(req: NextRequest) {
  try {
    const playerId =
      req.nextUrl.searchParams.get("playerId")?.trim() ||
      req.nextUrl.searchParams.get("userId")?.trim() ||
      "";

    if (!playerId) {
      return NextResponse.json({
        ok: true,
        summary: { t1_count: 0, t2_count: 0 },
      });
    }

    const { data: me } = await supabaseAdmin
      .from("profiles")
      .select("id, ref_code")
      .eq("id", playerId)
      .maybeSingle();

    if (!me?.ref_code) {
      return NextResponse.json({
        ok: true,
        summary: { t1_count: 0, t2_count: 0 },
      });
    }

    const { data: t1Rows } = await supabaseAdmin
      .from("profiles")
      .select("id, ref_code")
      .eq("referred_by", me.ref_code);

    const t1List = t1Rows || [];
    const t1Codes = t1List.map((r) => r.ref_code).filter(Boolean);

    let t2Count = 0;
    if (t1Codes.length > 0) {
      const { count } = await supabaseAdmin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .in("referred_by", t1Codes);
      t2Count = count || 0;
    }

    return NextResponse.json({
      ok: true,
      summary: { t1_count: t1List.length, t2_count: t2Count },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
