/**
 * پرداخت sandbox، بازپرداخت و دفتر مالی (ADR-031). اصول:
 * - مبلغ فقط از سرور (planFor)؛ ورودی کلاینت = نوع پرداخت + کلید idempotency.
 * - هر سفارش حداکثر یک پرداخت فعال (یکتایی DB). اعمال نتیجه با قفل سفارش و idempotent است (دوبار callback = یک بار اثر).
 * - پرداخت موفق پس از بسته‌شدن سفارش یا مازاد بر بدهی: به گروه‌ها اعمال نمی‌شود و در unapplied_funds می‌ماند (بازگشت با مرجع ثبت می‌شود).
 * - کمیسیون به‌صورت تجمعی-نسبی تخصیص می‌یابد تا مجموع دقیقاً برابر کمیسیون snapshot شود (بدون خطای گرد کردن انباشته).
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isDuplicateKey, tx, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";
import * as stock from "../inventory/stock.js";
import { assertSettlementGate, evaluateGate } from "../sellers/activation.js";
import { expireStaleOrders } from "../orders/service.js";
import type { AppConfig } from "../shared/config.js";
import { gatewayFor } from "./gateway.js";
import { planFor } from "./plan.js";
import { post, sellerPayable } from "./ledger.js";

const s = (v: unknown) => String(v);
export const PAYMENT_WINDOW_MINUTES = 15;
const KEY = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
export const StartIn = z.object({ kind: z.enum(["deposit", "full", "remaining"]), idempotencyKey: KEY }).strict();
export const RefundIn = z.object({
  groupId: z.string().uuid(), idempotencyKey: KEY, reason: z.string().trim().min(5).max(300),
  amount: z.union([z.string().regex(/^[1-9]\d{0,17}$/), z.number().int().positive().max(Number.MAX_SAFE_INTEGER)]).optional(),
  items: z.array(z.object({ sku: z.string().trim().min(1).max(60), qty: z.number().int().min(1).max(99) }).strict()).max(50).optional(),
}).strict();

const uuid = (v: string) => { const x = z.string().uuid().safeParse(v); if (!x.success) throw new HttpError(404, "not_found", "پیدا نشد."); return x.data; };
const cum = (total: bigint, num: bigint, den: bigint) => (den === 0n ? 0n : (total * num) / den);

const paymentDto = (p: any) => ({ id: p.id, orderId: p.order_id, kind: p.kind, amount: s(p.amount_rial), status: p.status, authority: p.authority, redirectUrl: p.status === "pending" || p.status === "unknown" ? `/pay/sandbox?authority=${p.authority}` : null, late: !!p.late, unapplied: s(p.unapplied_rial), failureCode: p.failure_code, expiresAt: p.expires_at, verifiedAt: p.verified_at });

function groupStatus(g: { total_rial: bigint; paid_rial: bigint; refunded_rial: bigint; deposit_enabled: unknown }) {
  const total = BigInt(g.total_rial), paid = BigInt(g.paid_rial), ref = BigInt(g.refunded_rial);
  if (paid > 0n && ref === paid) return "refunded";
  if (paid === total) return "paid";
  return paid > 0n ? "deposit_paid" : "unpaid";
}
function orderStatus(groups: { payment_status: string }[]) {
  if (groups.every((g) => g.payment_status === "refunded")) return "refunded";
  if (groups.every((g) => g.payment_status === "paid" || g.payment_status === "refunded") && groups.some((g) => g.payment_status === "paid")) return "paid";
  if (groups.some((g) => g.payment_status === "paid" || g.payment_status === "deposit_paid")) return "deposit_paid";
  return "unpaid";
}

async function syncStatuses(q: Queryable, orderId: string) {
  const gs = (await q.query<any>("SELECT id, total_rial, paid_rial, refunded_rial, deposit_enabled FROM orders_groups WHERE order_id = $1 ORDER BY id", [orderId])).rows;
  for (const g of gs) await q.query("UPDATE orders_groups SET payment_status = $2 WHERE id = $1", [g.id, groupStatus(g)]);
  const st = orderStatus(gs.map((g: any) => ({ payment_status: groupStatus(g) })));
  const paid = gs.reduce((n: bigint, g: any) => n + BigInt(g.paid_rial), 0n), ref = gs.reduce((n: bigint, g: any) => n + BigInt(g.refunded_rial), 0n);
  await q.query("UPDATE orders_orders SET payment_status = $2, paid_rial = $3, refunded_rial = $4 WHERE id = $1", [orderId, st, paid, ref]);
}

/* ───────── شروع پرداخت ───────── */
export async function startPayment(pool: Pool, cfg: AppConfig, p: Principal, orderId: string, body: unknown, requestId?: string) {
  const b = StartIn.parse(body); const oid = uuid(orderId); const gw = gatewayFor(cfg);
  const mine = (await pool.query<{ user_id: string }>("SELECT user_id FROM orders_orders WHERE id = $1", [oid])).rows[0];
  if (!mine || mine.user_id !== p.userId) throw new HttpError(404, "not_found", "سفارش پیدا نشد.");
  await expireStaleOrders(pool, { id: oid }); // مسیر حساس: سفارش سررسیدشده پیش از هر پرداخت منقضی می‌شود
  try {
    return await tx(pool, async (q) => {
      const o = (await q.query<any>("SELECT * FROM orders_orders WHERE id = $1 FOR UPDATE", [oid])).rows[0]!;
      const dup = (await q.query<any>("SELECT * FROM pay_payments WHERE user_id = $1 AND idempotency_key = $2", [p.userId, b.idempotencyKey])).rows[0];
      if (dup) { if (dup.order_id !== oid || dup.kind !== b.kind) throw new HttpError(409, "idempotency_conflict", "این کلید برای درخواست دیگری استفاده شده است."); return { payment: paymentDto(dup), replayed: true }; }
      if (o.status !== "placed") throw new HttpError(409, "order_closed", o.status === "expired" ? "مهلت رزرو سفارش تمام شده است." : "سفارش بسته شده است.");
      if ((await q.query("SELECT 1 FROM pay_payments WHERE order_id = $1 AND active = 1", [oid])).rowCount) throw new HttpError(409, "payment_in_progress", "پرداخت دیگری برای این سفارش در جریان است.");
      const groups = (await q.query<any>("SELECT * FROM orders_groups WHERE order_id = $1 ORDER BY id FOR UPDATE", [oid])).rows;
      const plan = planFor(groups, b.kind, BigInt(o.paid_rial), BigInt(o.refunded_rial));
      if (!plan.length) throw new HttpError(409, "nothing_due", "برای این نوع پرداخت مبلغی قابل دریافت نیست.");
      const amount = plan.reduce((n, x) => n + x.amount, 0n);
      const id = randomUUID(), authority = gw.newAuthority();
      await q.query("INSERT INTO pay_payments(id, order_id, user_id, kind, amount_rial, status, active, adapter, authority, idempotency_key, expires_at) VALUES ($1,$2,$3,$4,$5,'pending',1,$6,$7,$8, DATE_ADD(UTC_TIMESTAMP(6), INTERVAL $9 MINUTE))", [id, oid, p.userId, b.kind, amount, gw.name, authority, b.idempotencyKey, PAYMENT_WINDOW_MINUTES]);
      for (const x of plan) await q.query("INSERT INTO pay_allocations(payment_id, group_id, amount_rial) VALUES ($1,$2,$3)", [id, x.groupId, x.amount]);
      await audit(q, { actor: p.userId, action: "payment.started", entity: "payment", entityId: id, after: { order: o.number, kind: b.kind, amount: s(amount) }, requestId });
      return { payment: paymentDto((await q.query<any>("SELECT * FROM pay_payments WHERE id = $1", [id])).rows[0]), replayed: false };
    });
  } catch (e) {
    if (isDuplicateKey(e)) { // رقابت: همان کلید یا پرداخت فعال هم‌زمان
      const dup = (await pool.query<any>("SELECT * FROM pay_payments WHERE user_id = $1 AND idempotency_key = $2", [p.userId, b.idempotencyKey])).rows[0];
      if (dup && dup.order_id === oid && dup.kind === b.kind) return { payment: paymentDto(dup), replayed: true };
      throw new HttpError(409, "payment_in_progress", "پرداخت دیگری برای این سفارش در جریان است.");
    }
    throw e;
  }
}

