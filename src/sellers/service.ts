/** تنها مسیر نوشتن روی فروشنده: نسخه‌دار، با دروازهٔ فعال‌سازی، ممیزی و استثنای فروشگاه خودمان. */
import type { Queryable } from "../db/pool.js";
import { audit, HttpError } from "../iam/service.js";
import { assertSalesGate, assertSettlementGate } from "./activation.js";

type Row = Record<string, any>;
export interface SellerChange {
  name?: string; city?: string; shippingRial?: string; status?: "active" | "suspended";
  subscription?: { state: "none" | "active" | "expired"; startsAt?: string | null; endsAt?: string | null };
  commission?: { mode: "default" } | { mode: "custom"; bp: number };
  deposit?: { enabled: boolean; mode?: "default" | "custom"; bp?: number };
  settlementEnabled?: boolean;
}
export interface SellerState { name: string; city: string; shippingRial: string; status: string; subscription: { state: string; startsAt: string | null; endsAt: string | null }; commissionBp: number | null; depositEnabled: boolean; depositBp: number | null; settlementEnabled: boolean }
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
export const stateOf = (r: Row): SellerState => ({ name: r.name, city: r.city, shippingRial: String(r.shipping_rial), status: r.status, subscription: { state: r.subscription_state, startsAt: iso(r.subscription_starts_at), endsAt: iso(r.subscription_ends_at) }, commissionBp: r.commission_bp, depositEnabled: !!r.deposit_enabled, depositBp: r.deposit_bp, settlementEnabled: !!r.settlement_enabled });
export const SELLER_COLS = "id, slug, name, city, kind, status, commission_bp, deposit_enabled, deposit_bp, subscription_state, subscription_starts_at, subscription_ends_at, shipping_rial, settlement_enabled, onboarding_required, version";

/** نتیجهٔ ترکیب تغییر روی وضعیت فعلی (بدون نوشتن). */
export function project(cur: SellerState, c: SellerChange): SellerState {
  const n: SellerState = { ...cur, subscription: { ...cur.subscription } };
  if (c.name !== undefined) n.name = c.name; if (c.city !== undefined) n.city = c.city; if (c.shippingRial !== undefined) n.shippingRial = c.shippingRial; if (c.status) n.status = c.status;
  if (c.subscription) { n.subscription = { state: c.subscription.state, startsAt: c.subscription.startsAt === undefined ? (c.subscription.state === "active" ? cur.subscription.startsAt : null) : iso(c.subscription.startsAt), endsAt: c.subscription.endsAt === undefined ? (c.subscription.state === "active" ? cur.subscription.endsAt : null) : iso(c.subscription.endsAt) }; }
  if (c.commission) n.commissionBp = c.commission.mode === "default" ? null : c.commission.bp;
  if (c.deposit) { n.depositEnabled = c.deposit.enabled; if (c.deposit.mode === "default") n.depositBp = null; else if (c.deposit.mode === "custom") n.depositBp = c.deposit.bp ?? null; }
  if (c.settlementEnabled !== undefined) n.settlementEnabled = c.settlementEnabled;
  return n;
}
export function validateChange(c: SellerChange) {
  if (c.deposit?.mode === "custom" && c.deposit.bp === undefined) throw new HttpError(400, "validation_error", "درصد اختصاصی بیعانه لازم است.");
  if (c.subscription?.startsAt && c.subscription?.endsAt && +new Date(c.subscription.startsAt) >= +new Date(c.subscription.endsAt)) throw new HttpError(400, "validation_error", "پایان اشتراک باید بعد از شروع آن باشد.");
  if (!Object.keys(c).length) throw new HttpError(400, "validation_error", "چیزی برای تغییر نیست.");
}
export const touchesPlatformFixed = (c: SellerChange) => (c.status !== undefined && c.status !== "active") || c.subscription !== undefined || c.commission !== undefined || c.deposit !== undefined || c.settlementEnabled !== undefined;

export async function applySellerChange(q: Queryable, actor: string, id: string, c: SellerChange, o: { expectedVersion?: number; reason?: string; action: string; requestId?: string; extra?: Record<string, unknown> }) {
  const cur = (await q.query<Row>(`SELECT ${SELLER_COLS} FROM sellers_sellers WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!cur) throw new HttpError(404, "not_found", "پیدا نشد.");
  if (o.expectedVersion !== undefined && o.expectedVersion !== cur.version) throw new HttpError(409, "stale_version", "پروندهٔ فروشنده در این فاصله تغییر کرده؛ صفحه را تازه کن.", { currentVersion: cur.version });
  if (cur.kind === "platform" && touchesPlatformFixed(c)) throw new HttpError(409, "platform_terms_fixed", "وضعیت، اشتراک، کمیسیون، بیعانه و تسویهٔ فروشگاه خود سایت ثابت است.");
  const before = stateOf(cur), after = project(before, c);
  const same = JSON.stringify(before) === JSON.stringify(after);
  if (same) return { changed: false as const, before, after, version: cur.version };
  if (after.status === "active" && before.status !== "active") await assertSalesGate(q, id);
  if (after.settlementEnabled && !before.settlementEnabled) await assertSettlementGate(q, id);
  if (after.settlementEnabled && after.status !== "active") throw new HttpError(409, "settlement_blocked", "تسویه برای فروشندهٔ غیرفعال ممکن نیست.", { reasons: ["seller_not_active"] });
  await q.query("UPDATE sellers_sellers SET name = $2, city = $3, shipping_rial = $4, status = $5, subscription_state = $6, subscription_starts_at = $7, subscription_ends_at = $8, commission_bp = $9, deposit_enabled = $10, deposit_bp = $11, settlement_enabled = $12, version = version + 1 WHERE id = $1",
    [id, after.name, after.city, BigInt(after.shippingRial), after.status, after.subscription.state, after.subscription.startsAt ? new Date(after.subscription.startsAt) : null, after.subscription.endsAt ? new Date(after.subscription.endsAt) : null, after.commissionBp, after.depositEnabled, after.depositBp, after.settlementEnabled]);
  await audit(q, { actor, action: o.action, entity: "seller", entityId: id, before, after: { ...after, ...(o.extra ?? {}) }, reason: o.reason, requestId: o.requestId });
  return { changed: true as const, before, after, version: cur.version + 1 };
}
