/** فهرست‌های فقط‌خواندنیِ مدیر از دادهٔ واقعی: ممیزی، کاربران، مشتریان. شمارهٔ موبایل همیشه ماسک می‌شود. */
import { z } from "zod";
import type { Pool } from "../db/pool.js";
import { HttpError, type Principal } from "../iam/service.js";

const need = (p: Principal) => { if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); };
const mask = (m: string) => (m && m.length === 11 ? `${m.slice(0, 4)}***${m.slice(7)}` : "—");
const Q = z.object({ entity: z.string().max(100).optional(), action: z.string().max(100).optional(), beforeId: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(200).default(50) });

export async function auditList(pool: Pool, p: Principal, query: unknown) {
  need(p); const q = Q.parse(query); const w: string[] = []; const a: unknown[] = [];
  if (q.entity) { a.push(q.entity); w.push(`entity = $${a.length}`); }
  if (q.action) { a.push(q.action + "%"); w.push(`action LIKE $${a.length}`); }
  if (q.beforeId) { a.push(q.beforeId); w.push(`id < $${a.length}`); }
  const rows = (await pool.query<any>(`SELECT id, occurred_at, actor_type, actor_id, action, entity, entity_id, reason, request_id FROM ops_audit_log ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY id DESC LIMIT ${q.limit + 1}`, a)).rows;
  const more = rows.length > q.limit; const items = rows.slice(0, q.limit).map((r) => ({ id: String(r.id), at: r.occurred_at, actorType: r.actor_type, actorId: r.actor_id, action: r.action, entity: r.entity, entityId: r.entity_id, reason: r.reason, requestId: r.request_id }));
  return { items, nextBeforeId: more ? items[items.length - 1]!.id : null };
}
export async function usersList(pool: Pool, p: Principal) {
  need(p);
  const rows = (await pool.query<any>("SELECT u.id, u.mobile, u.display_name, u.status, u.created_at, u.last_login_at, GROUP_CONCAT(r.role ORDER BY r.role) AS roles FROM iam_users u LEFT JOIN iam_user_roles r ON r.user_id = u.id GROUP BY u.id ORDER BY u.created_at DESC, u.id LIMIT 500")).rows;
  return { users: rows.map((r) => ({ id: r.id, mobile: mask(r.mobile), name: r.display_name, status: r.status, roles: r.roles ? String(r.roles).split(",") : [], createdAt: r.created_at, lastLoginAt: r.last_login_at })) };
}
export async function customersList(pool: Pool, p: Principal) {
  need(p);
  const rows = (await pool.query<any>("SELECT u.id, u.mobile, u.display_name, u.status, u.created_at, COUNT(o.id) AS orders, COALESCE(SUM(o.paid_rial),0) AS paid_gross, COALESCE(SUM(o.refunded_rial),0) AS refunded FROM iam_users u JOIN iam_user_roles r ON r.user_id = u.id AND r.role = 'customer' LEFT JOIN orders_orders o ON o.user_id = u.id GROUP BY u.id ORDER BY u.created_at DESC, u.id LIMIT 500")).rows;
  return { customers: rows.map((r) => ({ id: r.id, mobile: mask(r.mobile), name: r.display_name, status: r.status, createdAt: r.created_at, orders: Number(r.orders), paidGrossRial: String(r.paid_gross), refundedRial: String(r.refunded), netReceivedRial: String(BigInt(r.paid_gross) - BigInt(r.refunded)) })) };
}
export async function customerDetail(pool: Pool, p: Principal, id: string) {
  need(p); const u = z.string().uuid().safeParse(id); if (!u.success) throw new HttpError(404, "not_found", "پیدا نشد.");
  const c = (await pool.query<any>("SELECT id, mobile, display_name, status, created_at, last_login_at FROM iam_users WHERE id = $1", [u.data])).rows[0]; if (!c) throw new HttpError(404, "not_found", "مشتری پیدا نشد.");
  const o = (await pool.query<any>("SELECT id, seq, status, payment_status, total_rial, paid_rial, refunded_rial, created_at FROM orders_orders WHERE user_id = $1 ORDER BY seq DESC LIMIT 50", [u.data])).rows;
  return { id: c.id, mobile: mask(c.mobile), name: c.display_name, status: c.status, createdAt: c.created_at, lastLoginAt: c.last_login_at, orders: o.map((x) => ({ id: x.id, seq: String(x.seq), status: x.status, paymentStatus: x.payment_status, totalRial: String(x.total_rial), paidRial: String(x.paid_rial), refundedRial: String(x.refunded_rial), netReceivedRial: String(BigInt(x.paid_rial) - BigInt(x.refunded_rial)), createdAt: x.created_at })) };
}