/* ───────── درگاه sandbox: ثبت تصمیم کاربر ───────── */
export async function sandboxInfo(pool: Pool, cfg: AppConfig, p: Principal, authority: string) {
  if (cfg.PAYMENT_ADAPTER !== "sandbox") throw new HttpError(404, "not_found", "پیدا نشد.");
  const r = (await pool.query<any>("SELECT pp.*, o.number FROM pay_payments pp JOIN orders_orders o ON o.id = pp.order_id WHERE pp.authority = $1", [authority])).rows[0];
  if (!r || r.user_id !== p.userId) throw new HttpError(404, "not_found", "پرداخت پیدا نشد.");
  return { payment: paymentDto(r), orderNumber: r.number, orderId: r.order_id };
}
export async function sandboxDecide(pool: Pool, cfg: AppConfig, p: Principal, authority: string, body: unknown) {
  const b = z.object({ outcome: z.enum(["success", "failed", "timeout"]) }).strict().parse(body);
  const info = await sandboxInfo(pool, cfg, p, authority);
  if (info.payment.status !== "pending" && info.payment.status !== "unknown") throw new HttpError(409, "payment_closed", "این پرداخت دیگر باز نیست.");
  try { await pool.query("INSERT INTO pay_sandbox_decisions(authority, outcome) VALUES ($1,$2)", [authority, b.outcome]); }
  catch (e) { if (!isDuplicateKey(e)) throw e; throw new HttpError(409, "already_decided", "برای این پرداخت قبلاً تصمیم ثبت شده است."); }
  return { ok: true };
}

