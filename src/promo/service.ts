/**
 * کوپن سروری (ADR-032). قفل ردیف کوپن هنگام ثبت سفارش ⇒ سقف کل/هر کاربر زیر رقابت هم‌زمان نقض نمی‌شود.
 * کد کوپن فقط در سرور ارزیابی می‌شود؛ مبلغ تخفیف هرگز از کلاینت نمی‌آید. تخفیف با تقسیم نسبی روی مرسوله‌های مشمول، با باقی‌مانده تعیین‌شده.
 * funded_by=seller: تخفیف از سهم فروشنده؛ funded_by=platform: از کمیسیون همان مرسوله (سقف = کمیسیون) تا سهم فروشنده کم نشود.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isDuplicateKey, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";

const BP = 10000n;
const s = (v: unknown) => String(v);
export const norm = (c: string) => c.trim().toUpperCase();
const RIAL = z.union([z.string().regex(/^[1-9]\d{0,17}$/), z.number().int().positive().max(Number.MAX_SAFE_INTEGER)]).transform((v) => BigInt(v));
const DATE = z.string().datetime().transform((v) => new Date(v));
export const CouponIn = z.object({
  code: z.string().trim().transform(norm).pipe(z.string().regex(/^[A-Z0-9_-]{3,30}$/)), title: z.string().trim().min(2).max(120),
  kind: z.enum(["percent", "fixed"]), value: RIAL, maxDiscount: RIAL.optional(), minSubtotal: RIAL.optional(),
  scope: z.enum(["platform", "seller"]).default("seller"), sellerId: z.string().uuid().optional(), fundedBy: z.enum(["seller", "platform"]).optional(),
  usageLimit: z.number().int().min(1).max(10_000_000).optional(), perUserLimit: z.number().int().min(1).max(1000).default(1), startsAt: DATE.optional(), endsAt: DATE.optional(),
}).strict();

const dto = (c: any) => ({ id: c.id, code: c.code, title: c.title, kind: c.kind, value: s(c.value), maxDiscount: c.max_discount_rial === null ? null : s(c.max_discount_rial), minSubtotal: s(c.min_subtotal_rial), scope: c.scope, sellerId: c.seller_id, fundedBy: c.funded_by, usageLimit: c.usage_limit, perUserLimit: c.per_user_limit, used: c.used_count, startsAt: c.starts_at, endsAt: c.ends_at, active: !!c.active });

export async function createCoupon(pool: Pool, p: Principal, body: unknown, requestId?: string) {
  const b = CouponIn.parse(body);
  if (b.kind === "percent" && b.value > BP) throw new HttpError(400, "validation_error", "درصد کوپن از ۱۰۰٪ بیشتر است.");
  let scope = b.scope, sellerId = b.sellerId ?? null, funded = b.fundedBy;
  if (!p.isAdmin) {
    if (!p.sellerIds.length) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
    // فروشنده فقط برای فروشگاه خودش و از سهم خودش کوپن می‌سازد
    sellerId = sellerId ?? (p.sellerIds.length === 1 ? p.sellerIds[0]! : null);
    if (!sellerId || !p.sellerIds.includes(sellerId)) throw new HttpError(404, "not_found", "فروشنده پیدا نشد.");
    scope = "seller"; funded = "seller";
  }
  if (scope === "platform") { sellerId = null; funded = "platform"; }
  else { if (!sellerId) throw new HttpError(400, "validation_error", "برای کوپن فروشنده، شناسهٔ فروشنده لازم است."); funded ??= "seller"; }
  if (b.startsAt && b.endsAt && b.endsAt <= b.startsAt) throw new HttpError(400, "validation_error", "پایان باید بعد از شروع باشد.");
  const id = randomUUID();
  try {
    await pool.query("INSERT INTO promo_coupons(id, code, title, kind, value, max_discount_rial, min_subtotal_rial, scope, seller_id, funded_by, usage_limit, per_user_limit, starts_at, ends_at, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)",
      [id, b.code, b.title, b.kind, b.value, b.maxDiscount ?? null, b.minSubtotal ?? 0n, scope, sellerId, funded, b.usageLimit ?? null, b.perUserLimit, b.startsAt ?? null, b.endsAt ?? null, p.userId]);
  } catch (e) { if (isDuplicateKey(e)) throw new HttpError(409, "coupon_code_taken", "این کد قبلاً استفاده شده است."); throw e; }
  await audit(pool, { actor: p.userId, action: "coupon.created", entity: "coupon", entityId: id, after: { code: b.code, scope, funded }, requestId });
  return { coupon: dto((await pool.query<any>("SELECT * FROM promo_coupons WHERE id = $1", [id])).rows[0]) };
}
export async function listCoupons(pool: Pool, p: Principal) {
  if (p.isAdmin) return (await pool.query<any>("SELECT * FROM promo_coupons ORDER BY created_at DESC, id LIMIT 300")).rows.map(dto);
  if (!p.sellerIds.length) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  return (await pool.query<any>(`SELECT * FROM promo_coupons WHERE seller_id IN (${p.sellerIds.map((_, i) => `$${i + 1}`).join(",")}) ORDER BY created_at DESC, id`, p.sellerIds)).rows.map(dto);
}
export async function setActive(pool: Pool, p: Principal, id: string, body: unknown, requestId?: string) {
  const b = z.object({ active: z.boolean() }).strict().parse(body);
  const c = (await pool.query<any>("SELECT * FROM promo_coupons WHERE id = $1", [z.string().uuid().safeParse(id).success ? id : "x"])).rows[0];
  if (!c || (!p.isAdmin && !p.sellerIds.includes(c.seller_id))) throw new HttpError(404, "not_found", "کوپن پیدا نشد.");
  await pool.query("UPDATE promo_coupons SET active = $2 WHERE id = $1", [c.id, b.active ? 1 : 0]);
  await audit(pool, { actor: p.userId, action: "coupon.active", entity: "coupon", entityId: c.id, before: { active: !!c.active }, after: { active: b.active }, requestId });
  return { coupon: dto({ ...c, active: b.active ? 1 : 0 }) };
}

export interface GroupBase { sellerId: string; subtotal: bigint; grossCommission: bigint }
/** ارزیابی کوپن. @param lock قفل ردیف کوپن (فقط هنگام ثبت سفارش، داخل تراکنش) */
export async function evaluate(q: Queryable, code: string, userId: string, groups: GroupBase[], lock: boolean) {
  const c = (await q.query<any>(`SELECT * FROM promo_coupons WHERE code = $1 ${lock ? "FOR UPDATE" : ""}`, [norm(String(code)).slice(0, 40)])).rows[0];
  const bad = (cde: string, msg: string) => new HttpError(409, cde, msg);
  if (!c || !c.active) throw bad("coupon_invalid", "کد تخفیف معتبر نیست.");
  const now = Date.now();
  if (c.starts_at && new Date(c.starts_at).getTime() > now) throw bad("coupon_not_started", "زمان این کد تخفیف هنوز نرسیده است.");
  if (c.ends_at && new Date(c.ends_at).getTime() <= now) throw bad("coupon_expired", "مهلت این کد تخفیف تمام شده است.");
  if (c.usage_limit !== null && c.used_count >= c.usage_limit) throw bad("coupon_exhausted", "سقف استفاده از این کد تخفیف پر شده است.");
  const mine = Number((await q.query<{ n: bigint }>("SELECT COUNT(*) AS n FROM promo_redemptions WHERE coupon_id = $1 AND user_id = $2 AND status = 'active'", [c.id, userId])).rows[0]!.n);
  if (mine >= c.per_user_limit) throw bad("coupon_user_limit", "قبلاً از این کد تخفیف استفاده کرده‌ای.");
  const el = groups.filter((g) => c.scope === "platform" || g.sellerId === c.seller_id);
  if (!el.length) throw bad("coupon_not_applicable", "این کد برای کالاهای سبد تو قابل استفاده نیست.");
  const base = el.reduce((n, g) => n + g.subtotal, 0n);
  if (base < BigInt(c.min_subtotal_rial)) throw bad("coupon_min_subtotal", "جمع کالاهای مشمول از حداقل خرید این کد کمتر است.");
  let D = c.kind === "percent" ? (base * BigInt(c.value)) / BP : (BigInt(c.value) < base ? BigInt(c.value) : base);
  if (c.max_discount_rial !== null && D > BigInt(c.max_discount_rial)) D = BigInt(c.max_discount_rial);
  const cap = (g: GroupBase) => { const c1 = g.subtotal - 1n; return c.funded_by === "platform" ? (g.grossCommission < c1 ? g.grossCommission : c1) : c1; };
  const alloc = new Map<string, bigint>(); let given = 0n;
  for (const g of el) { let d = (D * g.subtotal) / base; const k = cap(g); if (d > k) d = k; alloc.set(g.sellerId, d); given += d; }
  for (const g of el) { if (given >= D) break; const k = cap(g), cur = alloc.get(g.sellerId)!; const add = k - cur < D - given ? k - cur : D - given; if (add > 0n) { alloc.set(g.sellerId, cur + add); given += add; } } // باقی‌مانده تقسیم صحیح
  if (given <= 0n) throw bad("coupon_zero", "این کد برای سبد فعلی تخفیفی ایجاد نمی‌کند.");
  return { coupon: c, discount: given, byGroup: alloc, fundedBy: c.funded_by as "seller" | "platform" };
}
export async function redeem(q: Queryable, couponId: string, orderId: string, userId: string, discount: bigint) {
  await q.query("INSERT INTO promo_redemptions(id, coupon_id, order_id, user_id, discount_rial) VALUES ($1,$2,$3,$4,$5)", [randomUUID(), couponId, orderId, userId, discount]);
  await q.query("UPDATE promo_coupons SET used_count = used_count + 1 WHERE id = $1", [couponId]);
}
/** لغو/انقضای سفارش، استفادهٔ کوپن را برمی‌گرداند (idempotent). */
export async function voidRedemption(q: Queryable, orderId: string) {
  const r = (await q.query<any>("SELECT id, coupon_id FROM promo_redemptions WHERE order_id = $1 AND status = 'active' FOR UPDATE", [orderId])).rows[0];
  if (!r) return;
  await q.query("UPDATE promo_redemptions SET status = 'void', voided_at = UTC_TIMESTAMP(6) WHERE id = $1", [r.id]);
  await q.query("UPDATE promo_coupons SET used_count = used_count - 1 WHERE id = $1 AND used_count > 0", [r.coupon_id]);
}
