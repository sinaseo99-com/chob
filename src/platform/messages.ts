/** پیام‌های مشتری ↔ فروشنده. هر گفتگو بین یک مشتری و یک فروشنده است؛ فروشنده فقط گفتگوهای فروشگاه خودش را می‌بیند. */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { tx, type Pool } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";

const ID = (v: unknown) => { const x = z.string().uuid().safeParse(v); if (!x.success) throw new HttpError(404, "not_found", "پیدا نشد."); return x.data; };
const Start = z.object({ seller: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80), subject: z.string().trim().min(3).max(150), body: z.string().trim().min(2).max(2000) }).strict();
const Reply = z.object({ body: z.string().trim().min(1).max(2000) }).strict();
const conv = (r: any, side: "seller" | "customer") => ({ id: r.id, sellerId: r.seller_id, sellerName: r.seller_name, customerName: r.customer_name ?? undefined, subject: r.subject, status: r.status, unread: Number(side === "seller" ? r.seller_unread : r.customer_unread), lastMessageAt: r.last_message_at });
const SEL = "SELECT c.*, s.name AS seller_name, u.display_name AS customer_name FROM msg_conversations c JOIN sellers_sellers s ON s.id = c.seller_id JOIN iam_users u ON u.id = c.customer_id";

export async function startConversation(pool: Pool, p: Principal, body: unknown, requestId?: string) {
  const b = Start.parse(body);
  return tx(pool, async (q) => {
    const s = (await q.query<any>("SELECT id, kind, status FROM sellers_sellers WHERE slug = $1", [b.seller])).rows[0];
    if (!s || s.status !== "active") throw new HttpError(404, "not_found", "فروشنده پیدا نشد.");
    if (p.sellerIds.includes(s.id)) throw new HttpError(409, "own_seller", "به فروشگاه خودت نمی‌توانی پیام بدهی.");
    const recent = Number((await q.query<any>("SELECT COUNT(*) n FROM msg_messages WHERE sender_id = $1 AND created_at > (CURRENT_TIMESTAMP(6) - INTERVAL 1 HOUR)", [p.userId])).rows[0].n);
    if (recent >= 30) throw new HttpError(429, "too_many", "پیام‌های اخیر زیاد است؛ کمی بعد دوباره تلاش کن.");
    const id = randomUUID(); const mid = randomUUID();
    await q.query("INSERT INTO msg_conversations(id, seller_id, customer_id, subject, seller_unread) VALUES ($1,$2,$3,$4,1)", [id, s.id, p.userId, b.subject]);
    await q.query("INSERT INTO msg_messages(id, conversation_id, sender_id, sender_side, body) VALUES ($1,$2,$3,'customer',$4)", [mid, id, p.userId, b.body]);
    await audit(q, { actor: p.userId, action: "message.started", entity: "conversation", entityId: id, requestId });
    return { id };
  });
}
export async function listFor(pool: Pool, p: Principal, side: "seller" | "customer", sellerId?: string) {
  if (side === "seller") { if (!sellerId || !p.sellerIds.includes(sellerId)) throw new HttpError(403, "forbidden", "دسترسی ندارید."); return { conversations: (await pool.query<any>(`${SEL} WHERE c.seller_id = $1 ORDER BY c.last_message_at DESC, c.id LIMIT 200`, [sellerId])).rows.map((r) => conv(r, "seller")) }; }
  return { conversations: (await pool.query<any>(`${SEL} WHERE c.customer_id = $1 ORDER BY c.last_message_at DESC, c.id LIMIT 200`, [p.userId])).rows.map((r) => conv(r, "customer")) };
}
/** طرف کاربر در گفتگو؛ غیرطرف = ۴۰۴ (وجود گفتگو نشت نمی‌کند). */
async function sideOf(q: { query: Pool["query"] }, p: Principal, id: string) {
  const c = (await q.query<any>(`${SEL} WHERE c.id = $1`, [ID(id)])).rows[0];
  if (!c) throw new HttpError(404, "not_found", "پیدا نشد.");
  const side = c.customer_id === p.userId ? "customer" : p.sellerIds.includes(c.seller_id) ? "seller" : null;
  if (!side) throw new HttpError(404, "not_found", "پیدا نشد.");
  return { c, side: side as "seller" | "customer" };
}
/** باز کردن گفتگو = خوانده‌شدن پیام‌های طرف مقابل (وضعیت خوانده‌شدن ذخیره می‌شود، نه در رابط). */
export async function openConversation(pool: Pool, p: Principal, id: string) {
  return tx(pool, async (q) => {
    const { c, side } = await sideOf(q, p, id);
    const other = side === "seller" ? "customer" : "seller";
    await q.query("UPDATE msg_messages SET read_at = CURRENT_TIMESTAMP(6) WHERE conversation_id = $1 AND sender_side = $2 AND read_at IS NULL", [c.id, other]);
    await q.query(`UPDATE msg_conversations SET ${side}_unread = 0 WHERE id = $1`, [c.id]);
    const msgs = (await q.query<any>("SELECT id, sender_side, body, read_at, created_at FROM msg_messages WHERE conversation_id = $1 ORDER BY created_at, id", [c.id])).rows;
    return { conversation: { ...conv(c, side), unread: 0 }, side, messages: msgs.map((m) => ({ id: m.id, from: m.sender_side as string, body: m.body as string, read: !!m.read_at, createdAt: m.created_at })) };
  });
}
export async function reply(pool: Pool, p: Principal, id: string, body: unknown, requestId?: string) {
  const b = Reply.parse(body);
  return tx(pool, async (q) => {
    const { c, side } = await sideOf(q, p, id);
    await q.query("SELECT id FROM msg_conversations WHERE id = $1 FOR UPDATE", [c.id]);
    if (c.status === "closed") throw new HttpError(409, "closed", "این گفتگو بسته شده است.");
    const mid = randomUUID(); const other = side === "seller" ? "customer" : "seller";
    await q.query("INSERT INTO msg_messages(id, conversation_id, sender_id, sender_side, body) VALUES ($1,$2,$3,$4,$5)", [mid, c.id, p.userId, side, b.body]);
    await q.query(`UPDATE msg_conversations SET ${other}_unread = ${other}_unread + 1, last_message_at = CURRENT_TIMESTAMP(6) WHERE id = $1`, [c.id]);
    await audit(q, { actor: p.userId, action: "message.reply", entity: "conversation", entityId: c.id, requestId });
    return { id: mid };
  });
}
export async function setClosed(pool: Pool, p: Principal, id: string, closed: boolean) {
  return tx(pool, async (q) => { const { c } = await sideOf(q, p, id); await q.query("UPDATE msg_conversations SET status = $2 WHERE id = $1", [c.id, closed ? "closed" : "open"]); return { id: c.id, status: closed ? "closed" : "open" }; });
}
export async function unreadFor(pool: Pool, p: Principal, sellerId?: string) {
  const mine = Number((await pool.query<any>("SELECT COALESCE(SUM(customer_unread),0) n FROM msg_conversations WHERE customer_id = $1", [p.userId])).rows[0].n);
  const sell = sellerId && p.sellerIds.includes(sellerId) ? Number((await pool.query<any>("SELECT COALESCE(SUM(seller_unread),0) n FROM msg_conversations WHERE seller_id = $1", [sellerId])).rows[0].n) : 0;
  return { customer: mine, seller: sell };
}
