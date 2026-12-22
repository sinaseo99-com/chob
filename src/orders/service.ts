/**
 * سبد و سفارش سروری (بدون پرداخت). اصول:
 * - قیمت، ارسال، کمیسیون و بیعانه فقط در سرور و با BigInt محاسبه می‌شود؛ مقدار ارسالی کلاینت هرگز مبنا نیست.
 * - ثبت سفارش یک تراکنش است: قفل سبد ← اعتبارسنجی ← رزرو اتمی موجودی ← snapshot ← تبدیل سبد. هر خطا همه‌چیز را برمی‌گرداند.
 * - تکرار: (user, idempotencyKey) یکتا ⇒ همان سفارش؛ cart_id یکتا ⇒ از یک سبد فقط یک سفارش (حتی با کلید متفاوت).
 * - مالکیت: مشتری فقط سبد/سفارش خودش؛ فروشنده فقط مرسوله‌های خودش؛ مورد دیگران ۴۰۴ می‌شود نه ۴۰۳.
 */
import { snapshotInstallation, captureAcceptedTerms, remainingDto, installationDto } from "./remaining.js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isDuplicateKey, tx, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";
import * as stock from "../inventory/stock.js";
import { evaluate, redeem, voidRedemption } from "../promo/service.js";
import { shipmentOf } from "../fulfillment/service.js";
import { paymentOptions, groupDue, orderDue, commitment } from "../payments/plan.js";
import { effectiveCommission, effectiveDeposit, platformDefaults, type SellerRow } from "../sellers/terms.js";

export const MAX_QTY = 99;
const BP = 10000n;
const s = (v: unknown) => String(v);

export const SetItemIn = z.object({ product: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80), sku: z.string().trim().min(1).max(60), qty: z.number().int().min(0).max(MAX_QTY) }).strict();
export const PlaceIn = z.object({ idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/), addressId: z.string().uuid(), installation: z.boolean().optional(), couponCode: z.string().trim().min(3).max(40).optional() }).strict();

interface LineRow {
  variant_id: string; qty: number; sku: string; vname: string; vstatus: string; price: bigint; slug: string; title: string; pstatus: string; image: string;
  seller_id: string; seller_name: string; sstatus: string; kind: "platform" | "third_party"; commission_bp: number | null; deposit_enabled: number | boolean; deposit_bp: number | null;
  subscription_state: string; shipping_rial: bigint; city: string; slug_s: string; available: number;
}
const LINE_SQL = `SELECT ci.variant_id, ci.qty, v.sku, v.name AS vname, v.status AS vstatus, COALESCE(v.price_rial, p.price_rial) AS price, p.slug, p.title, p.status AS pstatus, p.image,
    s.id AS seller_id, s.name AS seller_name, s.status AS sstatus, s.kind, s.commission_bp, s.deposit_enabled, s.deposit_bp, s.subscription_state, s.shipping_rial, s.city, s.slug AS slug_s,
    (i.on_hand - i.reserved) AS available
  FROM orders_cart_items ci JOIN catalog_variants v ON v.id = ci.variant_id JOIN catalog_products p ON p.id = v.product_id JOIN sellers_sellers s ON s.id = p.seller_id
  JOIN inventory_stock i ON i.variant_id = v.id WHERE ci.cart_id = $1 ORDER BY v.id`;

const orderable = (l: LineRow) => l.vstatus === "active" && l.pstatus === "published" && l.sstatus === "active";

