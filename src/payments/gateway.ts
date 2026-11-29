/** رابط درگاه پرداخت قابل‌جایگزینی. فقط آداپتر sandbox پیاده شده؛ هیچ وجه واقعی جابه‌جا نمی‌شود (ADR-031). */
import { randomBytes } from "node:crypto";
import type { Queryable } from "../db/pool.js";
import { HttpError } from "../iam/service.js";
import type { AppConfig } from "../shared/config.js";

export type VerifyState = "paid" | "failed" | "pending" | "unknown";
export interface VerifyResult { state: VerifyState; ref?: string; amount?: bigint }
export interface PaymentGateway {
  name: string;
  newAuthority(): string;
  redirectUrl(authority: string): string;
  verify(q: Queryable, authority: string, amount: bigint): Promise<VerifyResult>;
}

/** تصمیم کاربر روی صفحهٔ sandbox در pay_sandbox_decisions ذخیره می‌شود؛ verify همان را برمی‌گرداند. «timeout» = نتیجهٔ نامعلوم. */
export const sandboxGateway: PaymentGateway = {
  name: "sandbox",
  newAuthority: () => "SBX" + randomBytes(14).toString("hex"),
  redirectUrl: (a) => `/pay/sandbox?authority=${a}`,
  async verify(q, authority, amount) {
    const d = (await q.query<{ outcome: string }>("SELECT outcome FROM pay_sandbox_decisions WHERE authority = $1", [authority])).rows[0];
    if (!d) return { state: "pending" };
    if (d.outcome === "success") return { state: "paid", ref: "SBX-REF-" + authority.slice(3, 11).toUpperCase(), amount };
    if (d.outcome === "failed") return { state: "failed" };
    return { state: "unknown" };
  },
};

export function gatewayFor(cfg: Pick<AppConfig, "PAYMENT_ADAPTER">): PaymentGateway {
  if (cfg.PAYMENT_ADAPTER === "sandbox") return sandboxGateway;
  throw new HttpError(503, "payment_adapter_unavailable", "درگاه پرداخت تنظیم نشده است.");
}
