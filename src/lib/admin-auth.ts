import crypto from "crypto";
export function createAdminToken(): string {
  const secret = process.env.ADMIN_SESSION_SECRET || "dev-secret";
  const exp = Date.now() + 1000 * 60 * 60 * 12;
  const sig = crypto.createHmac("sha256", secret).update(String(exp)).digest("hex");
  return `${exp}.${sig}`;
}
export function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const [expStr, sig] = token.split(".");
  if (!expStr || !sig || Number(expStr) < Date.now()) return false;
  const secret = process.env.ADMIN_SESSION_SECRET || "dev-secret";
  const expected = crypto.createHmac("sha256", secret).update(expStr).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}
