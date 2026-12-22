/**
 * سیاست‌های اتصال‌یافته به تنظیمات نسخه‌دار: مهلت پرداخت مانده، تمدید و رسیدگی به تأخیر؛ نصب.
 * هیچ مقدار پیش‌فرضِ ساختگی نیست: تنظیم تأییدنشده ⇒ بدون مهلت / نصب ارائه‌نشده. رفتار نهایی هرگز «ضبط خودکار بیعانه» یا «لغو خودکار» نیست.
 */
import { z } from "zod";
import { tx, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";
import { getSetting, getSettingInt, getSettingRef } from "../settings/service.js";
import { orderDue } from "../payments/plan.js";

const DAY = 86400_000;
export type OverdueAction = "manual_review" | "notify_only";

const intOf = (v: string | null) => { const n = v === null ? NaN : Number(v); return Number.isInteger(n) ? n : 0; };
/** هنگام ثبت سفارش: شرایط مؤثر آن لحظه (مهلت پرداخت مانده/تأخیر/اقدام و مهلت نگهداشت تسویهٔ هر مرسوله) با شمارهٔ نسخهٔ تنظیم ثبت می‌شود.
 *  دو سیاست مستقل‌اند: تغییر بعدی تنظیم عمومی، شرایط سفارش قبلی را بی‌صدا عوض نمی‌کند. */
export async function captureAcceptedTerms(q: Queryable, orderId: string, now = new Date()) {
  const [due, grace, act, hold] = [await getSettingRef(q, "deposit_remaining_due_days", now), await getSettingRef(q, "deposit_remaining_grace_days", now), await getSettingRef(q, "deposit_overdue_action", now), await getSettingRef(q, "settlement_hold_days", now)];
  const ref = `due@v${due.version};grace@v${grace.version};action@v${act.version}`;
  await q.query("UPDATE orders_orders SET terms_captured_at = $2, terms_remaining_due_days = $3, terms_remaining_grace_days = $4, terms_remaining_action = $5, terms_remaining_ref = $6 WHERE id = $1", [orderId, now, intOf(due.value), intOf(grace.value), (act.value ?? "manual_review"), ref]);
  await q.query("UPDATE orders_groups SET hold_days_snapshot = $2, hold_terms_ref = $3 WHERE order_id = $1", [orderId, intOf(hold.value), `hold@v${hold.version}`]);
}

/** پس از موفقیت پرداخت بیعانه: مهلت‌ها با «شرایط پذیرفته‌شدهٔ همان سفارش» (ثبت‌شده هنگام ثبت) از لحظهٔ دریافت بیعانه محاسبه می‌شود.
 *  سفارش‌های قدیمی بدون snapshot شرایط، از تنظیم مؤثر همان لحظه می‌خوانند (سازگاری با دادهٔ پیش از مهاجرت ۰۰۲۱). */
export async function snapshotRemaining(q: Queryable, orderId: string, now = new Date()) {
  const o = (await q.query<any>("SELECT payment_status, remaining_policy, terms_captured_at, terms_remaining_due_days, terms_remaining_grace_days, terms_remaining_action FROM orders_orders WHERE id = $1 FOR UPDATE", [orderId])).rows[0];
  if (!o || o.remaining_policy || o.payment_status !== "deposit_paid") return;
  const accepted = !!o.terms_captured_at;
  const due = accepted ? Number(o.terms_remaining_due_days) : await getSettingInt(q, "deposit_remaining_due_days", 0, now);
  if (!due) { await q.query("UPDATE orders_orders SET remaining_policy = 'none' WHERE id = $1", [orderId]); return; }
  const grace = accepted ? Number(o.terms_remaining_grace_days) : await getSettingInt(q, "deposit_remaining_grace_days", 0, now);
  const act = (accepted ? o.terms_remaining_action : ((await getSetting(q, "deposit_overdue_action", now)) ?? "manual_review")) as OverdueAction;
  const dueAt = new Date(now.getTime() + due * DAY), graceUntil = new Date(dueAt.getTime() + grace * DAY);
  await q.query("UPDATE orders_orders SET remaining_policy = 'timed', remaining_due_at = $2, remaining_grace_until = $3, remaining_action = $4, remaining_state = 'pending' WHERE id = $1", [orderId, dueAt, graceUntil, act]);
  await audit(q, { actor: null, action: "order.remaining_deadline_set", entity: "order", entityId: orderId, after: { dueAt: dueAt.toISOString(), graceUntil: graceUntil.toISOString(), action: act } });
}

const stateAt = (o: { remaining_due_at: Date | string; remaining_grace_until: Date | string }, now: Date) =>
  now.getTime() <= new Date(o.remaining_due_at).getTime() ? "pending" : now.getTime() <= new Date(o.remaining_grace_until).getTime() ? "grace" : "overdue";

/** job: وضعیت مهلت را به‌روز می‌کند (pending → grace → overdue). هیچ‌وقت بیعانه را ضبط یا سفارش را لغو نمی‌کند؛ idempotent. */
export async function processOverdueRemaining(pool: Pool, opts: { limit?: number; now?: Date } = {}) {
  const now = opts.now ?? new Date(); const out = { checked: 0, grace: 0, overdue: 0 };
  const ids = (await pool.query<{ id: string }>("SELECT id FROM orders_orders WHERE status = 'placed' AND payment_status = 'deposit_paid' AND remaining_policy = 'timed' AND remaining_state IN ('pending','grace') AND remaining_due_at < $1 ORDER BY remaining_due_at LIMIT " + Math.min(opts.limit ?? 200, 1000), [now])).rows;
  for (const { id } of ids) await tx(pool, async (q) => {
    const o = (await q.query<any>("SELECT * FROM orders_orders WHERE id = $1 FOR UPDATE", [id])).rows[0]; if (!o || o.status !== "placed" || o.payment_status !== "deposit_paid" || !["pending", "grace"].includes(o.remaining_state)) return;
    out.checked++; const st = stateAt(o, now); if (st === o.remaining_state || st === "pending") return;
    if (st === "grace") { await q.query("UPDATE orders_orders SET remaining_state = 'grace' WHERE id = $1", [id]); out.grace++; await audit(q, { actor: null, action: "order.remaining_grace", entity: "order", entityId: id }); return; }
    await q.query("UPDATE orders_orders SET remaining_state = 'overdue', remaining_overdue_at = $2 WHERE id = $1", [id, now]); out.overdue++;
    // manual_review: در صف بازبینی مدیر دیده می‌شود؛ notify_only: فقط ثبت رویداد. در هر دو حالت بیعانه سر جایش می‌ماند و پرداخت مانده همچنان ممکن است.
    await audit(q, { actor: null, action: "order.remaining_overdue", entity: "order", entityId: id, after: { action: o.remaining_action, depositForfeited: false } });
  });
  return out;
}

export const ExtendIn = z.object({ days: z.number().int().min(1).max(365), reason: z.string().trim().min(5).max(300) }).strict();
/** تمدید دستیِ مدیر با دلیل؛ مهلت و مهلت تأخیر هر دو جابه‌جا می‌شوند و حالت به pending برمی‌گردد. */
export async function extendRemaining(pool: Pool, p: Principal, orderId: string, body: unknown, requestId?: string) {
  if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); const b = ExtendIn.parse(body);
  return tx(pool, async (q) => {
    const o = (await q.query<any>("SELECT * FROM orders_orders WHERE id = $1 FOR UPDATE", [orderId])).rows[0]; if (!o) throw new HttpError(404, "not_found", "سفارش پیدا نشد.");
    if (o.status !== "placed" || o.payment_status !== "deposit_paid" || o.remaining_policy !== "timed") throw new HttpError(409, "no_remaining_deadline", "این سفارش مهلت مانده‌ای برای تمدید ندارد.");
    const base = Math.max(new Date(o.remaining_due_at).getTime(), Date.now());
    const dueAt = new Date(base + b.days * DAY), graceUntil = new Date(dueAt.getTime() + (new Date(o.remaining_grace_until).getTime() - new Date(o.remaining_due_at).getTime()));
    await q.query("UPDATE orders_orders SET remaining_due_at = $2, remaining_grace_until = $3, remaining_extended_days = remaining_extended_days + $4, remaining_state = 'pending', remaining_overdue_at = NULL WHERE id = $1", [orderId, dueAt, graceUntil, b.days]);
    await audit(q, { actor: p.userId, action: "order.remaining_extended", entity: "order", entityId: orderId, before: { dueAt: new Date(o.remaining_due_at).toISOString(), state: o.remaining_state }, after: { dueAt: dueAt.toISOString(), days: b.days, reason: b.reason }, requestId });
    return { dueAt: dueAt.toISOString(), graceUntil: graceUntil.toISOString(), extendedDays: Number(o.remaining_extended_days) + b.days, state: "pending" };
  });
}
export async function listOverdue(pool: Pool, p: Principal) {
  if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  const rows = (await pool.query<any>("SELECT id, number, total_rial, paid_rial, remaining_due_at, remaining_grace_until, remaining_action, remaining_state, remaining_overdue_at, remaining_extended_days FROM orders_orders WHERE remaining_state IN ('grace','overdue') AND payment_status = 'deposit_paid' AND status = 'placed' ORDER BY remaining_due_at LIMIT 200")).rows;
  const gs = rows.length ? (await pool.query<any>(`SELECT order_id, total_rial, paid_rial, refunded_rial, adjusted_rial, reversed_rial, fulfillment_status FROM orders_groups WHERE order_id IN (${rows.map((_, i) => "$" + (i + 1)).join(",")})`, rows.map((r) => r.id))).rows : [];
  return rows.map((r) => ({ id: r.id, number: r.number, due: String(orderDue(gs.filter((g: any) => g.order_id === r.id))), dueAt: new Date(r.remaining_due_at).toISOString(), graceUntil: new Date(r.remaining_grace_until).toISOString(), state: r.remaining_state, action: r.remaining_action, extendedDays: Number(r.remaining_extended_days), needsReview: r.remaining_state === "overdue" && r.remaining_action === "manual_review" }));
}
/** DTO نمایشی برای مشتری/فروشنده/مدیر. وضعیت زنده از ساعت محاسبه می‌شود تا تا اجرای job هم درست دیده شود. */
export function remainingDto(o: any, now = new Date()) {
  if (o.remaining_policy !== "timed" || o.payment_status !== "deposit_paid" || o.status !== "placed") return null;
  return { dueAt: new Date(o.remaining_due_at).toISOString(), graceUntil: new Date(o.remaining_grace_until).toISOString(), state: stateAt(o, now), action: o.remaining_action as OverdueAction, extendedDays: Number(o.remaining_extended_days), depositForfeited: false };
}

