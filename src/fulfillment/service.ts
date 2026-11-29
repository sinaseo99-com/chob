/**
 * آماده‌سازی، ارسال/رهگیری، یادداشت/مغایرت و مرجوعی (ADR-032). قواعد:
 * - هر کنش روی مرسوله با قفل ردیف مرسوله؛ فروشندهٔ دیگر ۴۰۴ می‌گیرد (نه ۴۰۳).
 * - آماده‌سازی فقط پس از دریافت بیعانه/کل؛ ارسال فقط پس از پرداخت کامل مرسوله (سیاست: بدون ارسال پیش از پرداخت).
 * - ارسال رزرو را مصرف می‌کند (stock.fulfil)؛ تاریخچهٔ ارسال و یادداشت‌ها فقط‌افزودنی‌اند.
 */
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { isDuplicateKey, tx, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";
import * as stock from "../inventory/stock.js";

const uuid = (v: string) => { const x = z.string().uuid().safeParse(v); if (!x.success) throw new HttpError(404, "not_found", "پیدا نشد."); return x.data; };
const KEY = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);

async function lockGroup(q: Queryable, p: Principal, id: string) {
  const g = (await q.query<any>("SELECT g.*, o.number AS order_number, o.status AS order_status, o.user_id AS customer_id FROM orders_groups g JOIN orders_orders o ON o.id = g.order_id WHERE g.id = $1 FOR UPDATE", [uuid(id)])).rows[0];
  if (!g || (!p.isAdmin && !p.sellerIds.includes(g.seller_id))) throw new HttpError(404, "not_found", "مرسوله پیدا نشد."); // مرسولهٔ دیگران = نبودن
  return g;
}

export const FulfillIn = z.object({ status: z.enum(["processing", "ready"]) }).strict();
export async function setFulfillment(pool: Pool, p: Principal, groupId: string, body: unknown, requestId?: string) {
  const b = FulfillIn.parse(body);
  return tx(pool, async (q) => {
    const g = await lockGroup(q, p, groupId);
    if (g.order_status !== "placed" || g.fulfillment_status === "cancelled") throw new HttpError(409, "group_closed", "این مرسوله بسته شده است.");
    if (g.payment_status !== "paid" && g.payment_status !== "deposit_paid") throw new HttpError(409, "payment_required", "آماده‌سازی پس از دریافت بیعانه یا مبلغ کامل ممکن است.");
    if (g.shipping_status !== "not_shipped") throw new HttpError(409, "already_shipped", "مرسوله ارسال شده است.");
    const order = ["new", "processing", "ready"]; if (order.indexOf(b.status) <= order.indexOf(g.fulfillment_status)) { if (b.status === g.fulfillment_status) return { group: { id: g.id, fulfillmentStatus: g.fulfillment_status } }; throw new HttpError(409, "bad_transition", "بازگشت وضعیت آماده‌سازی مجاز نیست."); }
    await q.query("UPDATE orders_groups SET fulfillment_status = $2 WHERE id = $1", [g.id, b.status]);
    await audit(q, { actor: p.userId, action: "group.fulfillment", entity: "order_group", entityId: g.id, before: { status: g.fulfillment_status }, after: { status: b.status }, requestId });
    return { group: { id: g.id, fulfillmentStatus: b.status } };
  });
}

