export function isAdminHost(hostHeader: string | null): boolean {
  const h = (hostHeader || "").toLowerCase().split(":")[0];
  return h.startsWith("admin.") || h.includes("-admin.");
}
