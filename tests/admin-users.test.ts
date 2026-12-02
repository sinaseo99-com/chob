import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
import { buildServer } from "../src/api/server.js";
import { seedDev, SEED_MOBILES as M } from "../src/dev/seed.js";

const ORIGIN = "http://127.0.0.1:3000";
let db: Awaited<ReturnType<typeof freshDb>>; let app: ReturnType<typeof buildServer>;
type R = { statusCode: number; json(): any };
const call = (method: "GET" | "POST", url: string, o: { body?: unknown; cookie?: string } = {}): Promise<R> =>
  app.inject({ method, url, payload: o.body as object | undefined, headers: { origin: ORIGIN, ...(o.cookie ? { cookie: o.cookie } : {}) } }) as unknown as Promise<R>;
async function login(mobile: string) {
  await call("POST", "/api/auth/otp/request", { body: { mobile } });
  const r = await app.inject({ method: "POST", url: "/api/auth/otp/verify", payload: { mobile, code: "12345" }, headers: { origin: ORIGIN } });
  expect(r.statusCode).toBe(200); return String(r.headers["set-cookie"]).split(";")[0]!;
}
const sql = async <T = any>(q: string, p: unknown[] = []) => (await db.pool.query<T>(q, p)).rows;
const uidOf = async (mobile: string) => (await sql("SELECT id FROM iam_users WHERE mobile = $1", [mobile]))[0].id as string;
let admin = "", c1 = "", seller = "";

beforeAll(async () => {
  db = await freshDb("adminusers"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool);
  app = buildServer(db.url, { env: { APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "500", OTP_MAX_PER_IP: "5000", AUTH_SECRET: "f".repeat(40), CRON_SECRET: "c".repeat(40) } } as any);
  [admin, c1, seller] = [await login(M.admin), await login(M.customer1), await login(M.armanOwner)];
});
afterAll(async () => { await app.close(); await db.drop(); });