export const ShipIn = z.object({ carrier: z.string().trim().min(2).max(80), trackingCode: z.string().trim().min(3).max(80).optional(), note: z.string().trim().max(300).optional() }).strict();
export async function ship(pool: Pool, p: Principal, groupId: string, body: unknown, requestId?: string) {
  const b = ShipIn.parse(body);
  return tx(pool, async (q) => {
    const g = await lockGroup(q, p, groupId);
    if (g.shipping_status !== "not_shipped") throw new HttpError(409, "already_shipped", "این مرسوله قبلاً ارسال شده است.");
    if (g.order_status !== "placed" || g.fulfillment_status === "cancelled") throw new HttpError(409, "group_closed", "این مرسوله بسته شده است.");
    if (g.payment_status !== "paid") throw new HttpError(409, "payment_required", "ارسال پیش از پرداخت کامل مرسوله مجاز نیست.");
    if (g.fulfillment_status === "new") throw new HttpError(409, "not_prepared", "ابتدا مرسوله را در آماده‌سازی/آماده قرار بده.");
    const items = (await q.query<any>("SELECT i.id, i.variant_id, i.qty, COALESCE((SELECT SUM(l.qty) FROM pay_refund_lines l WHERE l.item_id = i.id AND l.restocked = 'released'), 0) AS released FROM orders_items i WHERE i.group_id = $1 ORDER BY i.variant_id", [g.id])).rows;
    for (const i of items) { const n = i.qty - Number(i.released); if (n > 0) await stock.fulfil(q, i.variant_id, n, { reason: "ارسال " + g.number, ref: g.number, actor: p.userId }); }
    const id = randomUUID();
    await q.query("INSERT INTO ship_shipments(id, group_id, carrier, tracking_code, created_by) VALUES ($1,$2,$3,$4,$5)", [id, g.id, b.carrier, b.trackingCode ?? null, p.userId]);
    await q.query("INSERT INTO ship_events(shipment_id, kind, note, actor_id) VALUES ($1,'shipped',$2,$3)", [id, b.note ?? "", p.userId]);
    await q.query("UPDATE orders_groups SET shipping_status = 'shipped', fulfillment_status = 'ready' WHERE id = $1", [g.id]);
    await audit(q, { actor: p.userId, action: "group.shipped", entity: "order_group", entityId: g.id, after: { carrier: b.carrier, tracking: b.trackingCode ?? null }, requestId });
    return { shipment: await shipmentOf(q, g.id) };
  });
}
export const EventIn = z.object({ note: z.string().trim().min(2).max(300), carrier: z.string().trim().min(2).max(80).optional(), trackingCode: z.string().trim().min(3).max(80).optional() }).strict();
export async function addTrackingEvent(pool: Pool, p: Principal, groupId: string, body: unknown, requestId?: string) {
  const b = EventIn.parse(body);
  return tx(pool, async (q) => {
    const g = await lockGroup(q, p, groupId);
    const sh = (await q.query<any>("SELECT * FROM ship_shipments WHERE group_id = $1 FOR UPDATE", [g.id])).rows[0];
    if (!sh) throw new HttpError(409, "not_shipped", "این مرسوله هنوز ارسال نشده است.");
    if (sh.status === "delivered") throw new HttpError(409, "already_delivered", "مرسوله تحویل شده است.");
    if (b.carrier || b.trackingCode) await q.query("UPDATE ship_shipments SET carrier = $2, tracking_code = $3 WHERE id = $1", [sh.id, b.carrier ?? sh.carrier, b.trackingCode ?? sh.tracking_code]);
    await q.query("INSERT INTO ship_events(shipment_id, kind, note, actor_id) VALUES ($1,'update',$2,$3)", [sh.id, b.note, p.userId]);
    await audit(q, { actor: p.userId, action: "group.tracking", entity: "order_group", entityId: g.id, after: { note: b.note }, requestId });
    return { shipment: await shipmentOf(q, g.id) };
  });
}
export async function deliver(pool: Pool, p: Principal, groupId: string, body: unknown, requestId?: string) {
  const b = z.object({ note: z.string().trim().max(300).optional() }).strict().parse(body ?? {});
  return tx(pool, async (q) => {
    const g = await lockGroup(q, p, groupId);
    const sh = (await q.query<any>("SELECT * FROM ship_shipments WHERE group_id = $1 FOR UPDATE", [g.id])).rows[0];
    if (!sh || g.shipping_status !== "shipped") throw new HttpError(409, "not_shipped", "تحویل فقط برای مرسولهٔ ارسال‌شده ثبت می‌شود.");
    await q.query("UPDATE ship_shipments SET status = 'delivered', delivered_at = UTC_TIMESTAMP(6) WHERE id = $1", [sh.id]);
    await q.query("INSERT INTO ship_events(shipment_id, kind, note, actor_id) VALUES ($1,'delivered',$2,$3)", [sh.id, b.note ?? "", p.userId]);
    await q.query("UPDATE orders_groups SET shipping_status = 'delivered' WHERE id = $1", [g.id]);
    await audit(q, { actor: p.userId, action: "group.delivered", entity: "order_group", entityId: g.id, requestId });
    return { shipment: await shipmentOf(q, g.id) };
  });
}
export async function shipmentOf(q: Queryable, groupId: string) {
  const s = (await q.query<any>("SELECT * FROM ship_shipments WHERE group_id = $1", [groupId])).rows[0]; if (!s) return null;
  const ev = (await q.query<any>("SELECT kind, note, at FROM ship_events WHERE shipment_id = $1 ORDER BY id", [s.id])).rows;
  return { carrier: s.carrier, trackingCode: s.tracking_code, status: s.status, shippedAt: s.shipped_at, deliveredAt: s.delivered_at, events: ev.map((e: any) => ({ kind: e.kind, note: e.note, at: e.at })) };
}

