import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const hmac = (secret: string, purpose: string, value: string) => createHmac("sha256", secret).update(purpose).update("\0").update(value).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
/** مقایسهٔ ثابت‌زمان دو رشتهٔ هگز هم‌طول. */
export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}
