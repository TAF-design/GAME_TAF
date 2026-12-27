import crypto from "crypto";

const DEFAULT_SECRET = "dev-secret";
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12;

export function createAdminToken(): string {
  const secret = process.env.ADMIN_SESSION_SECRET || DEFAULT_SECRET;
  const exp = Date.now() + TOKEN_TTL_MS;
  const sig = crypto
    .createHmac("sha256", secret)
    .update(String(exp))
    .digest("hex");
  return `${exp}.${sig}`;
}

export function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const [expStr, sig] = token.split(".");
  if (!expStr || !sig) return false;

  const expNum = Number(expStr);
  if (!Number.isFinite(expNum) || expNum < Date.now()) return false;

  const secret = process.env.ADMIN_SESSION_SECRET || DEFAULT_SECRET;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(expStr)
    .digest("hex");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}