/** محاسبهٔ مالی یک مرسوله؛ تنها منبع محاسبه (هم پیش‌نمایش سبد هم ثبت سفارش). discount اختیاری از کوپن سروری. */
export function priceGroup(lines: LineRow[], defs: Awaited<ReturnType<typeof platformDefaults>>, disc?: { amount: bigint; fundedBy: "seller" | "platform" }) {
  const l0 = lines[0]!; const sub = lines.reduce((n, l) => n + BigInt(l.price) * BigInt(l.qty), 0n); const ship = BigInt(l0.shipping_rial);
  const row = { kind: l0.kind, commission_bp: l0.commission_bp, deposit_enabled: !!l0.deposit_enabled, deposit_bp: l0.deposit_bp } as Pick<SellerRow, "kind" | "commission_bp" | "deposit_enabled" | "deposit_bp">;
  const c = effectiveCommission(row, defs), d = effectiveDeposit(row, defs);
  const dsc = disc?.amount ?? 0n; const total = sub + ship - dsc;
  const cBp = c.bp, dBp = d.bp;
  const cBase = defs.commissionBase === "items_shipping" ? sub + ship : sub;
  // تخفیف فروشنده‌محور از پایهٔ کمیسیون کم می‌شود؛ تخفیف پلتفرم‌محور از خود کمیسیون (سهم فروشنده ثابت می‌ماند)
  const commission = cBp === null ? null : disc?.fundedBy === "platform" ? (cBase * BigInt(cBp)) / BP - dsc : ((cBase - dsc) * BigInt(cBp)) / BP;
  const dBase = defs.depositBase === "items" ? sub - dsc : total;
  return {
    subtotal: sub, shipping: ship, discount: dsc, fundedBy: disc?.fundedBy ?? null, total, commission: { bp: cBp, source: c.source, rial: commission, base: defs.commissionBase, gross: cBp === null ? null : (cBase * BigInt(cBp)) / BP },
    deposit: { enabled: d.enabled, bp: dBp, source: d.source, rial: !d.enabled ? 0n : dBp === null ? null : (dBase * BigInt(dBp)) / BP, base: defs.depositBase },
  };
}

/** پیش‌نمایش کوپن روی سبد فعلی (بدون قفل/ثبت). همان مسیر محاسبهٔ ثبت سفارش. */
export async function previewCoupon(pool: Pool, p: Principal, code: unknown) {
  const c = z.string().trim().min(3).max(40).parse(code);
  const cartId = await openCart(pool, p.userId, false);
  const lines = cartId ? (await pool.query<LineRow>(LINE_SQL, [cartId])).rows : [];
  if (!lines.length) throw new HttpError(409, "cart_empty", "سبد خرید خالی است.");
  const defs = await platformDefaults(pool);
  const by = new Map<string, LineRow[]>(); for (const l of lines) by.set(l.seller_id, [...(by.get(l.seller_id) ?? []), l]);
  const priced = [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([sid, ls]) => ({ sid, ls, g: priceGroup(ls, defs) }));
  const ev = await evaluate(pool, c, p.userId, priced.map((x) => ({ sellerId: x.sid, subtotal: x.g.subtotal, grossCommission: x.g.commission.gross ?? 0n })), false);
  const total = priced.reduce((n, x) => n + x.g.total, 0n);
  return { code: ev.coupon.code, discount: s(ev.discount), total: s(total - ev.discount), fundedBy: ev.fundedBy, groups: priced.map((x) => ({ seller: x.ls[0]!.seller_name, discount: s(ev.byGroup.get(x.sid) ?? 0n) })) };
}
async function openCart(q: Queryable, userId: string, create: boolean) {
  const r = (await q.query<{ id: string }>("SELECT id FROM orders_carts WHERE user_id = $1 AND status = 'open' FOR UPDATE", [userId])).rows[0];
  if (r || !create) return r?.id ?? null;
  const id = randomUUID();
  try { await q.query("INSERT INTO orders_carts(id, user_id, status, open_user) VALUES ($1,$2,'open',$2)", [id, userId]); return id; }
  catch (e) { if (!isDuplicateKey(e)) throw e; return (await q.query<{ id: string }>("SELECT id FROM orders_carts WHERE user_id = $1 AND status = 'open' FOR UPDATE", [userId])).rows[0]!.id; }
}

