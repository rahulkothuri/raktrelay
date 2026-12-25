import { createHmac, timingSafeEqual } from "node:crypto";

/** The website and the alert engine share one secret. Each call is signed and expires after five minutes. */
export function sign(secret: string, body: string, at: string) {
  return createHmac("sha256", secret).update(`${at}\n${body}`).digest("hex");
}
export function verify(secret: string, body: string, at: string | undefined, sig: string | undefined, now = Date.now()) {
  if (!secret || !at || !sig || !/^[0-9a-f]{64}$/.test(sig)) return false;
  const age = Math.abs(now - Number(at));
  if (!(age < 5 * 60_000)) return false;
  return timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(sign(secret, body, at), "hex"));
}
