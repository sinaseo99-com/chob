/** عملیات مدیریتی کاربران: مسدود/فعال‌سازی و اعطا/لغو نقش مدیر. همه با دلیل، ممیزی و ایمنی‌های حداقلی:
 *  مدیر خودش را مسدود/تنزل نمی‌دهد، آخرین مدیر فعال هرگز حذف/مسدود نمی‌شود، به کاربر مسدود نقش داده نمی‌شود.
 *  نشست کاربر مسدود بلافاصله باطل می‌شود (resolveSession فقط کاربر active را می‌پذیرد). */
import { z } from "zod";
import { tx, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Principal } from "./service.js";

const need = (p: Principal) => { if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); };
const Id = z.string().uuid();
export const StatusIn = z.object({ status: z.enum(["active", "blocked"]), reason: z.string().trim().min(5).max(300) }).strict();
export const RoleIn = z.object({ action: z.enum(["grant", "revoke"]), reason: z.string().trim().min(5).max(300) }).strict();

const activeAdmins = async (q: Queryable, exceptUser?: string) => Number((await q.query<{ n: number }>(`SELECT COUNT(*) AS n FROM iam_user_roles r JOIN iam_users u ON u.id = r.user_id WHERE r.role = 'admin' AND u.status = 'active'${exceptUser ? " AND u.id <> $1" : ""}`, exceptUser ? [exceptUser] : [])).rows[0]!.n);
/** قفل مشترک دیتابیسی (همهٔ نمونه‌های API): همیشه نخستین قفل تراکنش است تا ترتیب قفل‌ها یکسان بماند (guard ← کاربر هدف).
 *  پس از گرفتن قفل، مجوز عامل (هنوز مدیرِ فعال؟) دوباره بررسی می‌شود؛ مدیری که هم‌زمان مسدود/تنزل شده دیگر عمل نمی‌کند. */
const guard = async (q: Queryable, actor: string) => {
  await q.query("SELECT id FROM iam_admin_guard WHERE id = 1 FOR UPDATE");
  const ok = (await q.query("SELECT 1 FROM iam_users u JOIN iam_user_roles r ON r.user_id = u.id AND r.role = 'admin' WHERE u.id = $1 AND u.status = 'active'", [actor])).rows[0];
  if (!ok) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
};
const lockUser = async (q: Queryable, id: string) => { const u = (await q.query<any>("SELECT id, status FROM iam_users WHERE id = $1 FOR UPDATE", [id])).rows[0]; if (!u) throw new HttpError(404, "not_found", "کاربر پیدا نشد."); return u; };
const isAdmin = async (q: Queryable, id: string) => !!(await q.query("SELECT 1 FROM iam_user_roles WHERE user_id = $1 AND role = 'admin'", [id])).rows[0];

export async function setUserStatus(pool: Pool, p: Principal, userId: string, body: unknown, requestId?: string) {
  need(p); const id = Id.safeParse(userId); if (!id.success) throw new HttpError(404, "not_found", "کاربر پیدا نشد."); const b = StatusIn.parse(body);
  return tx(pool, async (q) => {
    await guard(q, p.userId);
    const u = await lockUser(q, id.data);
    if (u.status === b.status) throw new HttpError(409, "no_change", "وضعیت کاربر همین است.");
    if (b.status === "blocked") {
      if (id.data === p.userId) throw new HttpError(409, "cannot_block_self", "مدیر نمی‌تواند حساب خودش را مسدود کند.");
      if ((await isAdmin(q, id.data)) && (await activeAdmins(q, id.data)) === 0) throw new HttpError(409, "last_admin", "آخرین مدیر فعال را نمی‌شود مسدود کرد.");
    }
    await q.query("UPDATE iam_users SET status = $2 WHERE id = $1", [id.data, b.status]);
    if (b.status === "blocked") await q.query("UPDATE iam_sessions SET revoked_at = UTC_TIMESTAMP(6) WHERE user_id = $1 AND revoked_at IS NULL", [id.data]);
    await audit(q, { actor: p.userId, action: "user.status_changed", entity: "user", entityId: id.data, before: { status: u.status }, after: { status: b.status }, reason: b.reason, requestId });
    return { id: id.data, status: b.status };
  });
}

export async function setAdminRole(pool: Pool, p: Principal, userId: string, body: unknown, requestId?: string) {
  need(p); const id = Id.safeParse(userId); if (!id.success) throw new HttpError(404, "not_found", "کاربر پیدا نشد."); const b = RoleIn.parse(body);
  return tx(pool, async (q) => {
    await guard(q, p.userId);
    const u = await lockUser(q, id.data); const has = await isAdmin(q, id.data);
    if (b.action === "grant") {
      if (u.status !== "active") throw new HttpError(409, "user_blocked", "به کاربر مسدود نقش داده نمی‌شود.");
      if (has) throw new HttpError(409, "no_change", "این کاربر از قبل مدیر است.");
      await q.query("INSERT INTO iam_user_roles(user_id, role) VALUES ($1, 'admin')", [id.data]);
    } else {
      if (!has) throw new HttpError(409, "no_change", "این کاربر مدیر نیست.");
      if (id.data === p.userId) throw new HttpError(409, "cannot_demote_self", "مدیر نمی‌تواند نقش مدیر خودش را بردارد.");
      if (u.status === "active" && (await activeAdmins(q, id.data)) === 0) throw new HttpError(409, "last_admin", "آخرین مدیر فعال را نمی‌شود تنزل داد.");
      await q.query("DELETE FROM iam_user_roles WHERE user_id = $1 AND role = 'admin'", [id.data]);
      await q.query("UPDATE iam_sessions SET revoked_at = UTC_TIMESTAMP(6) WHERE user_id = $1 AND revoked_at IS NULL", [id.data]); // نشست با دسترسی قدیمی نماند
    }
    await audit(q, { actor: p.userId, action: "user.role_" + b.action, entity: "user", entityId: id.data, before: { admin: has }, after: { admin: b.action === "grant" }, reason: b.reason, requestId });
    return { id: id.data, admin: b.action === "grant" };
  });
}

/** نمای نقش‌ها: شمار واقعی و شرح دسترسی (فقط‌خواندنی). نقش فروشنده از عضویت فروشگاه می‌آید، نه از جدول نقش‌ها. */
export async function rolesOverview(pool: Pool, p: Principal) {
  need(p);
  const c = async (sql: string) => Number((await pool.query<{ n: number }>(sql)).rows[0]!.n);
  return { roles: [
    { key: "admin", title: "مدیر", users: await c("SELECT COUNT(*) n FROM iam_user_roles WHERE role = 'admin'"), grants: "مدیریت کامل سکو، مالی، محتوا و کاربران", assignable: true },
    { key: "seller", title: "فروشنده (عضو فروشگاه)", users: await c("SELECT COUNT(DISTINCT user_id) n FROM sellers_members"), grants: "پنل فروشندهٔ همان فروشگاه؛ اعطا از مسیر درخواست/بررسی فروشنده", assignable: false },
    { key: "customer", title: "مشتری", users: await c("SELECT COUNT(*) n FROM iam_user_roles WHERE role = 'customer'"), grants: "خرید، سفارش‌ها، آدرس‌ها و مرجوعی خود", assignable: false },
  ] };
}