/* ───────── callback / تطبیق ───────── */
async function applySuccess(pool: Pool, paymentId: string, ref: string | undefined, requestId?: string) {
  return tx(pool, async (q) => {
    const peek = (await q.query<{ order_id: string }>("SELECT order_id FROM pay_payments WHERE id = $1", [paymentId])).rows[0]!;
    const o = (await q.query<any>("SELECT * FROM orders_orders WHERE id = $1 FOR UPDATE", [peek.order_id])).rows[0]!;
    const pay = (await q.query<any>("SELECT * FROM pay_payments WHERE id = $1 FOR UPDATE", [paymentId])).rows[0]!;
    if (pay.status === "succeeded") return false; // callback تکراری: بی‌اثر
    const groups = (await q.query<any>("SELECT * FROM orders_groups WHERE order_id = $1 ORDER BY id FOR UPDATE", [o.id])).rows;
    const allocs = (await q.query<{ group_id: string; amount_rial: bigint }>("SELECT group_id, amount_rial FROM pay_allocations WHERE payment_id = $1 ORDER BY group_id", [paymentId])).rows;
    const open = o.status === "placed";
    const lines: Parameters<typeof post>[4] = []; let applied = 0n;
    for (const a of allocs) {
      const g = groups.find((x: any) => x.id === a.group_id)!; const want = BigInt(a.amount_rial);
      const use = open ? (want < BigInt(g.total_rial) - BigInt(g.paid_rial) ? want : BigInt(g.total_rial) - BigInt(g.paid_rial)) : 0n;
      if (use <= 0n) continue;
      const after = BigInt(g.paid_rial) + use;
      const commPart = cum(BigInt(g.commission_rial), after, BigInt(g.total_rial)) - BigInt(g.commission_paid_rial);
      await q.query("UPDATE orders_groups SET paid_rial = paid_rial + $2, commission_paid_rial = commission_paid_rial + $3 WHERE id = $1", [g.id, use, commPart]);
      lines.push({ account: "seller_payable", sellerId: g.seller_id, groupId: g.id, credit: use - commPart }, { account: "platform_commission", groupId: g.id, credit: commPart });
      applied += use;
    }
    const total = BigInt(pay.amount_rial), unapplied = total - applied;
    lines.push({ account: "gateway_funds", debit: total }, { account: "unapplied_funds", credit: unapplied });
    await post(q, "payment", paymentId, `پرداخت ${pay.kind} سفارش ${o.number}`, lines);
    await q.query("UPDATE pay_payments SET status = 'succeeded', active = NULL, gateway_ref = $2, verified_at = UTC_TIMESTAMP(6), late = $3, unapplied_rial = $4, failure_code = $5 WHERE id = $1", [paymentId, ref ?? null, open && unapplied === 0n ? 0 : 1, unapplied, unapplied > 0n ? (open ? "excess_not_applied" : "order_closed") : null]);
    await syncStatuses(q, o.id);
    await audit(q, { actor: null, action: "payment.succeeded", entity: "payment", entityId: paymentId, after: { order: o.number, amount: s(total), applied: s(applied), unapplied: s(unapplied) }, requestId });
    return true;
  });
}
async function markClosed(pool: Pool, paymentId: string, status: "failed" | "expired", code: string) {
  await tx(pool, async (q) => {
    const peek = (await q.query<{ order_id: string }>("SELECT order_id FROM pay_payments WHERE id = $1", [paymentId])).rows[0]!;
    await q.query("SELECT id FROM orders_orders WHERE id = $1 FOR UPDATE", [peek.order_id]);
    const pay = (await q.query<any>("SELECT status FROM pay_payments WHERE id = $1 FOR UPDATE", [paymentId])).rows[0]!;
    if (pay.status === "succeeded" || pay.status === "failed" || pay.status === "expired" && status === "expired") return;
    await q.query("UPDATE pay_payments SET status = $2, active = NULL, failure_code = $3 WHERE id = $1", [paymentId, status, code]);
    await audit(q, { actor: null, action: "payment." + status, entity: "payment", entityId: paymentId, after: { code } });
  });
}

