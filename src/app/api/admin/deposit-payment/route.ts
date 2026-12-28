import { NextRequest, NextResponse } from "next/server";
import { verifyAdminToken } from "../../../../lib/admin-auth";
import { supabaseAdmin } from "../../../../lib/supabase-admin";

export const dynamic = "force-dynamic";

function isAuthorized(req: NextRequest): boolean {
  const token = req.cookies.get("admin_session")?.value;
  return verifyAdminToken(token);
}

const BUCKETS = ["qris-assets", "qris", "payments", "public", "assets"];

async function uploadQris(file: File): Promise<{ url?: string; error?: string }> {
  const ext = (file.name.split(".").pop() || "jpg")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const path = `qris-${Date.now()}.${ext || "jpg"}`;
  const buf = Buffer.from(await file.arrayBuffer());

  let lastErr = "Bucket tidak ditemukan";
  for (const bucket of BUCKETS) {
    const { error } = await supabaseAdmin.storage.from(bucket).upload(path, buf, {
      contentType: file.type || "image/jpeg",
      upsert: true,
    });
    if (!error) {
      const { data } = supabaseAdmin.storage.from(bucket).getPublicUrl(path);
      return { url: data?.publicUrl };
    }
    lastErr = `${bucket}: ${error.message}`;
  }
  return { error: lastErr };
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const ct = req.headers.get("content-type") || "";
    let qrisUrl = "";
    const fields: Record<string, string> = {};

    if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      const file =
        fd.get("qr_file") || fd.get("qris") || fd.get("file") || fd.get("qris_file");

      if (file && typeof file === "object" && "arrayBuffer" in file) {
        const up = await uploadQris(file as File);
        if (up.error || !up.url) {
          return NextResponse.json(
            { error: `Gagal upload QRIS: ${up.error}` },
            { status: 500 }
          );
        }
        qrisUrl = up.url;
      }

      for (const [k, v] of fd.entries()) {
        if (
          typeof v === "string" &&
          !["qr_file", "qris", "file", "qris_file"].includes(k)
        ) {
          fields[k] = v;
        }
      }
    } else {
      const body = await req.json().catch(() => ({}));
      if (body?.payment && typeof body.payment === "object") {
        for (const [k, v] of Object.entries(body.payment)) {
          if (typeof v === "string") fields[k] = v;
        }
      }
      if (typeof body?.qris_url === "string") qrisUrl = body.qris_url;
      if (typeof body?.qris_image_url === "string") qrisUrl = body.qris_image_url;
    }

    const { data: current } = await supabaseAdmin
      .from("app_config")
      .select("id, data")
      .eq("id", "default")
      .maybeSingle();

    const existingData =
      current?.data && typeof current.data === "object" ? current.data : {};

    const finalQris =
      qrisUrl ||
      fields.qris_image_url ||
      existingData.qris_image_url ||
      existingData.payment?.qris_image_url ||
      "";

    const nextPayment = {
      ...(existingData.payment || {}),
      ...fields,
      ...(finalQris ? { qris_url: finalQris, qris_image_url: finalQris } : {}),
    };

    const { data: saved, error } = await supabaseAdmin
      .from("app_config")
      .upsert(
        {
          id: "default",
          data: {
            ...existingData,
            ...fields,
            payment: nextPayment,
            ...(finalQris ? { qris_url: finalQris, qris_image_url: finalQris } : {}),
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, qris_url: finalQris, data: saved });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menyimpan QRIS/rekening";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