describe("مدیریت کاربران و نقش‌ها", () => {
  it("فقط مدیر؛ دلیل اجباری", async () => {
    const id = await uidOf(M.customer2);
    for (const ck of [c1, seller]) expect((await call("POST", `/api/admin/users/${id}/status`, { cookie: ck, body: { status: "blocked", reason: "آزمون دسترسی" } })).statusCode).toBe(403);
    expect((await call("GET", "/api/admin/roles", { cookie: c1 })).statusCode).toBe(403);
    expect((await call("POST", `/api/admin/users/${id}/status`, { cookie: admin, body: { status: "blocked", reason: "x" } })).statusCode).toBe(400);
  });
  it("مسدودسازی نشست را فوراً باطل می‌کند و فعال‌سازی دوباره ورود را می‌دهد؛ ممیزی با دلیل", async () => {
    const id = await uidOf(M.customer2); const ck = await login(M.customer2);
    expect((await call("GET", "/api/auth/me", { cookie: ck })).json().user).toBeTruthy();
    const r = await call("POST", `/api/admin/users/${id}/status`, { cookie: admin, body: { status: "blocked", reason: "تخلف آزمایشی" } });
    expect(r.statusCode, JSON.stringify(r.json())).toBe(200);
    expect((await call("GET", "/api/auth/me", { cookie: ck })).json().user ?? null).toBeNull();
    expect((await call("POST", `/api/admin/users/${id}/status`, { cookie: admin, body: { status: "blocked", reason: "تکراری آزمایشی" } })).statusCode).toBe(409);
    expect((await call("POST", `/api/admin/users/${id}/status`, { cookie: admin, body: { status: "active", reason: "رفع مسدودی آزمایشی" } })).statusCode).toBe(200);
    const a = await sql("SELECT reason FROM ops_audit_log WHERE entity = 'user' AND entity_id = $1 AND action = 'user.status_changed' ORDER BY id", [id]);
    expect(a.map((x: any) => x.reason)).toEqual(["تخلف آزمایشی", "رفع مسدودی آزمایشی"]);
  });
  it("مدیر خودش را مسدود یا تنزل نمی‌دهد؛ آخرین مدیر محافظت می‌شود", async () => {
    const me = await uidOf(M.admin);
    expect((await call("POST", `/api/admin/users/${me}/status`, { cookie: admin, body: { status: "blocked", reason: "خودمسدودی" } })).json().error?.code ?? "").toMatch(/cannot_block_self/);
    expect((await call("POST", `/api/admin/users/${me}/role`, { cookie: admin, body: { action: "revoke", reason: "خودتنزلی" } })).statusCode).toBe(409);
  });
  it("اعطا و لغو نقش مدیر؛ مسدود شایستهٔ نقش نیست؛ لغو نشست‌های قدیمی", async () => {
    const id = await uidOf(M.customer1);
    const g = await call("POST", `/api/admin/users/${id}/role`, { cookie: admin, body: { action: "grant", reason: "همکار جدید آزمایشی" } });
    expect(g.statusCode, JSON.stringify(g.json())).toBe(200);
    expect((await call("GET", "/api/admin/users", { cookie: c1 })).statusCode).toBe(200); // نقش در نشست موجود هم اثر می‌کند
    expect((await call("POST", `/api/admin/users/${id}/role`, { cookie: admin, body: { action: "grant", reason: "تکراری آزمایشی" } })).statusCode).toBe(409);
    const ov = (await call("GET", "/api/admin/roles", { cookie: admin })).json();
    expect(ov.roles.find((x: any) => x.key === "admin").users).toBe(2);
    expect((await call("POST", `/api/admin/users/${id}/role`, { cookie: admin, body: { action: "revoke", reason: "پایان همکاری آزمایشی" } })).statusCode).toBe(200);
    expect((await call("GET", "/api/admin/users", { cookie: c1 })).statusCode).toBeGreaterThanOrEqual(401);
    const blocked = await uidOf(M.avangOwner);
    await call("POST", `/api/admin/users/${blocked}/status`, { cookie: admin, body: { status: "blocked", reason: "مسدود آزمایشی" } });
    expect((await call("POST", `/api/admin/users/${blocked}/role`, { cookie: admin, body: { action: "grant", reason: "اعطای نامعتبر" } })).statusCode).toBe(409);
  });
  it("شناسهٔ ناموجود ۴۰۴", async () => {
    expect((await call("POST", "/api/admin/users/00000000-0000-4000-8000-000000000000/status", { cookie: admin, body: { status: "blocked", reason: "ناموجود آزمایشی" } })).statusCode).toBe(404);
  });
});

describe("پیش‌نمایش محتوا: فقط مدیر، noindex و بدون کش", () => {
  it("سرآیندها و دسترسی", async () => {
    const c = await call("POST", "/api/admin/content/pages", { cookie: admin, body: { slug: "pv-test", title: "صفحهٔ پیش‌نمایش", blocks: [], status: "draft" } });
    expect(c.statusCode, JSON.stringify(c.json())).toBe(201); const id = c.json().id ?? c.json().page?.id;
    const ok = await app.inject({ method: "GET", url: `/api/admin/content/page/${id}/preview`, headers: { origin: ORIGIN, cookie: admin } });
    expect(ok.statusCode).toBe(200); expect(String(ok.headers["cache-control"])).toContain("no-store"); expect(String(ok.headers["x-robots-tag"])).toContain("noindex"); expect(ok.json().noindex).toBe(true);
    for (const ck of [await login(M.customer1), seller]) expect((await app.inject({ method: "GET", url: `/api/admin/content/page/${id}/preview`, headers: { origin: ORIGIN, cookie: ck } })).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: `/api/admin/content/page/${id}/preview`, headers: { origin: ORIGIN } })).statusCode).toBeGreaterThanOrEqual(401);
  });
});