export async function getCart(pool: Pool, p: Principal) {
  const cartId = await openCart(pool, p.userId, false); // خواندنی: سبد بدون ردیف ساخته نمی‌شود (نیازی به قفل واقعی نیست؛ در تراکنش نیست)
  const lines = cartId ? (await pool.query<LineRow>(LINE_SQL, [cartId])).rows : [];
  return cartDto(pool, lines);
}
async function cartDto(pool: Pool, lines: LineRow[]) {
  const defs = await platformDefaults(pool);
  const bySeller = new Map<string, LineRow[]>(); for (const l of lines) bySeller.set(l.seller_id, [...(bySeller.get(l.seller_id) ?? []), l]);
  const groups = [...bySeller.values()].map((ls) => {
    const g = priceGroup(ls, defs); const l0 = ls[0]!;
    return { seller: { id: l0.slug_s, name: l0.seller_name, city: l0.city }, subtotal: s(g.subtotal), shipping: s(g.shipping), total: s(g.total),
      deposit: { enabled: g.deposit.enabled, bp: g.deposit.bp, rial: g.deposit.rial === null ? null : s(g.deposit.rial) },
      items: ls.map((l) => ({ product: l.slug, sku: l.sku, title: l.title, variant: l.vname, image: l.image, qty: l.qty, unitPrice: s(l.price), lineTotal: s(BigInt(l.price) * BigInt(l.qty)), available: Math.max(0, Number(l.available)),
        issues: [...(!orderable(l) ? ["unavailable"] : []), ...(l.qty > Number(l.available) ? ["insufficient_stock"] : [])] })) };
  });
  const sub = groups.reduce((n, g) => n + BigInt(g.subtotal), 0n), ship = groups.reduce((n, g) => n + BigInt(g.shipping), 0n);
  const dep = groups.reduce((n, g) => n + BigInt(g.deposit.rial ?? "0"), 0n);
  return { groups, subtotal: s(sub), shipping: s(ship), total: s(sub + ship), deposit: s(dep), itemCount: lines.reduce((n, l) => n + l.qty, 0), payable: groups.every((g) => g.items.every((i) => i.issues.length === 0)) && groups.length > 0 };
}

export async function setItem(pool: Pool, p: Principal, body: unknown) {
  const b = SetItemIn.parse(body);
  await tx(pool, async (q) => {
    const v = (await q.query<{ id: string; vstatus: string; pstatus: string; sstatus: string; available: number }>(
      `SELECT v.id, v.status AS vstatus, p.status AS pstatus, s.status AS sstatus, (i.on_hand - i.reserved) AS available FROM catalog_variants v JOIN catalog_products p ON p.id = v.product_id
       JOIN sellers_sellers s ON s.id = p.seller_id JOIN inventory_stock i ON i.variant_id = v.id WHERE p.slug = $1 AND v.sku = $2`, [b.product, b.sku])).rows[0];
    // حذف ردیفِ موجود در سبد همیشه ممکن است، حتی اگر محصول بایگانی/تنوع غیرفعال/فروشنده تعلیق شده باشد
    if (b.qty === 0) {
      const cartId = await openCart(q, p.userId, false);
      if (cartId && v) { await q.query("DELETE FROM orders_cart_items WHERE cart_id = $1 AND variant_id = $2", [cartId, v.id]); await q.query("UPDATE orders_carts SET updated_at = UTC_TIMESTAMP(6) WHERE id = $1", [cartId]); }
      return;
    }
    if (!v || v.vstatus !== "active" || v.pstatus !== "published" || v.sstatus !== "active") throw new HttpError(404, "variant_not_found", "این محصول یا تنوع در دسترس نیست.");
    const cartId = await openCart(q, p.userId, true);
    if (b.qty > Number(v.available)) throw new HttpError(409, "insufficient_stock", "موجودی کافی نیست.", { available: Math.max(0, Number(v.available)) });
    await q.query("INSERT INTO orders_cart_items(cart_id, variant_id, qty) VALUES ($1,$2,$3) ON DUPLICATE KEY UPDATE qty = $3", [cartId, v.id, b.qty]);
    await q.query("UPDATE orders_carts SET updated_at = UTC_TIMESTAMP(6) WHERE id = $1", [cartId]);
  });
  return getCart(pool, p);
}

