import { NextRequest, NextResponse } from "next/server";
import { createAdminToken } from "../../../../lib/admin-auth";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawInput = body?.password ?? body?.key ?? "";
    const password = String(rawInput).trim();
    const expectedPassword = String(process.env.ADMIN_PORTAL_KEY || "").trim();

    if (!expectedPassword || password !== expectedPassword) {
      return NextResponse.json({ error: "Kredensial tidak valid" }, { status: 401 });
    }

    const token = createAdminToken();
    const res = NextResponse.json({ ok: true });

    res.cookies.set("admin_session", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 12,
    });

    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

