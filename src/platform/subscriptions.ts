/** زیرساخت اشتراک فروشندگان — فقط sandbox: طرح، دوره، صورتحساب، سررسید، تمدید و لغو. هیچ پرداخت واقعی وجود ندارد (پرداخت صورتحساب = ثبت sandbox مدیر).
 *  مبلغ‌ها «پیشنهادی»اند؛ طرح فقط با تأیید صریح مدیر «فعال» می‌شود. فروش واقعی (subscription_sales_enabled) همچنان خاموش و غیرقابل‌فعال‌سازی است.
 *  این ماژول subscription_state و commission_bp فروشنده را تغییر نمی‌دهد (SUB-03: اشتراک و کمیسیون مستقل‌اند). */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { tx, type Pool } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";

const need = (p: Principal) => { if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); };
const ID = (v: unknown) => { const x = z.string().uuid().safeParse(v); if (!x.success) throw new HttpError(404, "not_found", "پیدا نشد."); return x.data; };
const DAY = 86_400_000;
export const PlanIn = z.object({ code: z.string().regex(/^[a-z0-9][a-z0-9-]{1,29}$/), title: z.string().trim().min(2).max(100), priceRial: z.string().regex(/^(0|[1-9]\d{0,11})$/), periodDays: z.number().int().min(1).max(3660), features: z.string().trim().max(1000).default("") }).strict();
const planDto = (r: any) => ({ id: r.id, code: r.code, title: r.title, priceRial: String(r.price_rial), periodDays: Number(r.period_days), features: r.features, status: r.status as string, proposed: r.status === "proposed" });
export async function listPlans(pool: Pool, p: Principal) { need(p); return { plans: (await pool.query<any>("SELECT * FROM sub_plans ORDER BY created_at, code")).rows.map(planDto) }; }
export async function createPlan(pool: Pool, p: Principal, body: unknown, requestId?: string) {
  need(p); const b = PlanIn.parse(body); const id = randomUUID();
  try { await tx(pool, async (q) => { await q.query("INSERT INTO sub_plans(id, code, title, price_rial, period_days, features) VALUES ($1,$2,$3,$4,$5,$6)", [id, b.code, b.title, b.priceRial, b.periodDays, b.features]); await audit(q, { actor: p.userId, action: "subscription.plan_created", entity: "plan", entityId: id, after: b, requestId }); }); }
  catch (e: any) { if (e?.code === "ER_DUP_ENTRY") throw new HttpError(409, "duplicate_code", "این کد طرح قبلاً ثبت شده است."); throw e; }
  return { id };
}
/** فعال‌سازی طرح = تأیید قیمت و دوره توسط مدیر؛ بدون confirm=true رد می‌شود. طرحِ دارای اشتراک فعال را نمی‌توان بایگانی کرد. */
export async function setPlanStatus(pool: Pool, p: Principal, id: string, body: unknown, requestId?: string) {
  need(p); const b = z.object({ status: z.enum(["active", "archived"]), confirm: z.boolean().default(false) }).strict().parse(body);
  if (b.status === "active" && !b.confirm) throw new HttpError(409, "confirm_required", "فعال‌سازی طرح یعنی تأیید مبلغ و دوره؛ confirm لازم است.");
  return tx(pool, async (q) => {
    const r = (await q.query<any>("SELECT * FROM sub_plans WHERE id = $1 FOR UPDATE", [ID(id)])).rows[0]; if (!r) throw new HttpError(404, "not_found", "پیدا نشد.");
    if (b.status === "archived") { const n = Number((await q.query<any>("SELECT COUNT(*) n FROM sub_subscriptions WHERE plan_id = $1 AND status = 'active'", [id])).rows[0].n); if (n) throw new HttpError(409, "plan_in_use", "این طرح اشتراک فعال دارد."); }
    await q.query("UPDATE sub_plans SET status = $2 WHERE id = $1", [id, b.status]); await audit(q, { actor: p.userId, action: "subscription.plan_status", entity: "plan", entityId: id, before: { status: r.status }, after: { status: b.status }, requestId });
    return { id, status: b.status };
  });
}
const invDto = (r: any) => ({ id: r.id, amountRial: String(r.amount_rial), periodStart: r.period_start, periodEnd: r.period_end, dueAt: r.due_at, status: r.status as string, paidAt: r.paid_at ?? null, sandbox: true });
async function view(pool: Pool, sellerId: string) {
  const s = (await pool.query<any>("SELECT u.*, p.code, p.title, u.price_rial AS price_rial_snap, u.period_days AS period_days_snap FROM sub_subscriptions u JOIN sub_plans p ON p.id = u.plan_id WHERE u.seller_id = $1 ORDER BY u.created_at DESC, u.id LIMIT 1", [sellerId])).rows[0];
  const invoices = (await pool.query<any>("SELECT * FROM sub_invoices WHERE seller_id = $1 ORDER BY period_start DESC, id LIMIT 50", [sellerId])).rows.map(invDto);
  return { sandbox: true, salesEnabled: false, subscription: s ? { id: s.id, status: s.status as string, plan: { code: s.plan_code ?? s.code, title: s.plan_title ?? s.title, priceRial: String(s.price_rial_snap ?? s.price_rial), periodDays: Number(s.period_days_snap ?? s.period_days), terms: s.terms ?? "" }, periodStart: s.period_start, periodEnd: s.period_end, autoRenew: !!s.auto_renew, cancelledAt: s.cancelled_at ?? null } : null, invoices };
}
export async function sellerView(pool: Pool, p: Principal, sellerId: string) { if (!p.isAdmin && !p.sellerIds.includes(sellerId)) throw new HttpError(403, "forbidden", "دسترسی ندارید."); return view(pool, ID(sellerId)); }
/** شروع اشتراک sandbox: فقط طرح فعال؛ هر فروشنده حداکثر یک اشتراک فعال (قید یکتایی دیتابیس)؛ صورتحسابِ دورهٔ اول یک‌بار ساخته می‌شود. */
export async function startSubscription(pool: Pool, p: Principal, sellerId: string, body: unknown, requestId?: string, now = new Date()) {
  need(p); const b = z.object({ planCode: z.string().max(30), dueDays: z.number().int().min(0).max(60).default(7) }).strict().parse(body);
  try {
    await tx(pool, async (q) => {
      const s = (await q.query<any>("SELECT id, kind FROM sellers_sellers WHERE id = $1 FOR UPDATE", [ID(sellerId)])).rows[0]; if (!s) throw new HttpError(404, "not_found", "پیدا نشد.");
      if (s.kind === "platform") throw new HttpError(409, "platform_exempt", "فروشندهٔ خود پلتفرم اشتراک ندارد.");
      const pl = (await q.query<any>("SELECT * FROM sub_plans WHERE code = $1", [b.planCode])).rows[0]; if (!pl) throw new HttpError(404, "not_found", "طرح پیدا نشد.");
      if (pl.status !== "active") throw new HttpError(409, "plan_not_active", "این طرح هنوز توسط مدیر تأیید و فعال نشده است.");
      if ((await q.query("SELECT 1 FROM sub_subscriptions WHERE seller_id = $1 AND status = 'active'", [sellerId])).rows[0]) throw new HttpError(409, "already_subscribed", "این فروشنده اشتراک فعال دارد.");
      const id = randomUUID(); const end = new Date(now.getTime() + Number(pl.period_days) * DAY);
      await q.query("INSERT INTO sub_subscriptions(id, seller_id, plan_id, period_start, period_end, plan_code, plan_title, price_rial, period_days, terms) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)", [id, sellerId, pl.id, now, end, pl.code, pl.title, pl.price_rial, pl.period_days, pl.features]); // قیمت/دوره/شرایط در لحظهٔ شروع snapshot می‌شود
      await q.query("INSERT INTO sub_invoices(id, subscription_id, seller_id, amount_rial, period_start, period_end, due_at) VALUES ($1,$2,$3,$4,$5,$6,$7)", [randomUUID(), id, sellerId, pl.price_rial, now, end, new Date(now.getTime() + b.dueDays * DAY)]);
      await audit(q, { actor: p.userId, action: "subscription.started", entity: "subscription", entityId: id, after: { sellerId, plan: b.planCode, sandbox: true }, requestId });
    });
  } catch (e: any) { if (e?.code === "ER_DUP_ENTRY") throw new HttpError(409, "already_subscribed", "این فروشنده اشتراک فعال دارد."); throw e; }
  return view(pool, sellerId);
}
/** پرداخت sandbox صورتحساب (فقط مدیر؛ بدون هیچ انتقال وجه). تکرار = بی‌اثر. */
export async function sandboxPay(pool: Pool, p: Principal, invoiceId: string, requestId?: string, now = new Date()) {
  need(p);
  return tx(pool, async (q) => {
    const i = (await q.query<any>("SELECT * FROM sub_invoices WHERE id = $1 FOR UPDATE", [ID(invoiceId)])).rows[0]; if (!i) throw new HttpError(404, "not_found", "پیدا نشد.");
    if (i.status === "paid") return { id: i.id, status: "paid", replayed: true };
    if (i.status === "void") throw new HttpError(409, "void", "این صورتحساب باطل شده است.");
    await q.query("UPDATE sub_invoices SET status = 'paid', paid_at = $2 WHERE id = $1", [i.id, now]);
    await audit(q, { actor: p.userId, action: "subscription.invoice_paid_sandbox", entity: "invoice", entityId: i.id, after: { amountRial: String(i.amount_rial), sandbox: true }, requestId });
    return { id: i.id, status: "paid", replayed: false };
  });
}
/** لغو: فروشندهٔ همان اشتراک یا مدیر. اشتراک تا پایان دوره فعال می‌ماند و تمدید خودکار خاموش می‌شود؛ تکرار بی‌اثر. */
export async function cancel(pool: Pool, p: Principal, sellerId: string, requestId?: string) {
  if (!p.isAdmin && !p.sellerIds.includes(sellerId)) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  await tx(pool, async (q) => {
    const s = (await q.query<any>("SELECT * FROM sub_subscriptions WHERE seller_id = $1 AND status = 'active' FOR UPDATE", [ID(sellerId)])).rows[0]; if (!s) throw new HttpError(404, "not_found", "اشتراک فعالی وجود ندارد.");
    if (!s.cancelled_at) { await q.query("UPDATE sub_subscriptions SET auto_renew = 0, cancelled_at = CURRENT_TIMESTAMP(6) WHERE id = $1", [s.id]); await audit(q, { actor: p.userId, action: "subscription.cancel_requested", entity: "subscription", entityId: s.id, requestId }); }
  });
  return view(pool, sellerId);
}
/** کار زمان‌بندی‌شده: اشتراک‌های سررسیدشده را تمدید یا منقضی می‌کند. تمدید فقط وقتی انجام می‌شود که صورتحساب دورهٔ جاری پرداخت‌شده و لغو ثبت نشده باشد؛
 *  صورتحساب دورهٔ بعد با کلید یکتای (اشتراک، شروع دوره) فقط یک‌بار ساخته می‌شود؛ اجرای تکراری/هم‌زمان اثر دوم ندارد. انقضا سابقهٔ مالی را حذف نمی‌کند. */