/* ───────── یادداشت و مغایرت ───────── */
export const NoteIn = z.object({ groupId: z.string().uuid().optional(), kind: z.enum(["note", "discrepancy"]), body: z.string().trim().min(3).max(1000) }).strict();
export async function addNote(pool: Pool, p: Principal, orderId: string, body: unknown, requestId?: string) {
  const b = NoteIn.parse(body); const oid = uuid(orderId);
  const o = (await pool.query<any>("SELECT id FROM orders_orders WHERE id = $1", [oid])).rows[0]; if (!o) throw new HttpError(404, "not_found", "سفارش پیدا نشد.");
  if (b.groupId) { const g = (await pool.query<any>("SELECT seller_id, order_id FROM orders_groups WHERE id = $1", [b.groupId])).rows[0]; if (!g || g.order_id !== oid || (!p.isAdmin && !p.sellerIds.includes(g.seller_id))) throw new HttpError(404, "not_found", "مرسوله پیدا نشد."); }
  else if (!p.isAdmin) throw new HttpError(403, "forbidden", "یادداشت سطح سفارش فقط برای مدیر است.");
  const id = await tx(pool, async (q) => {
    await q.query("INSERT INTO ord_notes(order_id, group_id, kind, body, author_id) VALUES ($1,$2,$3,$4,$5)", [oid, b.groupId ?? null, b.kind, b.body, p.userId]);
    const nid = String((await q.query<any>("SELECT LAST_INSERT_ID() AS id")).rows[0].id);
    await audit(q, { actor: p.userId, action: "order.note", entity: "order", entityId: oid, after: { kind: b.kind, group: b.groupId ?? null, note: nid }, requestId });
    return nid;
  });
  return { ok: true, id };
}
export async function listNotes(pool: Pool, p: Principal, orderId: string) {
  const oid = uuid(orderId);
  const rows = p.isAdmin ? (await pool.query<any>("SELECT n.*, u.display_name AS author, x.resolution AS resolution FROM ord_notes n JOIN iam_users u ON u.id = n.author_id LEFT JOIN ord_discrepancy_resolutions x ON x.note_id = n.id WHERE n.order_id = $1 ORDER BY n.id", [oid])).rows
    : p.sellerIds.length ? (await pool.query<any>(`SELECT n.*, u.display_name AS author, x.resolution AS resolution FROM ord_notes n JOIN iam_users u ON u.id = n.author_id LEFT JOIN ord_discrepancy_resolutions x ON x.note_id = n.id JOIN orders_groups g ON g.id = n.group_id WHERE n.order_id = $1 AND g.seller_id IN (${p.sellerIds.map((_, i) => `$${i + 2}`).join(",")}) ORDER BY n.id`, [oid, ...p.sellerIds])).rows : [];
  if (!p.isAdmin && !p.sellerIds.length) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  return rows.map((n: any) => ({ id: String(n.id), groupId: n.group_id, kind: n.kind, body: n.body, author: n.author, createdAt: n.created_at, resolved: n.kind === "discrepancy" ? !!n.resolution : null, resolution: n.resolution ?? null }));
}

/* ───────── مرجوعی ───────── */
export const ReturnIn = z.object({ groupId: z.string().uuid(), idempotencyKey: KEY, reason: z.string().trim().min(5).max(500), items: z.array(z.object({ sku: z.string().trim().min(1).max(60), qty: z.number().int().min(1).max(99) }).strict()).min(1).max(50) }).strict();
const retDto = async (q: Queryable, r: any) => ({ id: r.id, orderId: r.order_id, groupId: r.group_id, status: r.status, reason: r.reason, reviewNote: r.review_note, createdAt: r.created_at,
  resolution: r.resolution, inspectedAt: r.inspected_at,
  items: (await q.query<any>("SELECT i.sku, i.title, l.qty, l.received_qty, l.resellable_qty, l.damaged_qty FROM ord_return_lines l JOIN orders_items i ON i.id = l.item_id WHERE l.return_id = $1 ORDER BY i.sku", [r.id])).rows.map((x: any) => ({ sku: x.sku, title: x.title, qty: x.qty, receivedQty: x.received_qty, resellableQty: x.resellable_qty, damagedQty: x.damaged_qty })) });
