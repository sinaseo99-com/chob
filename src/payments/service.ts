/**
 * پرداخت sandbox، بازپرداخت و دفتر مالی (ADR-031). اصول:
 * - مبلغ فقط از سرور (planFor)؛ ورودی کلاینت = نوع پرداخت + کلید idempotency.
 * - هر سفارش حداکثر یک پرداخت فعال (یکتایی DB). اعمال نتیجه با قفل سفارش و idempotent است (دوبار callback = یک بار اثر).
 * - پرداخت موفق پس از بسته‌شدن سفارش یا مازاد بر بدهی: به گروه‌ها اعمال نمی‌شود و در unapplied_funds می‌ماند (بازگشت با مرجع ثبت می‌شود).
 * - کمیسیون به‌صورت تجمعی-نسبی تخصیص می‌یابد تا مجموع دقیقاً برابر کمیسیون snapshot شود (بدون خطای گرد کردن انباشته).
 */
import { snapshotRemaining } from "../orders/remaining.js";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { isDuplicateKey, tx, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";
import * as stock from "../inventory/stock.js";
import { expireStaleOrders } from "../orders/service.js";
import type { AppConfig } from "../shared/config.js";
import { gatewayFor } from "./gateway.js";
import { commitment, effectivePaid, groupDue, planFor } from "./plan.js";
import { post, sellerPayable } from "./ledger.js";

const s = (v: unknown) => String(v);
export const PAYMENT_WINDOW_MINUTES = 15;
const KEY = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
export const StartIn = z.object({ kind: z.enum(["deposit", "full", "remaining"]), idempotencyKey: KEY }).strict();
export const RefundIn = z.object({
  groupId: z.string().uuid(), idempotencyKey: KEY, reason: z.string().trim().min(5).max(300),
  amount: z.union([z.string().regex(/^[1-9]\d{0,17}$/), z.number().int().positive().max(Number.MAX_SAFE_INTEGER)]).optional(),
  items: z.array(z.object({ sku: z.string().trim().min(1).max(60), qty: z.number().int().min(1).max(99) }).strict()).max(50).optional(),
  returnId: z.string().uuid().optional(), // بازپرداخت کالا فقط در ارتباط با مرجوعی؛ بدون آن، بازپرداخت مرسولهٔ ارسال‌شده «جبرانی» است و موجودی را تغییر نمی‌دهد
}).strict();
const hashOf = (o: unknown) => createHash("sha256").update(JSON.stringify(o)).digest("hex");

const uuid = (v: string) => { const x = z.string().uuid().safeParse(v); if (!x.success) throw new HttpError(404, "not_found", "پیدا نشد."); return x.data; };
const cum = (total: bigint, num: bigint, den: bigint) => (den === 0n ? 0n : (total * num) / den);

const paymentDto = (p: any) => ({ id: p.id, orderId: p.order_id, kind: p.kind, amount: s(p.amount_rial), status: p.status, authority: p.authority, redirectUrl: p.status === "pending" || p.status === "unknown" ? `/pay/sandbox?authority=${p.authority}` : null, late: !!p.late, unapplied: s(p.unapplied_rial), failureCode: p.failure_code, expiresAt: p.expires_at, verifiedAt: p.verified_at });

function groupStatus(g: { total_rial: bigint; paid_rial: bigint; refunded_rial: bigint; adjusted_rial?: bigint; reversed_rial?: bigint; deposit_enabled: unknown }) {
  const paid = BigInt(g.paid_rial), ref = BigInt(g.refunded_rial), need = commitment(g);
  if (paid > 0n && ref === paid) return "refunded";
  if (need === 0n) return paid > 0n ? "refunded" : "unpaid"; // همهٔ تعهد با لغو/مرجوعی کاسته شده
  if (effectivePaid(g) >= need) return "paid"; // بازپرداخت جبرانی وضعیت «پرداخت‌شده» را عوض نمی‌کند
  return paid > 0n ? "deposit_paid" : "unpaid";
}
function orderStatus(groups: { payment_status: string }[]) {
  if (groups.every((g) => g.payment_status === "refunded")) return "refunded";
  if (groups.every((g) => g.payment_status === "paid" || g.payment_status === "refunded") && groups.some((g) => g.payment_status === "paid")) return "paid";
  if (groups.some((g) => g.payment_status === "paid" || g.payment_status === "deposit_paid")) return "deposit_paid";
  return "unpaid";
}

async function syncStatuses(q: Queryable, orderId: string) {
  const gs = (await q.query<any>("SELECT id, total_rial, paid_rial, refunded_rial, adjusted_rial, reversed_rial, deposit_enabled FROM orders_groups WHERE order_id = $1 ORDER BY id", [orderId])).rows;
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
      const room = groupDue(g); const use = open ? (want < room ? want : room) : 0n; // سقف: تعهد باقی‌مانده پس از تعدیل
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
    await snapshotRemaining(q, o.id);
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
  const rh = hashOf({ g: b.groupId, a: b.amount === undefined ? null : String(b.amount), r: b.reason, i: [...(b.items ?? [])].sort((x, y) => (x.sku < y.sku ? -1 : 1)), t: b.returnId ?? null });
  const same = (r: any) => { if (r.group_id !== b.groupId || (r.request_hash && r.request_hash !== rh)) throw new HttpError(409, "idempotency_conflict", "این کلید برای درخواست دیگری با محتوای متفاوت استفاده شده است."); return { refund: dto(r), replayed: true }; };
  const again = await find(pool); if (again) return same(again);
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
      const shipped = g.shipping_status !== "not_shipped"; const reserved = g.fulfillment_status !== "cancelled" && !shipped;
      let ret: any = null;
      if (b.returnId) {
        ret = (await q.query<any>("SELECT * FROM ord_returns WHERE id = $1 AND group_id = $2 FOR UPDATE", [b.returnId, g.id])).rows[0];
        if (!ret) throw new HttpError(404, "not_found", "مرجوعی این مرسوله پیدا نشد.");
        if (ret.status !== "approved" && ret.status !== "received") throw new HttpError(409, "return_state", "بازپرداخت مرجوعی فقط پس از تأیید آن ممکن است.");
      } else if (shipped && b.items?.length) throw new HttpError(409, "return_required", "برای بازپرداخت کالای ارسال‌شده، مرجوعی تأییدشده لازم است؛ بدون برگشت کالا فقط بازپرداخت جبرانی (بدون اقلام) ممکن است.");
      const full = after === paid;
      const kind = ret ? "goods" : shipped ? "compensation" : (b.items?.length || (full && reserved)) ? "cancel" : "compensation";
      await q.query("INSERT INTO pay_refunds(id, order_id, group_id, kind, amount_rial, commission_part, seller_part, reason, idempotency_key, actor_id, return_id, request_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)", [id, oid, g.id, kind, amount, cPart, sPart, b.reason, b.idempotencyKey, p.userId, ret?.id ?? null, rh]);
      // اثر موجودی: فقط لغو مرسولهٔ ارسال‌نشده رزرو را آزاد می‌کند. برگشت کالا (افزایش موجودی) فقط هنگام «دریافت و بازرسی» مرجوعی رخ می‌دهد، نه با بازپرداخت مالی.
      const items = (await q.query<any>("SELECT * FROM orders_items WHERE group_id = $1 ORDER BY id", [g.id])).rows;
      const done = new Map((await q.query<{ item_id: string; n: bigint }>("SELECT l.item_id, SUM(l.qty) AS n FROM pay_refund_lines l JOIN pay_refunds r ON r.id = l.refund_id WHERE r.group_id = $1 GROUP BY l.item_id", [g.id])).rows.map((x) => [x.item_id, Number(x.n)]));
      const doneRet = ret ? new Map((await q.query<{ item_id: string; n: bigint }>("SELECT l.item_id, SUM(l.qty) AS n FROM pay_refund_lines l JOIN pay_refunds r ON r.id = l.refund_id WHERE r.return_id = $1 GROUP BY l.item_id", [ret.id])).rows.map((x) => [x.item_id, Number(x.n)])) : null;
      const retLines = ret ? new Map((await q.query<any>("SELECT item_id, qty FROM ord_return_lines WHERE return_id = $1", [ret.id])).rows.map((x: any) => [x.item_id, Number(x.qty)])) : null;
      const want: { item: any; qty: number }[] = [];
      if (b.items?.length) for (const x of b.items) { const it = items.find((i: any) => i.sku === x.sku); if (!it) throw new HttpError(400, "unknown_item", "کالا در این مرسوله نیست.", { sku: x.sku }); want.push({ item: it, qty: x.qty }); }
      else if (kind === "cancel" && full && reserved) for (const it of items) want.push({ item: it, qty: it.qty - (done.get(it.id) ?? 0) });
      const seen = new Set<string>();
      for (const w of want) {
        if (w.qty <= 0) continue; if (seen.has(w.item.id)) throw new HttpError(400, "duplicate_item", "کالای تکراری در فهرست."); seen.add(w.item.id);
        if ((done.get(w.item.id) ?? 0) + w.qty > w.item.qty) throw new HttpError(409, "refund_qty_exceeds", "تعداد بازپرداختی از تعداد سفارش بیشتر است.", { sku: w.item.sku });
        if (retLines && ((doneRet!.get(w.item.id) ?? 0) + w.qty > (retLines.get(w.item.id) ?? 0))) throw new HttpError(409, "refund_exceeds_return", "تعداد بازپرداخت از تعداد مرجوعی بیشتر است.", { sku: w.item.sku });
        let mode: "released" | "none" = "none";
        if (kind === "cancel" && reserved) { await stock.release(q, w.item.variant_id, w.qty, { reason: "بازپرداخت " + o.number, ref: o.number, actor: p.userId }); mode = "released"; }
        await q.query("INSERT INTO pay_refund_lines(refund_id, item_id, qty, restocked) VALUES ($1,$2,$3,$4)", [id, w.item.id, w.qty, mode]);
      }
      // اثر مالی مستقل هر نوع: لغو/مرجوعی تعهدِ همان اقلام را کم می‌کند و پرداختِ مربوط را برمی‌گرداند؛ بازپرداخت جبرانی هیچ‌کدام را تغییر نمی‌دهد.
      // total_rial بازنویسی نمی‌شود؛ تعدیل در adjusted_rial و بازگشت پرداخت در reversed_rial ثبت می‌شود (نگاه کنید به plan.ts).
      let adjThis = 0n;
      if (kind === "cancel" || kind === "goods") {
        const room = BigInt(g.total_rial) - BigInt(g.adjusted_rial);
        const touched = want.filter((w) => w.qty > 0);
        const allGone = items.length > 0 && items.every((it: any) => (done.get(it.id) ?? 0) + (touched.find((w) => w.item.id === it.id)?.qty ?? 0) >= it.qty);
        const lineValue = touched.reduce((n, w) => n + BigInt(w.item.unit_price_rial) * BigInt(w.qty), 0n);
        adjThis = touched.length === 0 ? 0n : (allGone || (full && reserved)) ? room : (lineValue < room ? lineValue : room);
      }
      const revThis = amount < adjThis ? amount : adjThis;
      await q.query("UPDATE pay_refunds SET adjusted_rial = $2 WHERE id = $1", [id, adjThis]);
      await q.query("UPDATE orders_groups SET refunded_rial = $2, commission_refunded_rial = commission_refunded_rial + $3, adjusted_rial = adjusted_rial + $4, reversed_rial = reversed_rial + $5 WHERE id = $1", [g.id, after, cPart, adjThis, revThis]);
      await post(q, "refund", id, `بازپرداخت سفارش ${o.number}`, [{ account: "seller_payable", sellerId: g.seller_id, groupId: g.id, debit: sPart }, { account: "platform_commission", groupId: g.id, debit: cPart }, { account: "gateway_funds", credit: amount }]);
      if (full && reserved) await q.query("UPDATE orders_groups SET fulfillment_status = 'cancelled' WHERE id = $1", [g.id]);
      await syncStatuses(q, oid);
      const left = (await q.query<{ n: bigint }>("SELECT COUNT(*) AS n FROM orders_groups WHERE order_id = $1 AND fulfillment_status <> 'cancelled'", [oid])).rows[0]!;
      if (BigInt(left.n) === 0n && o.status === "placed") await q.query("UPDATE orders_orders SET status = 'cancelled', cancelled_at = UTC_TIMESTAMP(6) WHERE id = $1", [oid]);
      await audit(q, { actor: p.userId, action: "order.refunded", entity: "order", entityId: oid, after: { group: g.number, amount: s(amount), commission: s(cPart), seller: s(sPart) }, reason: b.reason, requestId });
      return (await q.query<any>("SELECT * FROM pay_refunds WHERE id = $1", [id])).rows[0];
    });
    return { refund: dto(r), replayed: false };
  } catch (e) { if (isDuplicateKey(e)) { const r = await find(pool); if (r) return same(r); } throw e; }
}

export { settlementPreview, settlementDetail, requestSettlement, listSettlements, reviewSettlement } from "./settlement.js";