/** تأیید یک پرداخت از درگاه و اعمال نتیجه. idempotent و امن برای فراخوانی همزمان. */
export async function reconcilePayment(pool: Pool, cfg: AppConfig, paymentId: string, requestId?: string) {
  const gw = gatewayFor(cfg);
  const pay = (await pool.query<any>("SELECT * FROM pay_payments WHERE id = $1", [paymentId])).rows[0];
  if (!pay) throw new HttpError(404, "not_found", "پرداخت پیدا نشد.");
  if (pay.status === "succeeded" || pay.status === "failed" || pay.status === "cancelled") return paymentDto(pay);
  const v = await gw.verify(pool, pay.authority, BigInt(pay.amount_rial));
  const overdue = new Date(pay.expires_at).getTime() <= Date.now();
  if (v.state === "paid") {
    if (v.amount !== undefined && v.amount !== BigInt(pay.amount_rial)) await markClosed(pool, paymentId, "failed", "amount_mismatch");
    else await applySuccess(pool, paymentId, v.ref, requestId);
  } else if (v.state === "failed") await markClosed(pool, paymentId, "failed", "gateway_declined");
  else if (overdue) await markClosed(pool, paymentId, "expired", v.state === "unknown" ? "unknown_at_expiry" : "no_result_at_expiry");
  else if (v.state === "unknown" && pay.status === "pending") await pool.query("UPDATE pay_payments SET status = 'unknown' WHERE id = $1 AND status = 'pending'", [paymentId]);
  return paymentDto((await pool.query<any>("SELECT * FROM pay_payments WHERE id = $1", [paymentId])).rows[0]);
}
export async function callback(pool: Pool, cfg: AppConfig, authority: string, requestId?: string) {
  const pay = (await pool.query<any>("SELECT id, order_id FROM pay_payments WHERE authority = $1", [String(authority).slice(0, 64)])).rows[0];
  if (!pay) throw new HttpError(404, "not_found", "پرداخت پیدا نشد.");
  return { payment: await reconcilePayment(pool, cfg, pay.id, requestId), orderId: pay.order_id };
}
/** job زمان‌بندی‌شده: پرداخت‌های بازِ سررسیدشده/نامعلوم را دوباره از درگاه می‌پرسد. */
export async function reconcileOpenPayments(pool: Pool, cfg: AppConfig, opts: { limit?: number } = {}) {
  const ids = (await pool.query<{ id: string }>("SELECT id FROM pay_payments WHERE status IN ('pending','unknown') ORDER BY created_at LIMIT $1", [opts.limit ?? 100])).rows;
  const out = { checked: 0, succeeded: 0, failed: 0, expired: 0, open: 0 };
  for (const { id } of ids) { const r = await reconcilePayment(pool, cfg, id); out.checked++; if (r.status === "succeeded") out.succeeded++; else if (r.status === "failed") out.failed++; else if (r.status === "expired") out.expired++; else out.open++; }
  return out;
}