export async function requestReturn(pool: Pool, p: Principal, orderId: string, body: unknown, requestId?: string) {
  const b = ReturnIn.parse(body); const oid = uuid(orderId);
  const rh = createHash("sha256").update(JSON.stringify({ g: b.groupId, o: oid, r: b.reason, i: [...b.items].sort((x, y) => (x.sku < y.sku ? -1 : 1)) })).digest("hex");
  const same = async (d: any) => { if (d.order_id !== oid || d.group_id !== b.groupId || (d.request_hash && d.request_hash !== rh)) throw new HttpError(409, "idempotency_conflict", "این کلید برای درخواست دیگری با محتوای متفاوت استفاده شده است."); return { return: await retDto(pool, d), replayed: true }; };
  const dup = (await pool.query<any>("SELECT * FROM ord_returns WHERE requested_by = $1 AND idempotency_key = $2", [p.userId, b.idempotencyKey])).rows[0];
  if (dup) return same(dup);
  try {
    return await tx(pool, async (q) => {
      const g = (await q.query<any>("SELECT g.*, o.user_id FROM orders_groups g JOIN orders_orders o ON o.id = g.order_id WHERE g.id = $1 AND g.order_id = $2 FOR UPDATE", [b.groupId, oid])).rows[0];
      if (!g || g.user_id !== p.userId) throw new HttpError(404, "not_found", "مرسوله پیدا نشد.");
      if (g.shipping_status !== "delivered") throw new HttpError(409, "not_delivered", "مرجوعی فقط پس از تحویل مرسوله ثبت می‌شود.");
      const items = (await q.query<any>("SELECT * FROM orders_items WHERE group_id = $1", [g.id])).rows;
      const used = new Map<string, number>(); // تعداد درگیر در مرجوعی‌های باز/انجام‌شده و بازپرداخت‌های بازگشتی
      for (const r of (await q.query<any>("SELECT l.item_id, SUM(l.qty) AS n FROM ord_return_lines l JOIN ord_returns r ON r.id = l.return_id WHERE r.group_id = $1 AND r.status <> 'rejected' GROUP BY l.item_id", [g.id])).rows) used.set(r.item_id, Number(r.n));
      const id = randomUUID();
      await q.query("INSERT INTO ord_returns(id, order_id, group_id, reason, requested_by, idempotency_key, request_hash) VALUES ($1,$2,$3,$4,$5,$6,$7)", [id, oid, g.id, b.reason, p.userId, b.idempotencyKey, rh]);
      const seen = new Set<string>();
      for (const x of b.items) {
        const it = items.find((i: any) => i.sku === x.sku); if (!it) throw new HttpError(400, "unknown_item", "کالا در این مرسوله نیست.", { sku: x.sku });
        if (seen.has(it.id)) throw new HttpError(400, "duplicate_item", "کالای تکراری."); seen.add(it.id);
        if ((used.get(it.id) ?? 0) + x.qty > it.qty) throw new HttpError(409, "return_qty_exceeds", "تعداد مرجوعی از تعداد سفارش بیشتر است.", { sku: x.sku });
        await q.query("INSERT INTO ord_return_lines(return_id, item_id, qty) VALUES ($1,$2,$3)", [id, it.id, x.qty]);
      }
      await audit(q, { actor: p.userId, action: "return.requested", entity: "return", entityId: id, after: { group: g.number }, requestId });
      return { return: await retDto(q, (await q.query<any>("SELECT * FROM ord_returns WHERE id = $1", [id])).rows[0]), replayed: false };
    });
  } catch (e) { if (isDuplicateKey(e)) { const d = (await pool.query<any>("SELECT * FROM ord_returns WHERE requested_by = $1 AND idempotency_key = $2", [p.userId, b.idempotencyKey])).rows[0]; if (d) return same(d); } throw e; }
}
export async function listReturns(pool: Pool, p: Principal, scope: "mine" | "panel") {
  let rows: any[];
  if (scope === "mine") rows = (await pool.query<any>("SELECT r.* FROM ord_returns r JOIN orders_orders o ON o.id = r.order_id WHERE o.user_id = $1 ORDER BY r.created_at DESC LIMIT 100", [p.userId])).rows;
  else if (p.isAdmin) rows = (await pool.query<any>("SELECT * FROM ord_returns ORDER BY created_at DESC LIMIT 200")).rows;
  else if (p.sellerIds.length) rows = (await pool.query<any>(`SELECT r.* FROM ord_returns r JOIN orders_groups g ON g.id = r.group_id WHERE g.seller_id IN (${p.sellerIds.map((_, i) => `$${i + 1}`).join(",")}) ORDER BY r.created_at DESC LIMIT 200`, p.sellerIds)).rows;
  else throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  return Promise.all(rows.map((r) => retDto(pool, r)));
}
const NEXT: Record<string, { from: string[]; to: string }> = { approve: { from: ["requested"], to: "approved" }, reject: { from: ["requested"], to: "rejected" }, receive: { from: ["approved"], to: "received" }, close: { from: ["received"], to: "closed" } };
export const InspectIn = z.object({ note: z.string().trim().min(3).max(300).optional(), lines: z.array(z.object({ sku: z.string().trim().min(1).max(60), received: z.number().int().min(0).max(99), resellable: z.number().int().min(0).max(99) }).strict()).max(50).optional(), resolution: z.enum(["refund", "no_refund"]).optional() }).strict();
/** مراحل: درخواست ← تأیید ← دریافت+بازرسی (افزایش موجودی فقط برای سالم‌ها) ← بستن (مدیر؛ با تعیین تکلیف مالی). */
export async function reviewReturn(pool: Pool, p: Principal, id: string, action: "approve" | "reject" | "receive" | "close", body: unknown, requestId?: string) {
  const b = InspectIn.parse(body ?? {});
  if (action === "reject" && !b.note) throw new HttpError(400, "reason_required", "برای رد، دلیل لازم است.");
  if (action === "close" && !p.isAdmin) throw new HttpError(403, "forbidden", "بستن مرجوعی (پس از تعیین تکلیف مالی) با مدیر است.");
  return tx(pool, async (q) => {
    const r = (await q.query<any>("SELECT r.*, g.seller_id, o.number AS order_number FROM ord_returns r JOIN orders_groups g ON g.id = r.group_id JOIN orders_orders o ON o.id = r.order_id WHERE r.id = $1 FOR UPDATE", [uuid(id)])).rows[0];
    if (!r || (!p.isAdmin && !p.sellerIds.includes(r.seller_id))) throw new HttpError(404, "not_found", "مرجوعی پیدا نشد.");
    const n = NEXT[action]!; if (!n.from.includes(r.status)) throw new HttpError(409, "bad_state", "این کنش برای وضعیت فعلی مرجوعی مجاز نیست.");
    if (action === "receive") {
      const lines = (await q.query<any>("SELECT l.item_id, l.qty, i.sku, i.variant_id FROM ord_return_lines l JOIN orders_items i ON i.id = l.item_id WHERE l.return_id = $1 ORDER BY l.item_id", [r.id])).rows;
      if (!b.lines?.length) throw new HttpError(400, "inspection_required", "برای ثبت دریافت، نتیجهٔ بازرسی هر کالا (دریافتی/سالم) لازم است.");
      const seen = new Set<string>();
      for (const x of b.lines) {
        const l = lines.find((y: any) => y.sku === x.sku); if (!l) throw new HttpError(400, "unknown_item", "کالا در این مرجوعی نیست.", { sku: x.sku });
        if (seen.has(x.sku)) throw new HttpError(400, "duplicate_item", "کالای تکراری."); seen.add(x.sku);
        if (x.received > l.qty) throw new HttpError(409, "received_exceeds", "تعداد دریافتی از تعداد مرجوعی بیشتر است.", { sku: x.sku });
        if (x.resellable > x.received) throw new HttpError(400, "resellable_exceeds", "تعداد سالم از تعداد دریافتی بیشتر است.", { sku: x.sku });
      }
      for (const x of b.lines) {
        const l = lines.find((y: any) => y.sku === x.sku)!;
        await q.query("UPDATE ord_return_lines SET received_qty = $3, resellable_qty = $4, damaged_qty = $5 WHERE return_id = $1 AND item_id = $2", [r.id, l.item_id, x.received, x.resellable, x.received - x.resellable]);
        if (x.resellable > 0) await stock.adjust(q, l.variant_id, x.resellable, { reason: "برگشت کالای سالم مرجوعی " + r.order_number, ref: r.order_number, actor: p.userId });
      }
      await q.query("UPDATE ord_returns SET inspected_at = UTC_TIMESTAMP(6), inspected_by = $2 WHERE id = $1", [r.id, p.userId]);
    }
    let resolution: string | null = null;
    if (action === "close") {
      resolution = b.resolution ?? null; if (!resolution) throw new HttpError(400, "resolution_required", "برای بستن مرجوعی، نتیجهٔ مالی (بازپرداخت یا بدون بازپرداخت) باید مشخص شود.");
      const refunded = BigInt(((await q.query<any>("SELECT COALESCE(SUM(amount_rial),0) AS n FROM pay_refunds WHERE return_id = $1", [r.id])).rows[0]).n);
      if (resolution === "refund" && refunded <= 0n) throw new HttpError(409, "refund_required", "این مرجوعی «بازپرداخت» ثبت شده ولی هنوز بازپرداختی به آن وصل نشده است.");
      if (resolution === "no_refund" && (!b.note || refunded > 0n)) throw new HttpError(409, "resolution_mismatch", refunded > 0n ? "برای مرجوعی دارای بازپرداخت نمی‌توان «بدون بازپرداخت» ثبت کرد." : "برای «بدون بازپرداخت» توضیح لازم است.");
    }
    await q.query("UPDATE ord_returns SET status = $2, review_note = COALESCE($3, review_note), reviewed_by = $4, reviewed_at = UTC_TIMESTAMP(6), resolution = COALESCE($5, resolution) WHERE id = $1", [r.id, n.to, b.note ?? null, p.userId, resolution]);
    await audit(q, { actor: p.userId, action: "return." + action, entity: "return", entityId: r.id, after: { status: n.to, resolution }, requestId });
    return { return: await retDto(q, (await q.query<any>("SELECT * FROM ord_returns WHERE id = $1", [r.id])).rows[0]) };
  });
}

