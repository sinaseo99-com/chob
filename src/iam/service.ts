import { randomInt, randomUUID } from "node:crypto";
import { tx, type Pool, type Queryable } from "../db/pool.js";
import type { AppConfig } from "../shared/config.js";
import { isDevLike } from "../shared/config.js";
import { hmac, newToken, safeEqualHex } from "./crypto.js";
import { normalizeMobile } from "./mobile.js";
import type { SmsSender } from "./sms.js";

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public extra?: Record<string, unknown>) { super(message); }
}
export interface Principal { userId: string; sessionId: string; mobile: string; name: string; isAdmin: boolean; sellerIds: string[] }
export interface Deps { pool: Pool; cfg: AppConfig; secret: string; sms: SmsSender }

export const publicUser = (p: Principal) => ({ id: p.userId, mobile: p.mobile, name: p.name, roles: [...(p.isAdmin ? ["admin"] : []), "customer"], sellerIds: p.sellerIds });
export const landingFor = (p: Principal) => (p.isAdmin ? "/admin" : p.sellerIds.length ? "/panel" : "/account");

const ipHash = (d: Deps, ip: string | undefined) => (ip ? hmac(d.secret, "ip", ip) : null);

export async function audit(q: Queryable, e: { actor?: string | null; action: string; entity: string; entityId?: string | null; before?: unknown; after?: unknown; requestId?: string; reason?: string }) {
  await q.query("INSERT INTO ops_audit_log(actor_type, actor_id, action, entity, entity_id, before_json, after_json, reason, request_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [e.actor ? "user" : "system", e.actor ?? null, e.action, e.entity, e.entityId ?? null, e.before === undefined ? null : JSON.stringify(e.before), e.after === undefined ? null : JSON.stringify(e.after), e.reason ?? null, e.requestId ?? null]);
}

/**
 * قفل اتمی: ردیف قفلِ شماره و سپس IP با ترتیب ثابت (جلوگیری از deadlock) گرفته می‌شود تا بررسی سقف/فاصله و ساخت کد
 * برای درخواست‌های هم‌زمان (و چند نمونهٔ API روی یک پایگاه داده) پشت‌سرهم اجرا شود.
 */
async function lockKeys(q: Queryable, keys: string[]) {
  for (const k of keys) await q.query("INSERT IGNORE INTO iam_rate_locks(lock_key) VALUES ($1)", [k]);
  for (const k of keys) await q.query("SELECT lock_key FROM iam_rate_locks WHERE lock_key = $1 FOR UPDATE", [k]);
}

/** درخواست کد ورود. پاسخ برای کاربر موجود/ناموجود/مسدود یکسان است (جلوگیری از شمارش حساب‌ها). */
export async function requestOtp(d: Deps, input: { mobile: string; ip?: string; requestId?: string }) {
  const mobile = normalizeMobile(input.mobile);
  if (!mobile) throw new HttpError(400, "invalid_mobile", "شمارهٔ همراه معتبر نیست.");
  const ih = ipHash(d, input.ip);
  const user = await d.pool.query<{ status: string }>("SELECT status FROM iam_users WHERE mobile = $1", [mobile]);
  const blocked = user.rows[0]?.status === "blocked";
  const code = d.cfg.OTP_FIXED_CODE && isDevLike(d.cfg) ? d.cfg.OTP_FIXED_CODE : String(randomInt(0, 100000)).padStart(5, "0");
  const id = randomUUID();
  const keys = [hmac(d.secret, "lock-mobile", mobile), ...(ih ? [hmac(d.secret, "lock-ip", ih)] : [])];
  await tx(d.pool, async (c) => {
    await lockKeys(c, keys);
    const w = await c.query<{ per_mobile: bigint | null; per_ip: bigint | null; last_sec: bigint | null }>(
      `SELECT SUM(mobile = $1) AS per_mobile, SUM(ip_hash <=> $2) AS per_ip,
              MIN(CASE WHEN mobile = $1 THEN TIMESTAMPDIFF(SECOND, created_at, UTC_TIMESTAMP(6)) END) AS last_sec
         FROM iam_otp_challenges WHERE created_at > UTC_TIMESTAMP(6) - INTERVAL 10 MINUTE`, [mobile, ih]);
    const r = w.rows[0]!;
    if (r.last_sec !== null && r.last_sec !== undefined && Number(r.last_sec) < d.cfg.OTP_RESEND_SECONDS) throw new HttpError(429, "otp_too_soon", "کمی صبر کن و دوباره تلاش کن.", { retryAfter: d.cfg.OTP_RESEND_SECONDS - Number(r.last_sec) });
    if (Number(r.per_mobile ?? 0) >= d.cfg.OTP_MAX_PER_MOBILE || (ih && Number(r.per_ip ?? 0) >= d.cfg.OTP_MAX_PER_IP)) throw new HttpError(429, "otp_rate_limited", "تعداد درخواست کد زیاد است؛ چند دقیقه بعد تلاش کن.", { retryAfter: 600 });
    await c.query("UPDATE iam_otp_challenges SET consumed_at = UTC_TIMESTAMP(6) WHERE mobile = $1 AND consumed_at IS NULL", [mobile]);
    await c.query("INSERT INTO iam_otp_challenges(id, mobile, code_hash, expires_at, ip_hash) VALUES ($1,$2,$3, UTC_TIMESTAMP(6) + INTERVAL $4 SECOND, $5)",
      [id, mobile, hmac(d.secret, "otp", `${id}:${code}`), d.cfg.OTP_TTL_SECONDS, ih]);
    await audit(c, { action: "auth.otp_requested", entity: "mobile", entityId: mobile.slice(0, 4) + "***" + mobile.slice(-2), requestId: input.requestId });
  });
  if (!blocked) await d.sms.send(mobile, `کد ورود خانه‌آرا: ${code}`);
  return { expiresInSeconds: d.cfg.OTP_TTL_SECONDS, ...(d.cfg.OTP_FIXED_CODE && isDevLike(d.cfg) ? { dev: { fixedCode: d.cfg.OTP_FIXED_CODE } } : {}) };
}

/**
 * تأیید کد → کاربر (در صورت نبود: مشتری جدید) → نشست تازه. نشست قبلی هرگز دوباره‌استفاده نمی‌شود (جلوگیری از session fixation).
 * همهٔ بررسی‌ها (انقضا، سقف تلاش، مقایسه، افزایش شمارنده، مصرف) روی ردیف قفل‌شده (FOR UPDATE) و در یک تراکنش‌اند؛
 * نتیجهٔ «کد غلط/قفل» پس از commit به خطا تبدیل می‌شود تا شمارندهٔ تلاش برگردانده نشود.
 */
export async function verifyOtp(d: Deps, input: { mobile: string; code: string; name?: string; ip?: string; userAgent?: string; requestId?: string }) {
  const mobile = normalizeMobile(input.mobile);
  const code = String(input.code ?? "").replace(/[۰-۹]/g, (ch) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(ch)));
  const fail = () => new HttpError(400, "invalid_code", "کد وارد‌شده درست نیست یا منقضی شده است.");
  if (!mobile || !/^\d{5}$/.test(code)) throw fail();
  const ih = ipHash(d, input.ip);
  const token = newToken();
  const out = await tx(d.pool, async (q): Promise<"invalid" | "locked" | "wrong" | { ok: true }> => {
    const c = (await q.query<{ id: string; code_hash: string; attempts: number }>(
      "SELECT id, code_hash, attempts FROM iam_otp_challenges WHERE mobile = $1 AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP(6) ORDER BY created_at DESC LIMIT 1 FOR UPDATE", [mobile])).rows[0];
    if (!c) return "invalid";
    if (c.attempts >= d.cfg.OTP_MAX_ATTEMPTS) { await q.query("UPDATE iam_otp_challenges SET consumed_at = UTC_TIMESTAMP(6) WHERE id = $1", [c.id]); return "locked"; }
    if (!safeEqualHex(c.code_hash, hmac(d.secret, "otp", `${c.id}:${code}`))) {
      await q.query("UPDATE iam_otp_challenges SET attempts = attempts + 1 WHERE id = $1", [c.id]);
      await audit(q, { action: "auth.otp_failed", entity: "mobile", entityId: mobile.slice(0, 4) + "***" + mobile.slice(-2), requestId: input.requestId });
      return "wrong";
    }
    await q.query("UPDATE iam_otp_challenges SET consumed_at = UTC_TIMESTAMP(6) WHERE id = $1", [c.id]);
    let u = (await q.query<{ id: string; display_name: string; status: string }>("SELECT id, display_name, status FROM iam_users WHERE mobile = $1 FOR UPDATE", [mobile])).rows[0];
    if (!u) {
      const id = randomUUID(); const name = (input.name ?? "").trim().slice(0, 60);
      const display = name.length >= 2 ? name : "همراه خانه‌آرا";
      await q.query("INSERT INTO iam_users(id, mobile, display_name) VALUES ($1,$2,$3)", [id, mobile, display]);
      await q.query("INSERT INTO iam_user_roles(user_id, role) VALUES ($1,'customer')", [id]);
      await audit(q, { actor: id, action: "iam.user_registered", entity: "user", entityId: id, requestId: input.requestId });
      u = { id, display_name: display, status: "active" };
    }
    if (u.status !== "active") throw new HttpError(403, "account_blocked", "این حساب غیرفعال است.");
    const sid = randomUUID();
    await q.query("INSERT INTO iam_sessions(id, token_hash, user_id, expires_at, ip_hash, user_agent) VALUES ($1,$2,$3, UTC_TIMESTAMP(6) + INTERVAL $4 HOUR, $5, $6)",
      [sid, hmac(d.secret, "session", token), u.id, d.cfg.SESSION_TTL_HOURS, ih, (input.userAgent ?? "").slice(0, 200) || null]);
    await q.query("UPDATE iam_users SET last_login_at = UTC_TIMESTAMP(6) WHERE id = $1", [u.id]);
    await audit(q, { actor: u.id, action: "auth.login", entity: "session", entityId: sid, requestId: input.requestId });
    return { ok: true };
  });
  if (out === "locked") throw new HttpError(429, "too_many_attempts", "تعداد تلاش‌ها بیش از حد بود؛ کد تازه بگیر.");
  if (out === "invalid" || out === "wrong") throw fail();
  const principal = (await resolveSession(d, token))!;
  return { token, principal };
}

