import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function GET(req: NextRequest) {
  const playerId = req.nextUrl.searchParams.get("playerId");
  const db = getSupabaseAdmin();
  const { data: config } = await db.from("site_config").select("*").eq("id", 1).single();
  if (!playerId) return NextResponse.json({ config, profile: null, queue: [] });
  const [{ data: profile }, { data: queue }] = await Promise.all([
    db.from("profiles").select("*").eq("id", playerId).maybeSingle(),
    db.from("tx_queue").select("*").eq("player_id", playerId).order("created_at", { ascending: false }).limit(30)
  ]);
  return NextResponse.json({ config, profile, queue: queue || [] });
}
