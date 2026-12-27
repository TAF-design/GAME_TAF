import { headers } from "next/headers";

export type PortalMode = "play" | "admin";

export function isAdminHost(host: string | null | undefined): boolean {
  const normalized = (host || "").toLowerCase().split(":")[0].trim();
  if (!normalized) {
    return process.env.NEXT_PUBLIC_PORTAL_MODE === "admin";
  }

  return (
    normalized.startsWith("admin.") ||
    normalized.includes("game-taf-panel-admin")
  );
}

export async function getPortalMode(): Promise<PortalMode> {
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  return isAdminHost(host) ? "admin" : "play";
}