export async function listPayments(pool: Pool, p: Principal, orderId: string) {
  const oid = uuid(orderId); const o = (await pool.query<{ user_id: string }>("SELECT user_id FROM orders_orders WHERE id = $1", [oid])).rows[0];
  if (!o || (o.user_id !== p.userId && !p.isAdmin)) throw new HttpError(404, "not_found", "سفارش پیدا نشد.");
  return (await pool.query<any>("SELECT * FROM pay_payments WHERE order_id = $1 ORDER BY created_at, id", [oid])).rows.map(paymentDto);
}
export async function returnUnapplied(pool: Pool, p: Principal, paymentId: string, body: unknown, requestId?: string) {
  const b = z.object({ reference: z.string().trim().min(3).max(80) }).strict().parse(body);
  await tx(pool, async (q) => {
    const pay = (await q.query<any>("SELECT * FROM pay_payments WHERE id = $1 FOR UPDATE", [uuid(paymentId)])).rows[0];
    if (!pay) throw new HttpError(404, "not_found", "پرداخت پیدا نشد.");
    if (BigInt(pay.unapplied_rial) <= 0n) throw new HttpError(409, "nothing_unapplied", "مبلغ اعمال‌نشده‌ای وجود ندارد.");
    if (pay.unapplied_returned_at) return;
    await post(q, "unapplied_return", pay.id, "بازگشت وجه اعمال‌نشده", [{ account: "unapplied_funds", debit: BigInt(pay.unapplied_rial) }, { account: "gateway_funds", credit: BigInt(pay.unapplied_rial) }]);
    await q.query("UPDATE pay_payments SET unapplied_returned_at = UTC_TIMESTAMP(6), unapplied_ref = $2 WHERE id = $1", [pay.id, b.reference]);
    await audit(q, { actor: p.userId, action: "payment.unapplied_returned", entity: "payment", entityId: pay.id, after: { amount: s(pay.unapplied_rial), reference: b.reference }, requestId });
  });
  return { ok: true };
}