const loadOrder = async (q: Queryable, id: string) => {
  const o = (await q.query<any>("SELECT * FROM orders_orders WHERE id = $1", [id])).rows[0]; if (!o) return null;
  const groups = (await q.query<any>("SELECT * FROM orders_groups WHERE order_id = $1 ORDER BY number", [id])).rows;
  const items = (await q.query<any>("SELECT * FROM orders_items WHERE order_id = $1 ORDER BY id", [id])).rows;
  const ships = new Map<string, unknown>(); for (const g of groups) { const sh = await shipmentOf(q, g.id); if (sh) ships.set(g.id, sh); }
  const payments = (await q.query<any>("SELECT id, kind, amount_rial, status, authority, late, unapplied_rial, failure_code, expires_at, created_at FROM pay_payments WHERE order_id = $1 ORDER BY created_at DESC, id LIMIT 20", [id])).rows;
  return { o, groups, items, payments, ships };
};
const itemDto = (i: any) => ({ product: i.product_slug, sku: i.sku, title: i.title, variant: i.variant_name, qty: i.qty, unitPrice: s(i.unit_price_rial), lineTotal: s(i.line_total_rial) });
const groupDto = (g: any, items: any[], withTerms: boolean, ships?: Map<string, unknown>) => ({
  shipment: ships?.get(g.id) ?? null,
  id: g.id, number: g.number, seller: { id: g.seller_id, name: g.seller_name }, subtotal: s(g.subtotal_rial), shipping: s(g.shipping_rial), total: s(g.total_rial),
  discount: s(g.discount_rial), deposit: { enabled: !!g.deposit_enabled, bp: g.deposit_bp, rial: s(g.deposit_rial) },
  ...(withTerms ? { commission: { bp: g.commission_bp, source: g.commission_source, rial: s(g.commission_rial), base: g.commission_base, depositBase: g.deposit_base, basisState: g.basis_state } } : {}),
  paid: s(g.paid_rial), refunded: s(g.refunded_rial), due: s(groupDue(g)), adjusted: s(g.adjusted_rial), commitment: s(commitment(g)), netPaid: s(BigInt(g.paid_rial) - BigInt(g.refunded_rial)), commissionPaid: s(g.commission_paid_rial), commissionRefunded: s(g.commission_refunded_rial),
  expectedNet: s(BigInt(g.total_rial) - BigInt(g.commission_rial)),
  sellerNet: s(BigInt(g.paid_rial) - BigInt(g.commission_paid_rial) - (BigInt(g.refunded_rial) - BigInt(g.commission_refunded_rial))), paymentStatus: g.payment_status, fulfillmentStatus: g.fulfillment_status, shippingStatus: g.shipping_status, items: items.filter((i) => i.group_id === g.id).map(itemDto) });
const orderDto = (x: NonNullable<Awaited<ReturnType<typeof loadOrder>>>, forSeller?: string[]) => {
  const { o, groups, items } = x; const gs = forSeller ? groups.filter((g: any) => forSeller.includes(g.seller_id)) : groups;
  return { id: o.id, number: o.number, status: o.status, paymentStatus: o.payment_status, createdAt: o.created_at, expiresAt: o.status === "placed" && o.payment_status === "unpaid" ? o.expires_at : null, subtotal: s(o.subtotal_rial), shipping: s(o.shipping_rial), total: s(o.total_rial), deposit: s(o.deposit_rial),
    installationRequested: !!o.installation_requested, installation: installationDto(o), remaining: remainingDto(o), discount: s(o.discount_rial), couponCode: o.coupon_code, paid: s(o.paid_rial), refunded: s(o.refunded_rial), due: s(orderDue(groups)), netPaid: s(BigInt(o.paid_rial) - BigInt(o.refunded_rial)),
    paymentOptions: o.status === "placed" && !x.payments.some((pm: any) => pm.status === "pending" || pm.status === "unknown") ? paymentOptions(groups, BigInt(o.paid_rial), BigInt(o.refunded_rial)).map((v) => ({ kind: v.kind, amount: s(v.amount) })) : [],
    payments: forSeller ? undefined : x.payments.map((pm: any) => ({ id: pm.id, kind: pm.kind, amount: s(pm.amount_rial), status: pm.status, authority: pm.status === "pending" || pm.status === "unknown" ? pm.authority : undefined, late: !!pm.late, unapplied: s(pm.unapplied_rial), expiresAt: pm.expires_at, createdAt: pm.created_at })),
    address: JSON.parse(o.address), groups: gs.map((g: any) => groupDto(g, items, forSeller !== undefined || true, x.ships)) };
};
// مشتری کمیسیون پلتفرم را نمی‌بیند؛ فروشنده/مدیر می‌بینند
const customerOrderDto = (x: NonNullable<Awaited<ReturnType<typeof loadOrder>>>) => { const d = orderDto(x); return { ...d, groups: d.groups.map(({ commission: _c, commissionPaid: _cp, commissionRefunded: _cr, expectedNet: _en, sellerNet: _sn, ...g }: any) => g) }; };