/** شمارش دقیق و قابل‌ردیابی هر کالا: سفارش‌شده/ارسال‌شده/لغوشده/مرجوعی/دریافتی/دوباره‌قابل‌فروش/معیوب. */
export async function groupQuantities(pool: Pool, p: Principal, groupId: string) {
  const g = await lockGroup(pool, p, uuid(groupId));
  const items = (await pool.query<any>("SELECT id, sku, title, qty FROM orders_items WHERE group_id = $1 ORDER BY sku", [g.id])).rows;
  const shipped = g.shipping_status !== "not_shipped";
  const out = [];
  for (const it of items) {
    const cancelled = Number(((await pool.query<any>("SELECT COALESCE(SUM(l.qty),0) AS n FROM pay_refund_lines l WHERE l.item_id = $1 AND l.restocked = 'released'", [it.id])).rows[0]).n);
    const ret = (await pool.query<any>("SELECT COALESCE(SUM(l.qty),0) AS q, COALESCE(SUM(l.received_qty),0) AS r, COALESCE(SUM(l.resellable_qty),0) AS s, COALESCE(SUM(l.damaged_qty),0) AS d FROM ord_return_lines l JOIN ord_returns r ON r.id = l.return_id WHERE l.item_id = $1 AND r.status <> 'rejected'", [it.id])).rows[0];
    out.push({ sku: it.sku, title: it.title, ordered: it.qty, shipped: shipped ? it.qty - cancelled : 0, cancelled, returnRequested: Number(ret.q), received: Number(ret.r), resellable: Number(ret.s), damaged: Number(ret.d) });
  }
  return { groupId: g.id, items: out };
}
/** رفع مغایرت: ثبت جداگانه (یادداشت‌ها فقط‌افزودنی‌اند)؛ تا رفع نشود، مرسوله از تسویه کنار می‌ماند. */
export async function resolveDiscrepancy(pool: Pool, p: Principal, noteId: string, body: unknown, requestId?: string) {
  if (!p.isAdmin) throw new HttpError(403, "forbidden", "رفع مغایرت با مدیر است.");
  const b = z.object({ resolution: z.string().trim().min(5).max(300) }).strict().parse(body);
  const nid = z.coerce.number().int().positive().safeParse(noteId); if (!nid.success) throw new HttpError(404, "not_found", "پیدا نشد.");
  return tx(pool, async (q) => {
    const n = (await q.query<any>("SELECT id, kind FROM ord_notes WHERE id = $1", [nid.data])).rows[0]; if (!n || n.kind !== "discrepancy") throw new HttpError(404, "not_found", "مغایرت پیدا نشد.");
    try { await q.query("INSERT INTO ord_discrepancy_resolutions(note_id, resolved_by, resolution) VALUES ($1,$2,$3)", [n.id, p.userId, b.resolution]); } catch (e) { if (isDuplicateKey(e)) throw new HttpError(409, "already_resolved", "این مغایرت قبلاً رفع شده است."); throw e; }
    await audit(q, { actor: p.userId, action: "discrepancy.resolved", entity: "note", entityId: String(n.id), after: { resolution: b.resolution }, requestId }); return { id: String(n.id), resolved: true };
  });
}
