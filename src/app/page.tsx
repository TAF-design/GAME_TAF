import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminHost } from "@/lib/host";
export default async function RootPage() {
  const h = await headers();
  redirect(isAdminHost(h.get("host")) ? "/admin" : "/play");
}