const findByKey = async (q: Queryable, userId: string, key: string) => (await q.query<{ id: string }>("SELECT id FROM orders_orders WHERE user_id = $1 AND idempotency_key = $2", [userId, key])).rows[0]?.id;

export async function placeOrder(pool: Pool, p: Principal, body: unknown, requestId?: string) {
  const b = PlaceIn.parse(body);
  const replay = async () => { const id = await findByKey(pool, p.userId, b.idempotencyKey); return id ? { order: customerOrderDto((await loadOrder(pool, id))!), replayed: true } : null; };
  const again = await replay(); if (again) return again;
  try {
    const orderId = await tx(pool, async (q) => {
      const cartId = await openCart(q, p.userId, false);
      const lines = cartId ? (await q.query<LineRow>(LINE_SQL, [cartId])).rows : [];
      if (!cartId || !lines.length) throw new HttpError(409, "cart_empty", "سبد خرید خالی است.");
      const bad = lines.filter((l) => !orderable(l)); if (bad.length) throw new HttpError(409, "unavailable", "برخی کالاها دیگر در دسترس نیستند.", { items: bad.map((l) => ({ product: l.slug, sku: l.sku })) });
      const addr = (await q.query<any>("SELECT recipient, mobile, city, address, postal_code FROM customers_addresses WHERE id = $1 AND user_id = $2", [b.addressId, p.userId])).rows[0];
      if (!addr) throw new HttpError(400, "address_not_found", "نشانی انتخاب‌شده معتبر نیست.");
      const defs = await platformDefaults(q);
      if (defs.basisState === "invalid") throw new HttpError(503, "finance_settings_invalid", "تنظیمات مالی پلتفرم نامعتبر است؛ ثبت سفارش موقتاً ممکن نیست.");
      const bySeller = new Map<string, LineRow[]>(); for (const l of lines) bySeller.set(l.seller_id, [...(bySeller.get(l.seller_id) ?? []), l]);
      const priced = [...bySeller.entries()].sort(([a], [c]) => a.localeCompare(c)).map(([sid, ls]) => ({ sid, ls, g: priceGroup(ls, defs) }));
      for (const x of priced) {
        if (x.g.commission.bp === null) throw new HttpError(409, "commission_not_set", "کمیسیون این فروشنده هنوز تعیین نشده است.", { seller: x.ls[0]!.slug_s });
        if (x.g.deposit.enabled && x.g.deposit.bp === null) throw new HttpError(409, "deposit_not_set", "درصد بیعانهٔ این فروشنده هنوز تعیین نشده است.", { seller: x.ls[0]!.slug_s });
      }
      let coupon: Awaited<ReturnType<typeof evaluate>> | null = null;
      if (b.couponCode) {
        coupon = await evaluate(q, b.couponCode, p.userId, priced.map((x) => ({ sellerId: x.sid, subtotal: x.g.subtotal, grossCommission: x.g.commission.gross ?? 0n })), true);
        for (const x of priced) { const a = coupon.byGroup.get(x.sid); if (a && a > 0n) x.g = priceGroup(x.ls, defs, { amount: a, fundedBy: coupon.fundedBy }); }
      }
      const orderId = randomUUID();
      const subtotal = priced.reduce((n, x) => n + x.g.subtotal, 0n), shipping = priced.reduce((n, x) => n + x.g.shipping, 0n), deposit = priced.reduce((n, x) => n + (x.g.deposit.rial ?? 0n), 0n), discount = priced.reduce((n, x) => n + x.g.discount, 0n);
      await q.query("INSERT INTO orders_orders(id, number, user_id, cart_id, idempotency_key, subtotal_rial, shipping_rial, total_rial, deposit_rial, address, expires_at, installation_requested, discount_rial, coupon_code) VALUES ($1,$1,$2,$3,$4,$5,$6,$7,$8,$9, DATE_ADD(UTC_TIMESTAMP(6), INTERVAL $10 MINUTE), $11, $12, $13)",
        [orderId, p.userId, cartId, b.idempotencyKey, subtotal, shipping, subtotal + shipping - discount, deposit, JSON.stringify({ recipient: addr.recipient, mobile: addr.mobile, city: addr.city, address: addr.address, postalCode: addr.postal_code }), defs.holdMinutes, b.installation ? 1 : 0, discount, coupon ? coupon.coupon.code : null]);
      const seq = BigInt((await q.query<{ seq: bigint }>("SELECT seq FROM orders_orders WHERE id = $1", [orderId])).rows[0]!.seq);
      const number = "KH-" + (10000n + seq).toString();
      await q.query("UPDATE orders_orders SET number = $2 WHERE id = $1", [orderId, number]);
      await snapshotInstallation(q, orderId, !!b.installation);
      let gi = 0;
      for (const x of priced) {
        gi++; const gid = randomUUID(), l0 = x.ls[0]!;
        await q.query("INSERT INTO orders_groups(id, order_id, seller_id, number, seller_name, subtotal_rial, shipping_rial, total_rial, commission_bp, commission_source, commission_rial, deposit_enabled, deposit_bp, deposit_rial, commission_base, deposit_base, basis_state, discount_rial, discount_funded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)",
          [gid, orderId, x.sid, `${number}-${gi}`, l0.seller_name, x.g.subtotal, x.g.shipping, x.g.total, x.g.commission.bp, x.g.commission.source, x.g.commission.rial, x.g.deposit.enabled ? 1 : 0, x.g.deposit.bp ?? 0, x.g.deposit.rial ?? 0n, x.g.commission.base, x.g.deposit.base, defs.basisState === "confirmed" ? "confirmed" : "sample", x.g.discount, x.g.discount > 0n ? x.g.fundedBy : null]);
        for (const l of x.ls) {
          try { await stock.reserve(q, l.variant_id, l.qty, { reason: "سفارش " + number, ref: number, actor: p.userId }); }
          catch (e) { if (e instanceof stock.StockError) throw new HttpError(409, "insufficient_stock", "موجودی «" + l.title + "» کافی نیست.", { product: l.slug, sku: l.sku, available: Math.max(0, Number(l.available)) }); throw e; }
          await q.query("INSERT INTO orders_items(id, order_id, group_id, variant_id, product_slug, sku, title, variant_name, unit_price_rial, qty, line_total_rial) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
            [randomUUID(), orderId, gid, l.variant_id, l.slug, l.sku, l.title, l.vname, BigInt(l.price), l.qty, BigInt(l.price) * BigInt(l.qty)]);
        }
      }
      await captureAcceptedTerms(q, orderId); // شرایط پذیرفته‌شده (مهلت مانده/تأخیر/تسویه) با نسخهٔ تنظیم، روی سفارش و مرسوله‌ها
      if (coupon) await redeem(q, coupon.coupon.id, orderId, p.userId, discount);
      await q.query("UPDATE orders_carts SET status = 'converted', open_user = NULL, updated_at = UTC_TIMESTAMP(6) WHERE id = $1", [cartId]);
      await audit(q, { actor: p.userId, action: "order.placed", entity: "order", entityId: orderId, after: { number, total: s(subtotal + shipping - discount), groups: priced.length, coupon: coupon?.coupon.code ?? null, discount: s(discount) }, requestId });
      return orderId;
    });
    return { order: customerOrderDto((await loadOrder(pool, orderId))!), replayed: false };
  } catch (e) {
    // درخواست هم‌زمان با همان کلید: برنده سفارش را ساخته و برای بازنده cart_empty/کلید تکراری رخ داده؛ همان سفارش را بازگردان
    if ((e instanceof HttpError && e.code === "cart_empty") || isDuplicateKey(e)) { const r = await replay(); if (r) return r; }
    throw e;
  }
}

