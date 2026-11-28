import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { AppConfig } from "../shared/config.js";
import { isDevLike } from "../shared/config.js";
import { HttpError } from "../iam/service.js";

/** مهر AES-256-GCM برای بخش‌های حساس (هویت/بانک). کلید فقط از محیط سرور؛ در dev/test کلید ثابت غیرمحرمانه (داده‌ٔ واقعی نباید آنجا وارد شود). */
const keyOf = (cfg: AppConfig): Buffer => {
  if (cfg.PII_KEY) return Buffer.from(cfg.PII_KEY, "hex");
  if (isDevLike(cfg)) return createHash("sha256").update("khanehara-dev-only-pii-key").digest();
  throw new HttpError(503, "pii_key_missing", "کلید محافظت دادهٔ حساس تنظیم نشده است.");
};
export const seal = (cfg: AppConfig, v: unknown): string => {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", keyOf(cfg), iv); const ct = Buffer.concat([c.update(JSON.stringify(v), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
};
export const unseal = (cfg: AppConfig, s: string): Record<string, unknown> => {
  const [v, iv, tag, ct] = s.split(":"); if (v !== "v1" || !iv || !tag || !ct) throw new HttpError(500, "seal_corrupt", "داده قابل خواندن نیست.");
  const d = createDecipheriv("aes-256-gcm", keyOf(cfg), Buffer.from(iv, "base64")); d.setAuthTag(Buffer.from(tag, "base64"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8"));
};
