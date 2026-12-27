import { NextRequest, NextResponse } from "next/server";
import { createAdminToken } from "@/lib/admin-auth";
export async function POST(req: NextRequest) {
  const { key } = await req.json();
  if (!process.env.ADMIN_PORTAL_KEY || key !== process.env.ADMIN_PORTAL_KEY) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set("gp_admin_session", createAdminToken(), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
  return res;
}