export async function listOrders(pool: Pool, p: Principal) {
  const ids = (await pool.query<{ id: string }>("SELECT id FROM orders_orders WHERE user_id = $1 ORDER BY seq DESC LIMIT 100", [p.userId])).rows;
  return Promise.all(ids.map(async (r) => customerOrderDto((await loadOrder(pool, r.id))!)));
}
export async function getMyOrder(pool: Pool, p: Principal, id: string) {
  const x = z.string().uuid().safeParse(id); const o = x.success ? await loadOrder(pool, x.data) : null;
  if (!o || o.o.user_id !== p.userId) throw new HttpError(404, "not_found", "سفارش پیدا نشد."); // سفارش دیگران = نبودن، نه ممنوع
  return customerOrderDto(o);
}

/** لغو سفارش پرداخت‌نشده توسط مشتری: رزروها آزاد می‌شود. تکرار لغو بی‌اثر است. */
export async function cancelMyOrder(pool: Pool, p: Principal, id: string, requestId?: string) {
  const x = z.string().uuid().safeParse(id); if (!x.success) throw new HttpError(404, "not_found", "سفارش پیدا نشد.");
  await tx(pool, async (q) => {
    const o = (await q.query<any>("SELECT id, user_id, number, status, payment_status FROM orders_orders WHERE id = $1 FOR UPDATE", [x.data])).rows[0];
    if (!o || o.user_id !== p.userId) throw new HttpError(404, "not_found", "سفارش پیدا نشد.");
    if (o.status === "cancelled" || o.status === "expired") return; // لغو/انقضای قبلی: تکرار بی‌اثر (رزرو فقط یک بار آزاد شده)
    if (o.payment_status !== "unpaid") throw new HttpError(409, "not_cancellable", "سفارش پرداخت‌شده از این مسیر لغو نمی‌شود.");
    if ((await q.query("SELECT 1 FROM pay_payments WHERE order_id = $1 AND active = 1", [o.id])).rowCount) throw new HttpError(409, "payment_pending", "پرداخت این سفارش در جریان است؛ پس از روشن‌شدن نتیجه لغو کن.");
    const items = (await q.query<{ variant_id: string; qty: number }>("SELECT variant_id, qty FROM orders_items WHERE order_id = $1 ORDER BY variant_id", [o.id])).rows;
    for (const i of items) await stock.release(q, i.variant_id, i.qty, { reason: "لغو سفارش " + o.number, ref: o.number, actor: p.userId });
    await q.query("UPDATE orders_orders SET status = 'cancelled', cancelled_at = UTC_TIMESTAMP(6) WHERE id = $1", [o.id]);
    await q.query("UPDATE orders_groups SET fulfillment_status = 'cancelled' WHERE order_id = $1", [o.id]);
    await voidRedemption(q, o.id);
    await audit(q, { actor: p.userId, action: "order.cancelled", entity: "order", entityId: o.id, requestId });
  });
  return getMyOrder(pool, p, x.data);
}

