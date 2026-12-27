import { headers } from "next/headers";

export type PortalMode = "play" | "admin";

export async function getPortalMode(): Promise<PortalMode> {
  const hdrs = await headers();
  const host = (hdrs.get("x-forwarded-host") || hdrs.get("host") || "").toLowerCase();
  if (host.startsWith("admin.")) {
    return "admin";
  }
  return "play";
}