export async function renewDue(pool: Pool, now = new Date(), limit = 100) {
  const ids = (await pool.query<any>("SELECT id FROM sub_subscriptions WHERE status = 'active' AND period_end <= $1 ORDER BY period_end, id LIMIT $2", [now, limit])).rows.map((r) => r.id as string);
  let renewed = 0, expired = 0, cancelled = 0;
  for (const id of ids) {
    await tx(pool, async (q) => {
      const s = (await q.query<any>("SELECT u.*, sl.kind AS seller_kind FROM sub_subscriptions u JOIN sellers_sellers sl ON sl.id = u.seller_id WHERE u.id = $1 AND u.status = 'active' AND u.period_end <= $2 FOR UPDATE", [id, now])).rows[0]; if (!s) return;
      const paid = (await q.query("SELECT 1 FROM sub_invoices WHERE subscription_id = $1 AND period_start = $2 AND status = 'paid'", [id, s.period_start])).rows[0];
      if (s.seller_kind === "platform") return; // فروشگاه خود پلتفرم معاف است: صورتحسابی ساخته نمی‌شود
      if (s.cancelled_at || !s.auto_renew) { await q.query("UPDATE sub_subscriptions SET status = 'cancelled' WHERE id = $1", [id]); cancelled++; return; }
      if (!paid) { await q.query("UPDATE sub_subscriptions SET status = 'expired' WHERE id = $1", [id]); await q.query("UPDATE sub_invoices SET status = 'void' WHERE subscription_id = $1 AND period_start = $2 AND status = 'open'", [id, s.period_start]); expired++; return; }
      const end = new Date(new Date(s.period_end).getTime() + Number(s.period_days) * DAY);
      await q.query("UPDATE sub_subscriptions SET period_start = period_end, period_end = $2 WHERE id = $1", [id, end]);
      await q.query("INSERT INTO sub_invoices(id, subscription_id, seller_id, amount_rial, period_start, period_end, due_at) VALUES ($1,$2,$3,$4,$5,$6,$7)", [randomUUID(), id, s.seller_id, s.price_rial, s.period_end, end, new Date(new Date(s.period_end).getTime() + 7 * DAY)]);
      renewed++;
    });
  }
  return { renewed, expired, cancelled };
}