/** پنل: مدیر همهٔ سفارش‌ها؛ فروشنده فقط مرسوله‌های خودش (و فقط ردیف‌های همان مرسوله‌ها). */
export async function panelOrders(pool: Pool, p: Principal) {
  const ids = p.isAdmin ? (await pool.query<{ id: string }>("SELECT id FROM orders_orders ORDER BY seq DESC LIMIT 200")).rows
    : p.sellerIds.length ? (await pool.query<{ id: string }>(`SELECT DISTINCT o.id, o.seq FROM orders_orders o JOIN orders_groups g ON g.order_id = o.id WHERE g.seller_id IN (${p.sellerIds.map((_, i) => `$${i + 1}`).join(",")}) ORDER BY o.seq DESC LIMIT 200`, p.sellerIds)).rows : [];
  const out = [];
  for (const r of ids) { const x = (await loadOrder(pool, r.id))!; const d = orderDto(x, p.isAdmin ? undefined : p.sellerIds);
    // فروشنده مجموع کل سفارش و مرسوله‌های دیگران را نمی‌بیند
    out.push(p.isAdmin ? d : { id: d.id, number: d.number, status: d.status, createdAt: d.createdAt, address: d.address, groups: d.groups }); }
  return out;
}

/**
 * انقضای رزرو: سفارش‌های placed و unpaid که expires_at آن‌ها گذشته expired می‌شوند و موجودی رزروشده آزاد می‌شود.
 * تکرارپذیر و امن در برابر هم‌زمانی: هر سفارش با قفل ردیف (FOR UPDATE) و بازبررسی وضعیت پردازش می‌شود؛ لغو هم‌زمان یا
 * اجرای هم‌زمان دوم job رزرو را دوباره آزاد نمی‌کند. سفارش پرداخت‌شده/لغوشده هرگز منقضی نمی‌شود.
 */
