import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
import { buildServer } from "../src/api/server.js";
import { seedDev, SEED_MOBILES as M } from "../src/dev/seed.js";

/** رقابت‌های متقابل مدیریت کاربران روی دو نمونهٔ API مستقل با یک دیتابیس: هیچ ترکیبی نباید «صفر مدیر فعال» بسازد. */
const ORIGIN = "http://127.0.0.1:3000";
const ENV = { APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "500", OTP_MAX_PER_IP: "5000", AUTH_SECRET: "f".repeat(40), CRON_SECRET: "c".repeat(40) } as any;
let db: Awaited<ReturnType<typeof freshDb>>; let app1: ReturnType<typeof buildServer>; let app2: ReturnType<typeof buildServer>;
const sql = async <T = any>(q: string, p: unknown[] = []) => (await db.pool.query<T>(q, p)).rows;
const ck: Record<string, string> = {}; const id: Record<string, string> = {};
const NAMES = ["A", "B", "C"] as const; const MOBILES = { A: M.admin, B: M.customer1, C: M.customer2 };
async function login(app: typeof app1, mobile: string) {
  await app.inject({ method: "POST", url: "/api/auth/otp/request", payload: { mobile }, headers: { origin: ORIGIN } });
  const r = await app.inject({ method: "POST", url: "/api/auth/otp/verify", payload: { mobile, code: "12345" }, headers: { origin: ORIGIN } });
  expect(r.statusCode).toBe(200); return String(r.headers["set-cookie"]).split(";")[0]!;
}
const post = (app: typeof app1, cookie: string, url: string, body: unknown) => app.inject({ method: "POST", url, payload: body as object, headers: { origin: ORIGIN, cookie } });
const block = (app: typeof app1, by: string, target: string) => post(app, ck[by]!, `/api/admin/users/${id[target]}/status`, { status: "blocked", reason: "رقابت آزمایشی" });
const revoke = (app: typeof app1, by: string, target: string) => post(app, ck[by]!, `/api/admin/users/${id[target]}/role`, { action: "revoke", reason: "رقابت آزمایشی" });
const activeAdmins = async () => Number((await sql("SELECT COUNT(*) n FROM iam_users u JOIN iam_user_roles r ON r.user_id = u.id AND r.role = 'admin' WHERE u.status = 'active'"))[0].n);
/** وضعیت پایه: هر سه نفر مدیر فعال با نشست سالم */
async function reset() {
  for (const n of NAMES) { await db.pool.query("UPDATE iam_users SET status = 'active' WHERE id = $1", [id[n]]); await db.pool.query("INSERT IGNORE INTO iam_user_roles(user_id, role) VALUES ($1,'admin')", [id[n]]); }
  await db.pool.query("UPDATE iam_sessions SET revoked_at = NULL");
}
const R = 6; // تکرار برای برانگیختن رقابت

beforeAll(async () => {
  db = await freshDb("adminrace"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool);
  app1 = buildServer(db.url, { env: ENV }); app2 = buildServer(db.url, { env: ENV });
  for (const n of NAMES) id[n] = (await sql("SELECT id FROM iam_users WHERE mobile = $1", [MOBILES[n]]))[0].id;
  await reset();
  for (const [i, n] of NAMES.entries()) ck[n] = await login(i % 2 ? app2 : app1, MOBILES[n]);
});
afterAll(async () => { await app1.close(); await app2.close(); await db.drop(); });

describe("محافظ حداقل یک مدیر فعال زیر رقابت (دو نمونهٔ API، یک دیتابیس)", () => {
  it("مدیر A، B را مسدود می‌کند و هم‌زمان B، A را: دقیقاً یکی موفق و دست‌کم یک مدیر فعال", async () => {
    await db.pool.query("DELETE FROM iam_user_roles WHERE user_id = $1 AND role = 'admin'", [id.C]); // دو مدیر
    for (let i = 0; i < R; i++) {
      await reset(); await db.pool.query("DELETE FROM iam_user_roles WHERE user_id = $1 AND role = 'admin'", [id.C]);
      const [r1, r2] = await Promise.all([block(app1, "A", "B"), block(app2, "B", "A")]);
      const codes = [r1.statusCode, r2.statusCode].sort(); expect(codes[0], JSON.stringify([r1.body, r2.body])).toBe(200); expect([403, 409]).toContain(codes[1]);
      expect(await activeAdmins()).toBe(1);
    }
  });
  it("لغو متقابل نقش مدیر", async () => {
    for (let i = 0; i < R; i++) {
      await reset(); await db.pool.query("DELETE FROM iam_user_roles WHERE user_id = $1 AND role = 'admin'", [id.C]);
      const [r1, r2] = await Promise.all([revoke(app1, "A", "B"), revoke(app2, "B", "A")]);
      expect([r1.statusCode, r2.statusCode].filter((c) => c === 200).length, JSON.stringify([r1.body, r2.body])).toBe(1);
      expect(await activeAdmins()).toBe(1);
    }
  });
  it("ترکیب مسدودسازی و لغو نقش در هر دو جهت", async () => {
    for (let i = 0; i < R; i++) {
      await reset(); await db.pool.query("DELETE FROM iam_user_roles WHERE user_id = $1 AND role = 'admin'", [id.C]);
      const [a, b] = await Promise.all([block(app1, "A", "B"), revoke(app2, "B", "A")]);
      expect([a.statusCode, b.statusCode].filter((c) => c === 200).length, JSON.stringify([a.body, b.body])).toBe(1); expect(await activeAdmins()).toBe(1);
      await reset(); await db.pool.query("DELETE FROM iam_user_roles WHERE user_id = $1 AND role = 'admin'", [id.C]);
      const [c, d] = await Promise.all([revoke(app2, "A", "B"), block(app1, "B", "A")]);
      expect([c.statusCode, d.statusCode].filter((x) => x === 200).length, JSON.stringify([c.body, d.body])).toBe(1); expect(await activeAdmins()).toBe(1);
    }
  });
  it("سه مدیر در چرخهٔ A→B→C→A: همیشه دست‌کم یک مدیر فعال می‌ماند", async () => {
    for (let i = 0; i < R; i++) {
      await reset();
      await Promise.all([block(app1, "A", "B"), block(app2, "B", "C"), block(app1, "C", "A")]);
      expect(await activeAdmins()).toBeGreaterThanOrEqual(1);
    }
  });
  it("نشست مسدودشده روی هر دو نمونه باطل است؛ خودمسدودی/خودتنزلی و ممیزی حفظ می‌شود", async () => {
    await reset(); const before = Number((await sql("SELECT COUNT(*) n FROM ops_audit_log WHERE action = 'user.status_changed'"))[0].n);
    expect((await block(app1, "A", "B")).statusCode).toBe(200);
    for (const app of [app1, app2]) expect((await app.inject({ method: "GET", url: "/api/auth/me", headers: { origin: ORIGIN, cookie: ck.B } })).json().user ?? null).toBeNull();
    expect(Number((await sql("SELECT COUNT(*) n FROM ops_audit_log WHERE action = 'user.status_changed'"))[0].n)).toBe(before + 1);
    expect((await block(app2, "A", "A")).statusCode).toBe(409); expect((await revoke(app2, "A", "A")).statusCode).toBe(409);
    expect(await activeAdmins()).toBeGreaterThanOrEqual(2);
  });
});
