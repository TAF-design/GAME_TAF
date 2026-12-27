import { NextRequest, NextResponse } from "next/server";
import { verifyAdminToken } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
export async function POST(req: NextRequest) {
  if (!verifyAdminToken(req.cookies.get("gp_admin_session")?.value)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const form = await req.formData();
  const db = getSupabaseAdmin();
  let qrisUrl = String(form.get("qris_image_url") || "");
  const file = form.get("qr_file") as File | null;
  if (file && file.size > 0) {
    const buf = Buffer.from(await file.arrayBuffer());
    const path = `qris-${Date.now()}.png`;
    const up = await db.storage.from("qris-assets").upload(path, buf, { contentType: file.type || "image/png", upsert: true });
    if (up.error) return NextResponse.json({ error: up.error.message }, { status: 400 });
    qrisUrl = db.storage.from("qris-assets").getPublicUrl(path).data.publicUrl;
  }
  const { error } = await db.from("site_config").update({
    qris_image_url: qrisUrl, rek_dana: String(form.get("rek_dana") || ""),
    rek_ovo: String(form.get("rek_ovo") || ""), rek_bca: String(form.get("rek_bca") || ""),
    rek_shopeepay: String(form.get("rek_shopeepay") || "")
  }).eq("id", 1);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, qris_image_url: qrisUrl });
}