/** توکن کوکی → Principal. نشست ابطال‌شده/منقضی/کاربر مسدود = null. */
export async function resolveSession(d: Deps, token: string | undefined): Promise<Principal | null> {
  if (!token || token.length < 20 || token.length > 100) return null;
  const s = (await d.pool.query<{ sid: string; uid: string; mobile: string; name: string; stale: bigint }>(
    `SELECT s.id AS sid, u.id AS uid, u.mobile, u.display_name AS name, TIMESTAMPDIFF(MINUTE, s.last_seen_at, UTC_TIMESTAMP(6)) AS stale
       FROM iam_sessions s JOIN iam_users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > UTC_TIMESTAMP(6) AND u.status = 'active'`, [hmac(d.secret, "session", token)])).rows[0];
  if (!s) return null;
  if (Number(s.stale) >= 5) await d.pool.query("UPDATE iam_sessions SET last_seen_at = UTC_TIMESTAMP(6) WHERE id = $1", [s.sid]);
  const roles = await d.pool.query<{ role: string }>("SELECT role FROM iam_user_roles WHERE user_id = $1", [s.uid]);
  const members = await d.pool.query<{ seller_id: string }>("SELECT m.seller_id FROM sellers_members m JOIN sellers_sellers x ON x.id = m.seller_id WHERE m.user_id = $1 AND x.status = 'active' ORDER BY m.seller_id", [s.uid]);
  return { userId: s.uid, sessionId: s.sid, mobile: s.mobile, name: s.name, isAdmin: roles.rows.some((r) => r.role === "admin"), sellerIds: members.rows.map((r) => r.seller_id) };
}

export async function revokeSession(d: Deps, p: Principal, all = false, requestId?: string) {
  await d.pool.query(all ? "UPDATE iam_sessions SET revoked_at = UTC_TIMESTAMP(6) WHERE user_id = $1 AND revoked_at IS NULL" : "UPDATE iam_sessions SET revoked_at = UTC_TIMESTAMP(6) WHERE id = $1 AND revoked_at IS NULL", [all ? p.userId : p.sessionId]);
  await audit(d.pool, { actor: p.userId, action: all ? "auth.logout_all" : "auth.logout", entity: "session", entityId: p.sessionId, requestId });
}