/* ───────── بازپرداخت (مدیر) ───────── */
export async function refund(pool: Pool, p: Principal, orderId: string, body: unknown, requestId?: string) {
  const b = RefundIn.parse(body); const oid = uuid(orderId);
  const find = async (q: Queryable) => (await q.query<any>("SELECT * FROM pay_refunds WHERE order_id = $1 AND idempotency_key = $2", [oid, b.idempotencyKey])).rows[0];
  const dto = (r: any) => ({ id: r.id, groupId: r.group_id, amount: s(r.amount_rial), commissionPart: s(r.commission_part), sellerPart: s(r.seller_part), reason: r.reason });
  const again = await find(pool); if (again) { if (again.group_id !== b.groupId) throw new HttpError(409, "idempotency_conflict", "این کلید برای درخواست دیگری استفاده شده است."); return { refund: dto(again), replayed: true }; }
  try {
    const r = await tx(pool, async (q) => {
      const o = (await q.query<any>("SELECT * FROM orders_orders WHERE id = $1 FOR UPDATE", [oid])).rows[0];
      if (!o) throw new HttpError(404, "not_found", "سفارش پیدا نشد.");
      const g = (await q.query<any>("SELECT * FROM orders_groups WHERE id = $1 AND order_id = $2 FOR UPDATE", [b.groupId, oid])).rows[0];
      if (!g) throw new HttpError(404, "not_found", "مرسوله پیدا نشد.");
      const paid = BigInt(g.paid_rial), refunded = BigInt(g.refunded_rial), avail = paid - refunded;
      if (avail <= 0n) throw new HttpError(409, "nothing_refundable", "مبلغ قابل بازپرداختی برای این مرسوله وجود ندارد.");
      const amount = b.amount === undefined ? avail : BigInt(b.amount);
      if (amount > avail) throw new HttpError(409, "refund_exceeds_paid", "مبلغ بازپرداخت از مبلغ پرداخت‌شدهٔ باقی‌مانده بیشتر است.", { refundable: s(avail) });
      const after = refunded + amount;
      let cPart = cum(BigInt(g.commission_paid_rial), after, paid) - BigInt(g.commission_refunded_rial);
      if (cPart < 0n) cPart = 0n; if (cPart > amount) cPart = amount; if (cPart > BigInt(g.commission_paid_rial) - BigInt(g.commission_refunded_rial)) cPart = BigInt(g.commission_paid_rial) - BigInt(g.commission_refunded_rial);
      const sPart = amount - cPart;
      const id = randomUUID();
      await q.query("INSERT INTO pay_refunds(id, order_id, group_id, kind, amount_rial, commission_part, seller_part, reason, idempotency_key, actor_id) VALUES ($1,$2,$3,'admin',$4,$5,$6,$7,$8,$9)", [id, oid, g.id, amount, cPart, sPart, b.reason, b.idempotencyKey, p.userId]);
      // اثر موجودی: ردیف‌های مشخص‌شده، یا (در بازپرداخت کامل مرسولهٔ ارسال‌نشده) همهٔ ردیف‌های باقی‌مانده
      const items = (await q.query<any>("SELECT * FROM orders_items WHERE group_id = $1 ORDER BY id", [g.id])).rows;
      const done = new Map((await q.query<{ item_id: string; n: bigint }>("SELECT l.item_id, SUM(l.qty) AS n FROM pay_refund_lines l JOIN pay_refunds r ON r.id = l.refund_id WHERE r.group_id = $1 GROUP BY l.item_id", [g.id])).rows.map((x) => [x.item_id, Number(x.n)]));
      const shipped = g.shipping_status !== "not_shipped"; const reserved = g.fulfillment_status !== "cancelled" && !shipped;
      const full = after === paid;
      const want: { item: any; qty: number }[] = [];
      if (b.items?.length) for (const x of b.items) { const it = items.find((i: any) => i.sku === x.sku); if (!it) throw new HttpError(400, "unknown_item", "کالا در این مرسوله نیست.", { sku: x.sku }); want.push({ item: it, qty: x.qty }); }
      else if (full && reserved) for (const it of items) want.push({ item: it, qty: it.qty - (done.get(it.id) ?? 0) });
      const seen = new Set<string>();
      for (const w of want) {
        if (w.qty <= 0) continue; if (seen.has(w.item.id)) throw new HttpError(400, "duplicate_item", "کالای تکراری در فهرست."); seen.add(w.item.id);
        if ((done.get(w.item.id) ?? 0) + w.qty > w.item.qty) throw new HttpError(409, "refund_qty_exceeds", "تعداد بازپرداختی از تعداد سفارش بیشتر است.", { sku: w.item.sku });
        let mode: "released" | "returned" | "none" = "none";
        if (shipped) { await stock.adjust(q, w.item.variant_id, w.qty, { reason: "برگشت کالا " + o.number, ref: o.number, actor: p.userId }); mode = "returned"; }
        else if (reserved) { await stock.release(q, w.item.variant_id, w.qty, { reason: "بازپرداخت " + o.number, ref: o.number, actor: p.userId }); mode = "released"; }
        await q.query("INSERT INTO pay_refund_lines(refund_id, item_id, qty, restocked) VALUES ($1,$2,$3,$4)", [id, w.item.id, w.qty, mode]);
      }
      await q.query("UPDATE orders_groups SET refunded_rial = $2, commission_refunded_rial = commission_refunded_rial + $3 WHERE id = $1", [g.id, after, cPart]);
      await post(q, "refund", id, `بازپرداخت سفارش ${o.number}`, [{ account: "seller_payable", sellerId: g.seller_id, groupId: g.id, debit: sPart }, { account: "platform_commission", groupId: g.id, debit: cPart }, { account: "gateway_funds", credit: amount }]);
      if (full && reserved) await q.query("UPDATE orders_groups SET fulfillment_status = 'cancelled' WHERE id = $1", [g.id]);
      await syncStatuses(q, oid);
      const left = (await q.query<{ n: bigint }>("SELECT COUNT(*) AS n FROM orders_groups WHERE order_id = $1 AND fulfillment_status <> 'cancelled'", [oid])).rows[0]!;
      if (BigInt(left.n) === 0n && o.status === "placed") await q.query("UPDATE orders_orders SET status = 'cancelled', cancelled_at = UTC_TIMESTAMP(6) WHERE id = $1", [oid]);
      await audit(q, { actor: p.userId, action: "order.refunded", entity: "order", entityId: oid, after: { group: g.number, amount: s(amount), commission: s(cPart), seller: s(sPart) }, reason: b.reason, requestId });
      return (await q.query<any>("SELECT * FROM pay_refunds WHERE id = $1", [id])).rows[0];
    });
    return { refund: dto(r), replayed: false };
  } catch (e) { if (isDuplicateKey(e)) { const r = await find(pool); if (r) return { refund: dto(r), replayed: true }; } throw e; }
}