export async function expireStaleOrders(pool: Pool, opts: { limit?: number; id?: string } = {}) {
  // سفارشی که پرداخت در جریان دارد منقضی نمی‌شود؛ ابتدا باید نتیجهٔ پرداخت روشن شود (reconcile)
  const ids = (await pool.query<{ id: string }>(`SELECT id FROM orders_orders o WHERE status = 'placed' AND payment_status = 'unpaid' AND expires_at IS NOT NULL AND expires_at <= UTC_TIMESTAMP(6) ${opts.id ? "AND id = $2" : ""} AND NOT EXISTS (SELECT 1 FROM pay_payments p WHERE p.order_id = o.id AND p.active = 1) ORDER BY expires_at LIMIT $1`, opts.id ? [opts.limit ?? 200, opts.id] : [opts.limit ?? 200])).rows;
  let expired = 0;
  for (const { id } of ids) {
    const done = await tx(pool, async (q) => {
      const o = (await q.query<any>("SELECT id, number, status, payment_status, (expires_at <= UTC_TIMESTAMP(6)) AS due FROM orders_orders WHERE id = $1 FOR UPDATE", [id])).rows[0];
      if (!o || o.status !== "placed" || o.payment_status !== "unpaid" || !Number(o.due)) return false;
      if ((await q.query("SELECT 1 FROM pay_payments WHERE order_id = $1 AND active = 1", [o.id])).rowCount) return false;
      const items = (await q.query<{ variant_id: string; qty: number }>("SELECT variant_id, qty FROM orders_items WHERE order_id = $1 ORDER BY variant_id", [o.id])).rows;
      for (const i of items) await stock.release(q, i.variant_id, i.qty, { reason: "انقضای رزرو سفارش " + o.number, ref: o.number, actor: null });
      await q.query("UPDATE orders_orders SET status = 'expired', expired_at = UTC_TIMESTAMP(6) WHERE id = $1", [o.id]);
      await q.query("UPDATE orders_groups SET fulfillment_status = 'cancelled' WHERE order_id = $1", [o.id]);
      await voidRedemption(q, o.id);
      await audit(q, { actor: null, action: "order.expired", entity: "order", entityId: o.id, after: { number: o.number } });
      return true;
    });
    if (done) expired++;
  }
  return { expired };
}