// ── نصب ──
export async function installationPolicy(q: Queryable) {
  const policy = (await getSetting(q, "installation_policy")) ?? "not_offered"; const terms = (await getSetting(q, "installation_terms")) ?? "";
  const price = policy === "fixed_price" ? await getSettingInt(q, "installation_price_rial", 0) : 0;
  const ok = policy !== "not_offered" && terms.trim().length >= 10 && (policy !== "fixed_price" || price > 0);
  return { policy: ok ? policy : "not_offered", priceRial: ok && policy === "fixed_price" ? String(price) : null, terms: ok ? terms : null, collectedByPlatform: false,
    reason: ok || policy === "not_offered" ? null : "installation_terms_or_price_missing" };
}
/** هنگام ثبت سفارش: درخواست نصب فقط طبق سیاست مؤثر پذیرفته می‌شود و قیمت/شرایط همان لحظه روی سفارش snapshot می‌شود. */
export async function snapshotInstallation(q: Queryable, orderId: string, requested: boolean) {
  if (!requested) return;
  const pol = await installationPolicy(q);
  if (pol.policy === "not_offered") throw new HttpError(409, pol.reason ? "installation_not_ready" : "installation_not_offered", pol.reason ? "نصب هنوز کامل تنظیم نشده است (شرایط/قیمت)." : "نصب در حال حاضر ارائه نمی‌شود.");
  await q.query("UPDATE orders_orders SET installation_policy = $2, installation_price_rial = $3, installation_terms = $4 WHERE id = $1", [orderId, pol.policy, pol.priceRial, pol.terms]);
}
export const installationDto = (o: any) => o.installation_requested ? { policy: o.installation_policy ?? null, priceRial: o.installation_price_rial === null || o.installation_price_rial === undefined ? null : String(o.installation_price_rial), terms: o.installation_terms ?? null, chargedInOrder: false, note: "هزینهٔ نصب در مبلغ سفارش و تسویهٔ پلتفرم نیست؛ طبق شرایط بالا جداگانه هماهنگ می‌شود." } : null;
export async function installationSettlementSnapshot(q: Queryable, groupIds: string[]) {
  if (!groupIds.length) return null;
  const rows = (await q.query<any>(`SELECT o.installation_policy AS p, COUNT(*) AS n FROM orders_groups g JOIN orders_orders o ON o.id = g.order_id WHERE g.id IN (${groupIds.map((_, i) => "$" + (i + 1)).join(",")}) AND o.installation_requested = 1 GROUP BY o.installation_policy`, groupIds)).rows;
  return JSON.stringify({ collectedByPlatform: false, orders: Object.fromEntries(rows.map((r) => [r.p ?? "unknown", Number(r.n)])) });
}
