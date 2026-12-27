import crypto from "crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "aurelia_admin_session";

function getSecret() {
  return process.env.ADMIN_SESSION_SECRET || "dev-secret-change-me";
}

export function verifyPortalKey(key?: string | null) {
  const expected = process.env.ADMIN_PORTAL_KEY;
  if (!expected || !key) return false;
  return key === expected;
}

export function signAdminToken(payload: string) {
  const sig = crypto.createHmac("sha256", getSecret()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export async function isAdminAuthenticated() {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token || !token.includes(".")) return false;
  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", getSecret()).update(payload).digest("hex");
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}