/* ───────── تسویهٔ فروشنده ───────── */
const ELIGIBLE = `SELECT g.id, g.number, g.order_id, (g.paid_rial - g.commission_paid_rial - (g.refunded_rial - g.commission_refunded_rial)) AS net
  FROM orders_groups g WHERE g.seller_id = $1 AND g.payment_status = 'paid' AND g.shipping_status = 'delivered' AND g.fulfillment_status <> 'cancelled'
  AND NOT EXISTS (SELECT 1 FROM fin_settlement_items i WHERE i.group_id = g.id AND i.active = 1) ORDER BY g.number`;

export async function settlementPreview(q: Queryable, sellerId: string) {
  const gate = await evaluateGate(q, sellerId);
  const groups = (await q.query<any>(ELIGIBLE, [sellerId])).rows.filter((r) => BigInt(r.net) > 0n);
  const eligible = groups.reduce((n, r) => n + BigInt(r.net), 0n);
  const payable = await sellerPayable(q, sellerId);
  const inFlight = BigInt((await q.query<{ n: bigint | null }>("SELECT COALESCE(SUM(amount_rial),0) AS n FROM fin_settlements WHERE seller_id = $1 AND status IN ('requested','approved')", [sellerId])).rows[0]!.n ?? 0n);
  const free = payable - inFlight; const settleable = eligible < (free > 0n ? free : 0n) ? eligible : (free > 0n ? free : 0n);
  return { dryRun: true, settlementAllowed: gate.settlement.ok, blockers: gate.settlement.ok ? [] : gate.settlement.reasons, sellerPayable: s(payable), inFlight: s(inFlight), eligible: s(eligible), settleable: s(settleable), groups: groups.map((r) => ({ id: r.id, number: r.number, net: s(r.net) })) };
}
const settlementDto = (r: any) => ({ id: r.id, sellerId: r.seller_id, status: r.status, amount: s(r.amount_rial), requestedBy: r.requested_by, reviewedBy: r.reviewed_by, rejectReason: r.reject_reason, payoutRef: r.payout_ref, paidAt: r.paid_at, createdAt: r.created_at });

