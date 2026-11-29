/** گزارش‌های مدیر از دادهٔ واقعی سفارش/پرداخت (همه BigInt ریال؛ بازهٔ زمانی بر پایهٔ UTC). هیچ عددی تخمینی یا نمونه نیست. */
import { z } from "zod";
import type { Pool } from "../db/pool.js";
import { HttpError, type Principal } from "../iam/service.js";

const D = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const RangeIn = z.object({ from: D.optional(), to: D.optional() });
const s = (v: unknown) => String(v ?? 0);
export async function salesReport(pool: Pool, p: Principal, query: unknown) {
  if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  const r = RangeIn.parse(query); const day = 86400_000;
  const to = r.to ? new Date(r.to + "T00:00:00Z") : new Date(Math.floor(Date.now() / day) * day); const from = r.from ? new Date(r.from + "T00:00:00Z") : new Date(to.getTime() - 29 * day);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) throw new HttpError(400, "bad_range", "بازهٔ زمانی نامعتبر است.");
  if (to.getTime() - from.getTime() > 366 * day) throw new HttpError(400, "range_too_long", "حداکثر بازهٔ گزارش ۳۶۶ روز است.");
  const end = new Date(to.getTime() + day); const a = [from, end];
  const o = (await pool.query<any>("SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN status='placed' THEN 1 ELSE 0 END),0) placed, COALESCE(SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END),0) cancelled, COALESCE(SUM(CASE WHEN payment_status='paid' THEN 1 ELSE 0 END),0) paid_full, COALESCE(SUM(CASE WHEN payment_status='deposit_paid' THEN 1 ELSE 0 END),0) deposit_only, COALESCE(SUM(paid_rial),0) paid, COALESCE(SUM(refunded_rial),0) refunded, COALESCE(SUM(total_rial),0) total FROM orders_orders WHERE created_at >= $1 AND created_at < $2", a)).rows[0];
  const c = (await pool.query<any>("SELECT COALESCE(SUM(g.commission_paid_rial - g.commission_refunded_rial),0) commission FROM orders_groups g JOIN orders_orders x ON x.id = g.order_id WHERE x.created_at >= $1 AND x.created_at < $2", a)).rows[0];
  const sellers = (await pool.query<any>("SELECT g.seller_name name, COUNT(*) groups_n, COALESCE(SUM(g.paid_rial),0) paid, COALESCE(SUM(g.refunded_rial),0) refunded, COALESCE(SUM(g.commission_paid_rial - g.commission_refunded_rial),0) commission FROM orders_groups g JOIN orders_orders x ON x.id = g.order_id WHERE x.created_at >= $1 AND x.created_at < $2 AND x.status <> 'cancelled' GROUP BY g.seller_id, g.seller_name ORDER BY paid DESC LIMIT 50", a)).rows;
  const top = (await pool.query<any>("SELECT i.title, SUM(i.qty) qty, SUM(i.line_total_rial) revenue FROM orders_items i JOIN orders_groups g ON g.id = i.group_id JOIN orders_orders x ON x.id = g.order_id WHERE x.created_at >= $1 AND x.created_at < $2 AND g.payment_status = 'paid' AND g.fulfillment_status <> 'cancelled' GROUP BY i.product_slug, i.title ORDER BY revenue DESC, qty DESC LIMIT 10", a)).rows;
  const daily = (await pool.query<any>("SELECT DATE(created_at) d, COUNT(*) n, COALESCE(SUM(paid_rial),0) paid FROM orders_orders WHERE created_at >= $1 AND created_at < $2 GROUP BY DATE(created_at) ORDER BY d", a)).rows;
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), timezone: "UTC", note: "پرداخت‌ها در درگاه آزمایشی ثبت شده‌اند؛ هیچ وجه واقعی نیست.",
    orders: { total: Number(o.n), placed: Number(o.placed), cancelled: Number(o.cancelled), paidFull: Number(o.paid_full), depositOnly: Number(o.deposit_only) },
    money: { orderedTotal: s(o.total), paid: s(o.paid), refunded: s(o.refunded), net: s(BigInt(o.paid) - BigInt(o.refunded)), platformCommission: s(c.commission) },
    sellers: sellers.map((r) => ({ name: r.name, groups: Number(r.groups_n), paid: s(r.paid), refunded: s(r.refunded), commission: s(r.commission) })),
    topProducts: top.map((r) => ({ title: r.title, qty: Number(r.qty), revenue: s(r.revenue) })),
    daily: daily.map((r) => ({ date: (r.d instanceof Date ? r.d.toISOString() : String(r.d)).slice(0, 10), orders: Number(r.n), paid: s(r.paid) })) };
}
