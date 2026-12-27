import { NextRequest, NextResponse } from "next/server";
import { verifyAdminToken } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  if (!verifyAdminToken(req.cookies.get("gp_admin_session")?.value)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const { txId, decision, note } = await req.json();
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc("admin_decide_tx_rpc", {
    p_tx_id: txId, p_decision: decision === "APPROVED" ? "APPROVED" : "REJECTED", p_note: String(note || "")
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
