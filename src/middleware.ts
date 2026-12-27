import { NextRequest, NextResponse } from "next/server";
import { isAdminHost } from "./lib/host";

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const adminDomain = isAdminHost(req.headers.get("host"));

  if (adminDomain && pathname === "/") {
    return NextResponse.redirect(new URL("/admin", req.url));
  }

  if (adminDomain && pathname.startsWith("/play")) {
    return NextResponse.redirect(new URL("/admin", req.url));
  }

  if (!adminDomain && pathname.startsWith("/admin") && !pathname.startsWith("/api/admin")) {
    return NextResponse.redirect(new URL("/play", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
