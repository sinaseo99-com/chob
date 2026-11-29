/**
 * کمیسیون و بیعانهٔ مؤثر هر فروشنده. تنها منبع این منطق؛ رابط کاربری و مسیرها آن را از اینجا می‌خوانند.
 * - commission_bp = NULL ⇒ پیش‌فرض پلتفرم؛ ۰ ⇒ «کمیسیون صفر اختصاصی» (دو حالت متفاوت).
 * - فروشگاه خودمان (kind=platform) همیشه بدون کمیسیون و بدون اشتراک است.
 * - پیش‌فرض تعیین‌نشده هرگز بی‌صدا صفر فرض نمی‌شود: bp=null و source='default_missing'.
 */
import type { Queryable } from "../db/pool.js";

export interface SellerRow {
  id: string; slug: string; name: string; city: string; kind: "platform" | "third_party"; status: "active" | "suspended";
  commission_bp: number | null; deposit_enabled: boolean; deposit_bp: number | null; subscription_state: string; shipping_rial: bigint;
  version?: number; subscription_starts_at?: Date | string | null; subscription_ends_at?: Date | string | null; settlement_enabled?: boolean | number;
}
export type CommissionBase = "items" | "items_shipping"; export type DepositBase = "total" | "items";
export interface PlatformDefaults { commissionBp: number | null; commissionState: "sample" | "confirmed" | null; depositBp: number | null; depositState: "sample" | "confirmed" | null;
  /** مبنای محاسبه و مدت رزرو: تنظیم‌های «نمونه»‌اند؛ اگر مقداری ثبت نشده باشد پیش‌فرض کد (items / total / ۶۰ دقیقه) با وضعیت sample به‌کار می‌رود. */
  commissionBase: CommissionBase; depositBase: DepositBase; basisState: "sample" | "confirmed" | "invalid"; basisProblems: string[]; holdMinutes: number }
export const DEFAULT_HOLD_MINUTES = 60;

export async function platformDefaults(q: Queryable): Promise<PlatformDefaults> {
  const { rows } = await q.query<{ setting_key: string; value: unknown; state: "sample" | "confirmed" }>(
    "SELECT setting_key, value, state FROM config_effective_values WHERE scope_type = 'platform' AND setting_key IN ('revenue.commission.default_bp','payments.deposit.default_bp','revenue.commission.base','payments.deposit.base','orders.reservation.hold_minutes')");
  const get = (k: string) => { const r = rows.find((x) => x.setting_key === k); if (!r) return { bp: null, state: null }; const v = typeof r.value === "string" ? JSON.parse(r.value) : r.value; return { bp: Number.isInteger(v) ? (v as number) : null, state: r.state }; };
  const c = get("revenue.commission.default_bp"), d = get("payments.deposit.default_bp");
  const raw = (k: string) => { const r = rows.find((x) => x.setting_key === k); if (!r) return undefined; return { v: typeof r.value === "string" ? (() => { try { return JSON.parse(r.value as string); } catch { return r.value; } })() : r.value, state: r.state }; };
  const cb = raw("revenue.commission.base"), db_ = raw("payments.deposit.base"), hm = raw("orders.reservation.hold_minutes");
  const basisProblems: string[] = [];
  const cbOk = cb === undefined || cb.v === "items" || cb.v === "items_shipping", dbOk = db_ === undefined || db_.v === "items" || db_.v === "total";
  if (!cbOk) basisProblems.push("revenue.commission.base"); if (!dbOk) basisProblems.push("payments.deposit.base");
  const commissionBase: CommissionBase = cb?.v === "items_shipping" ? "items_shipping" : "items", depositBase: DepositBase = db_?.v === "items" ? "items" : "total";
  // مقدار نامعتبر هرگز به پیش‌فرض + confirmed تبدیل نمی‌شود: وضعیت invalid و ثبت سفارش مسدود
  const basisState = basisProblems.length ? "invalid" : [cb, db_].every((x) => x?.state === "confirmed") ? "confirmed" : "sample";
  const holdMinutes = typeof hm?.v === "number" && Number.isInteger(hm.v) && hm.v >= 1 && hm.v <= 10080 ? hm.v : DEFAULT_HOLD_MINUTES;
  return { commissionBp: c.bp, commissionState: c.state, depositBp: d.bp, depositState: d.state, commissionBase, depositBase, basisState, basisProblems, holdMinutes };
}

export type CommissionSource = "platform_exempt" | "custom" | "custom_zero" | "default" | "default_missing";
export function effectiveCommission(s: Pick<SellerRow, "kind" | "commission_bp">, d: PlatformDefaults): { bp: number | null; source: CommissionSource } {
  if (s.kind === "platform") return { bp: 0, source: "platform_exempt" };
  if (s.commission_bp !== null) return { bp: s.commission_bp, source: s.commission_bp === 0 ? "custom_zero" : "custom" };
  return d.commissionBp === null ? { bp: null, source: "default_missing" } : { bp: d.commissionBp, source: "default" };
}
export type DepositSource = "disabled" | "custom" | "default" | "default_missing";
export function effectiveDeposit(s: Pick<SellerRow, "kind" | "deposit_enabled" | "deposit_bp">, d: PlatformDefaults): { enabled: boolean; bp: number | null; source: DepositSource } {
  if (s.kind === "platform" || !s.deposit_enabled) return { enabled: false, bp: null, source: "disabled" };
  if (s.deposit_bp !== null) return { enabled: true, bp: s.deposit_bp, source: "custom" };
  return d.depositBp === null ? { enabled: true, bp: null, source: "default_missing" } : { enabled: true, bp: d.depositBp, source: "default" };
}
/** اشتراک مؤثر: «فعال» فقط داخل بازهٔ شروع/پایان؛ بیرون از آن «بدون اشتراک» یا «منقضی». */
export function effectiveSubscription(s: SellerRow, now = Date.now()): string {
  if (s.kind === "platform") return "exempt";
  if (s.subscription_state !== "active") return s.subscription_state;
  if (s.subscription_starts_at && +new Date(s.subscription_starts_at) > now) return "none";
  if (s.subscription_ends_at && +new Date(s.subscription_ends_at) <= now) return "expired";
  return "active";
}
export const termsView = (s: SellerRow, d: PlatformDefaults) => ({ commission: effectiveCommission(s, d), deposit: effectiveDeposit(s, d), subscription: effectiveSubscription(s) });