export async function requestSettlement(pool: Pool, p: Principal, sellerId: string, body: unknown, requestId?: string) {
  const b = z.object({ idempotencyKey: KEY }).strict().parse(body);
  const dup = (await pool.query<any>("SELECT * FROM fin_settlements WHERE seller_id = $1 AND idempotency_key = $2", [sellerId, b.idempotencyKey])).rows[0];
  if (dup) return { settlement: settlementDto(dup), replayed: true };
  try {
    return await tx(pool, async (q) => {
      await q.query("SELECT id FROM sellers_sellers WHERE id = $1 FOR UPDATE", [sellerId]); // سریال‌سازی درخواست‌های هم‌زمان یک فروشنده
      await assertSettlementGate(q, sellerId);
      const pv = await settlementPreview(q, sellerId);
      let cap = BigInt(pv.settleable); const chosen: { id: string; net: bigint }[] = [];
      for (const g of pv.groups) { const n = BigInt(g.net); if (n <= cap) { chosen.push({ id: g.id, net: n }); cap -= n; } }
      const amount = chosen.reduce((n, x) => n + x.net, 0n);
      if (amount <= 0n) throw new HttpError(409, "nothing_settleable", "مبلغی برای تسویه آماده نیست.");
      const id = randomUUID();
      await q.query("INSERT INTO fin_settlements(id, seller_id, amount_rial, idempotency_key, requested_by) VALUES ($1,$2,$3,$4,$5)", [id, sellerId, amount, b.idempotencyKey, p.userId]);
      for (const c of chosen) await q.query("INSERT INTO fin_settlement_items(settlement_id, group_id, amount_rial, active) VALUES ($1,$2,$3,1)", [id, c.id, c.net]);
      await audit(q, { actor: p.userId, action: "settlement.requested", entity: "settlement", entityId: id, after: { seller: sellerId, amount: s(amount), groups: chosen.length }, requestId });
      return { settlement: settlementDto((await q.query<any>("SELECT * FROM fin_settlements WHERE id = $1", [id])).rows[0]), replayed: false };
    });
  } catch (e) { if (isDuplicateKey(e)) { const d = (await pool.query<any>("SELECT * FROM fin_settlements WHERE seller_id = $1 AND idempotency_key = $2", [sellerId, b.idempotencyKey])).rows[0]; if (d) return { settlement: settlementDto(d), replayed: true }; throw new HttpError(409, "settlement_conflict", "بخشی از مرسوله‌ها هم‌زمان در تسویهٔ دیگری قرار گرفت؛ دوباره تلاش کن."); } throw e; }
}
export async function listSettlements(pool: Pool, filter: { sellerId?: string; status?: string }) {
  const w: string[] = [], a: unknown[] = [];
  if (filter.sellerId) { a.push(filter.sellerId); w.push(`seller_id = $${a.length}`); }
  if (filter.status) { if (!["requested", "approved", "rejected", "paid"].includes(filter.status)) throw new HttpError(400, "validation_error", "وضعیت نامعتبر است."); a.push(filter.status); w.push(`status = $${a.length}`); }
  return (await pool.query<any>(`SELECT * FROM fin_settlements ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY created_at DESC, id LIMIT 200`, a)).rows.map(settlementDto);
}
export async function reviewSettlement(pool: Pool, p: Principal, id: string, action: "approve" | "reject" | "pay", body: unknown, requestId?: string) {
  const b = z.object({ reason: z.string().trim().min(5).max(300).optional(), payoutRef: z.string().trim().min(3).max(80).optional() }).strict().parse(body ?? {});
  return tx(pool, async (q) => {
    const st = (await q.query<any>("SELECT * FROM fin_settlements WHERE id = $1 FOR UPDATE", [uuid(id)])).rows[0];
    if (!st) throw new HttpError(404, "not_found", "تسویه پیدا نشد.");
    const items = (await q.query<any>("SELECT group_id, amount_rial FROM fin_settlement_items WHERE settlement_id = $1", [st.id])).rows;
    if (action === "approve") {
      if (st.status !== "requested") throw new HttpError(409, "bad_state", "فقط درخواست‌های بازِ تسویه تأیید می‌شوند.");
      if (st.requested_by === p.userId) throw new HttpError(409, "self_review", "درخواست‌دهنده نمی‌تواند تسویهٔ خودش را تأیید کند.");
      await assertSettlementGate(q, st.seller_id);
      await q.query("UPDATE fin_settlements SET status = 'approved', reviewed_by = $2, reviewed_at = UTC_TIMESTAMP(6) WHERE id = $1", [st.id, p.userId]);
    } else if (action === "reject") {
      if (st.status !== "requested" && st.status !== "approved") throw new HttpError(409, "bad_state", "این تسویه قابل رد نیست.");
      if (!b.reason) throw new HttpError(400, "reason_required", "برای رد، دلیل لازم است.");
      await q.query("UPDATE fin_settlements SET status = 'rejected', reviewed_by = $2, reviewed_at = UTC_TIMESTAMP(6), reject_reason = $3 WHERE id = $1", [st.id, p.userId, b.reason]);
      await q.query("UPDATE fin_settlement_items SET active = NULL WHERE settlement_id = $1", [st.id]);
    } else {
      if (st.status !== "approved") throw new HttpError(409, "bad_state", "فقط تسویهٔ تأییدشده پرداخت می‌شود.");
      if (!b.payoutRef) throw new HttpError(400, "reference_required", "شمارهٔ مرجع پرداخت (آزمایشی) لازم است.");
      await assertSettlementGate(q, st.seller_id);
      const amount = BigInt(st.amount_rial);
      if ((await sellerPayable(q, st.seller_id)) < amount) throw new HttpError(409, "insufficient_payable", "مانده طلب فروشنده از مبلغ تسویه کمتر است (بازپرداخت پس از درخواست).");
      await post(q, "payout", st.id, "تسویهٔ آزمایشی فروشنده (sandbox، بدون وجه واقعی)", [{ account: "seller_payable", sellerId: st.seller_id, debit: amount }, { account: "gateway_funds", credit: amount }]);
      await q.query("UPDATE fin_settlements SET status = 'paid', paid_at = UTC_TIMESTAMP(6), payout_ref = $2 WHERE id = $1", [st.id, b.payoutRef]);
    }
    await audit(q, { actor: p.userId, action: "settlement." + action, entity: "settlement", entityId: st.id, after: { amount: s(st.amount_rial), groups: items.length }, reason: b.reason, requestId });
    return { settlement: settlementDto((await q.query<any>("SELECT * FROM fin_settlements WHERE id = $1", [st.id])).rows[0]) };
  });
}
