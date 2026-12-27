import { redirect } from "next/navigation";
import { getPortalMode } from "../lib/host";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const mode = await getPortalMode();
  if (mode === "admin") {
    redirect("/admin");
  }
  redirect("/play");
}
