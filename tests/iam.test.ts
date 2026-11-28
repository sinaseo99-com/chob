import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
import { buildServer } from "../src/api/server.js";
import { SandboxSms } from "../src/iam/sms.js";
import { loadConfig } from "../src/shared/config.js";
import { normalizeMobile } from "../src/iam/mobile.js";
import { seedDev, SEED_MOBILES as M } from "../src/dev/seed.js";
import { effectiveCommission, effectiveDeposit, type PlatformDefaults } from "../src/sellers/terms.js";

const ORIGIN = "http://127.0.0.1:3000";
let db: Awaited<ReturnType<typeof freshDb>>;
let fixed: ReturnType<typeof buildServer>;   // کد ثابت (dev) — برای ماتریس دسترسی
let real: ReturnType<typeof buildServer>;    // کد تصادفی با درگاه sandbox — برای رفتار OTP
const sms = new SandboxSms();
type App = ReturnType<typeof buildServer>;

beforeAll(async () => {
  db = await freshDb("iam");
  await up(db.pool, join(import.meta.dirname, "../db/migrations"));
  await seedDev(db.pool);
  const base = { APP_ENV: "test", OTP_MAX_PER_MOBILE: "50", OTP_MAX_PER_IP: "500" };
  fixed = buildServer(db.url, { env: { ...base, OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0" } });
  real = buildServer(db.url, { env: { ...base, OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "3" }, sms });
});
afterAll(async () => { await fixed.close(); await real.close(); await db.drop(); });

const call = (app: App, method: "GET" | "POST" | "PATCH" | "DELETE", url: string, o: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) =>
  app.inject({ method, url, payload: o.body as object | undefined, headers: { origin: ORIGIN, ...(o.cookie ? { cookie: o.cookie } : {}), ...(o.headers ?? {}) } });
const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers["set-cookie"] ?? "").split(";")[0]!;
async function login(app: App, mobile: string, code = "12345") {
  await call(app, "POST", "/api/auth/otp/request", { body: { mobile } });
  const r = await call(app, "POST", "/api/auth/otp/verify", { body: { mobile, code } });
  expect(r.statusCode, r.body).toBe(200);
  return cookieOf(r);
}
const idOf = async (slug: string) => (await db.pool.query<{ id: string }>("SELECT id FROM sellers_sellers WHERE slug = $1", [slug])).rows[0]!.id;
const GHOST = "00000000-0000-4000-8000-000000000000";

describe("پیکربندی: ابزار نمونه فقط در dev/test", () => {
  it("کد ثابت در staging/production رد می‌شود و AUTH_SECRET اجباری است", () => {
    const strong = "x".repeat(40);
    expect(() => loadConfig({ APP_ENV: "production", OTP_FIXED_CODE: "12345", AUTH_SECRET: strong, SMS_ADAPTER: "real", PAYMENT_ADAPTER: "real", DATABASE_URL: "mysql://u@db.example/x" })).toThrow(/OTP_FIXED_CODE/);
    expect(() => loadConfig({ APP_ENV: "staging", OTP_FIXED_CODE: "12345", AUTH_SECRET: strong })).toThrow(/OTP_FIXED_CODE/);
    expect(() => loadConfig({ APP_ENV: "staging" })).toThrow(/AUTH_SECRET/);
    expect(() => loadConfig({ APP_ENV: "staging", AUTH_SECRET: "short" })).toThrow();
    expect(loadConfig({ APP_ENV: "development", OTP_FIXED_CODE: "12345" }).OTP_FIXED_CODE).toBe("12345");
  });
  it("در staging: بدون مسیر /api/dev، کد ثابت ندارد و کوکی Secure است", async () => {
    const st = buildServer(db.url, { env: { APP_ENV: "staging", AUTH_SECRET: "s".repeat(40), OTP_RESEND_SECONDS: "0" }, sms: new SandboxSms() });
    try {
      expect((await call(st, "GET", "/api/dev/sms/09120000021")).statusCode).toBe(404);
      const r = await call(st, "POST", "/api/auth/otp/request", { body: { mobile: M.customer1 } });
      expect(r.json().dev).toBeUndefined();
      const bad = await call(st, "POST", "/api/auth/otp/verify", { body: { mobile: M.customer1, code: "12345" } });
      expect(bad.statusCode).toBe(400);
    } finally { await st.close(); }
  });
  it("در dev/test با کد ثابت: پاسخ نشانهٔ dev می‌دهد و ارقام فارسی پذیرفته می‌شود", async () => {
    const r = await call(fixed, "POST", "/api/auth/otp/request", { body: { mobile: "۰۹۱۲۰۰۰۰۰۲۱" } });
    expect(r.json().dev).toEqual({ fixedCode: "12345" });
    const v = await call(fixed, "POST", "/api/auth/otp/verify", { body: { mobile: "+989120000021", code: "۱۲۳۴۵" } });
    expect(v.statusCode).toBe(200);
  });
});

describe("شمارهٔ همراه", () => {
  it("نرمال‌سازی و رد نامعتبر", () => {
    expect(normalizeMobile("۰۹۱۲۳۴۵۶۷۸۹")).toBe("09123456789");
    expect(normalizeMobile("+98 912 345 6789")).toBe("09123456789");
    expect(normalizeMobile("9123456789")).toBe("09123456789");
    expect(normalizeMobile("0098912-345-6789")).toBe("09123456789");
    for (const bad of ["", "0912", "08123456789", "09123456789x1", "abc"]) expect(normalizeMobile(bad)).toBeNull();
  });
});

describe("کد ورود (OTP) و نشست", () => {
  it("کد تصادفی: ارسال sandbox، ذخیرهٔ فقط هش، تلاش غلط، قفل، مصرف یک‌بار", async () => {
    const mobile = "09129990001";
    const rq = await call(real, "POST", "/api/auth/otp/request", { body: { mobile } });
    expect(rq.statusCode).toBe(200); expect(rq.json().dev).toBeUndefined();
    const code = /(\d{5})/.exec(sms.lastFor(mobile)!.text)![1]!;
    const raw = await db.pool.query<{ code_hash: string }>("SELECT code_hash FROM iam_otp_challenges WHERE mobile = $1 ORDER BY created_at DESC LIMIT 1", [mobile]);
    expect(raw.rows[0]!.code_hash).not.toContain(code); expect(raw.rows[0]!.code_hash).toMatch(/^[0-9a-f]{64}$/);
    const wrong = code === "00000" ? "11111" : "00000";
    for (let i = 0; i < 5; i++) expect((await call(real, "POST", "/api/auth/otp/verify", { body: { mobile, code: wrong } })).statusCode).toBe(400);
    const locked = await call(real, "POST", "/api/auth/otp/verify", { body: { mobile, code } });
    expect(locked.statusCode).toBe(429); // پس از ۵ تلاش غلط، کد درست هم دیگر کار نمی‌کند
    // کد تازه → موفق؛ بار دوم همان کد ناموفق
    await call(real, "POST", "/api/auth/otp/request", { body: { mobile } });
    const code2 = /(\d{5})/.exec(sms.lastFor(mobile)!.text)![1]!;
    const ok = await call(real, "POST", "/api/auth/otp/verify", { body: { mobile, code: code2, name: "کاربر تازه" } });
    expect(ok.statusCode).toBe(200); expect(ok.json().user.roles).toEqual(["customer"]); expect(ok.json().landing).toBe("/account");
    expect((await call(real, "POST", "/api/auth/otp/verify", { body: { mobile, code: code2 } })).statusCode).toBe(400);
    const ck = String(ok.headers["set-cookie"]);
    expect(ck).toMatch(/HttpOnly/); expect(ck).toMatch(/SameSite=Lax/); expect(ck).toMatch(/Path=\//); expect(ck).not.toMatch(/Secure/);
  });
  it("چند تأیید هم‌زمان با یک کد: دقیقاً یکی موفق", async () => {
    const mobile = "09129990002";
    await call(real, "POST", "/api/auth/otp/request", { body: { mobile } });
    const code = /(\d{5})/.exec(sms.lastFor(mobile)!.text)![1]!;
    const rs = await Promise.all(Array.from({ length: 6 }, () => call(real, "POST", "/api/auth/otp/verify", { body: { mobile, code } })));
    expect(rs.filter((r) => r.statusCode === 200).length).toBe(1);
    const u = await db.pool.query("SELECT COUNT(*) AS n FROM iam_users WHERE mobile = $1", [mobile]); expect(Number(u.rows[0].n)).toBe(1);
  });
  it("سقف درخواست کد برای یک شماره و فاصلهٔ ارسال دوباره (Retry-After)", async () => {
    const mobile = "09129990003";
    for (let i = 0; i < 3; i++) expect((await call(real, "POST", "/api/auth/otp/request", { body: { mobile } })).statusCode).toBe(200);
    const r = await call(real, "POST", "/api/auth/otp/request", { body: { mobile } });
    expect(r.statusCode).toBe(429); expect(r.headers["retry-after"]).toBeDefined();
    const slow = buildServer(db.url, { env: { APP_ENV: "test", OTP_RESEND_SECONDS: "60" }, sms: new SandboxSms() });
    try {
      expect((await call(slow, "POST", "/api/auth/otp/request", { body: { mobile: "09129990004" } })).statusCode).toBe(200);
      const again = await call(slow, "POST", "/api/auth/otp/request", { body: { mobile: "09129990004" } });
      expect(again.statusCode).toBe(429); expect(again.json().error.code).toBe("otp_too_soon");
    } finally { await slow.close(); }
  });
  it("کد منقضی رد می‌شود", async () => {
    const mobile = "09129990005";
    await call(real, "POST", "/api/auth/otp/request", { body: { mobile } });
    const code = /(\d{5})/.exec(sms.lastFor(mobile)!.text)![1]!;
    await db.pool.query("UPDATE iam_otp_challenges SET expires_at = UTC_TIMESTAMP(6) - INTERVAL 1 SECOND WHERE mobile = $1", [mobile]);
    expect((await call(real, "POST", "/api/auth/otp/verify", { body: { mobile, code } })).statusCode).toBe(400);
  });
  it("حساب مسدود: پاسخ درخواست مثل بقیه، پیامک نمی‌رود، ورود ممکن نیست", async () => {
    const mobile = "09129990006";
    await db.pool.query("INSERT INTO iam_users(id, mobile, display_name, status) VALUES (UUID(), $1, 'مسدود', 'blocked')", [mobile]);
    const r = await call(real, "POST", "/api/auth/otp/request", { body: { mobile } });
    const ok = await call(real, "POST", "/api/auth/otp/request", { body: { mobile: "09129990007" } });
    expect(r.statusCode).toBe(200); expect(Object.keys(r.json())).toEqual(Object.keys(ok.json()));
    expect(sms.lastFor(mobile)).toBeNull();
    expect((await call(real, "POST", "/api/auth/otp/verify", { body: { mobile, code: "12345" } })).statusCode).toBe(400);
  });
  it("توکن نشست خام در پایگاه داده نیست؛ خروج و خروج از همه نشست را باطل می‌کند", async () => {
    const c1 = await login(fixed, M.customer1), c2 = await login(fixed, M.customer1);
    expect(c1).not.toBe(c2); // هر ورود توکن تازه (جلوگیری از session fixation)
    const tok = c1.split("=")[1]!;
    const rows = await db.pool.query("SELECT token_hash FROM iam_sessions"); expect(JSON.stringify(rows.rows)).not.toContain(tok);
    expect((await call(fixed, "GET", "/api/auth/me", { cookie: c1 })).json().authenticated).toBe(true);
    await call(fixed, "POST", "/api/auth/logout", { cookie: c1 });
    expect((await call(fixed, "GET", "/api/auth/me", { cookie: c1 })).json().authenticated).toBe(false);
    expect((await call(fixed, "GET", "/api/auth/me", { cookie: c2 })).json().authenticated).toBe(true);
    await call(fixed, "POST", "/api/auth/logout-all", { cookie: c2 });
    expect((await call(fixed, "GET", "/api/auth/me", { cookie: c2 })).json().authenticated).toBe(false);
  });
  it("نشست منقضی یا کاربر مسدودشده بلافاصله بی‌اعتبار است", async () => {
    const c = await login(fixed, "09129990008");
    expect((await call(fixed, "GET", "/api/me/addresses", { cookie: c })).statusCode).toBe(200);
    await db.pool.query("UPDATE iam_sessions s JOIN iam_users u ON u.id = s.user_id SET s.expires_at = UTC_TIMESTAMP(6) - INTERVAL 1 SECOND WHERE u.mobile = '09129990008'");
    expect((await call(fixed, "GET", "/api/me/addresses", { cookie: c })).statusCode).toBe(401);
    const c2 = await login(fixed, "09129990008");
    await db.pool.query("UPDATE iam_users SET status = 'blocked' WHERE mobile = '09129990008'");
    expect((await call(fixed, "GET", "/api/me/addresses", { cookie: c2 })).statusCode).toBe(401);
  });
  it("CSRF: مبدأ نامعتبر یا نبود Origin/هدر کمکی رد می‌شود", async () => {
    const r1 = await fixed.inject({ method: "POST", url: "/api/auth/otp/request", payload: { mobile: M.customer1 }, headers: { origin: "https://evil.example" } });
    expect(r1.statusCode).toBe(403);
    const r2 = await fixed.inject({ method: "POST", url: "/api/auth/otp/request", payload: { mobile: M.customer1 } });
    expect(r2.statusCode).toBe(403);
    const r3 = await fixed.inject({ method: "POST", url: "/api/auth/otp/request", payload: { mobile: M.customer1 }, headers: { "x-requested-with": "khanehara" } });
    expect(r3.statusCode).toBe(200);
  });
  it("ورودی اضافه یا نادرست ۴۰۰ می‌دهد و اطلاعات داخلی فاش نمی‌شود", async () => {
    const r = await call(fixed, "POST", "/api/auth/otp/request", { body: { mobile: M.customer1, role: "admin" } });
    expect(r.statusCode).toBe(400); expect(r.body).not.toMatch(/at |\.ts|sql/i);
  });
});

describe("کنترل دسترسی: نقش‌ها و مالکیت (دو فروشنده، دو مشتری)", () => {
  let admin = "", arman = "", choob = "", c1 = "", c2 = "", armanId = "", choobId = "", avangId = "", ownId = "";
  beforeAll(async () => {
    [admin, arman, choob, c1, c2] = await Promise.all([login(fixed, M.admin), login(fixed, M.armanOwner), login(fixed, M.choobOwner), login(fixed, M.customer1), login(fixed, M.customer2)]);
    [armanId, choobId, avangId, ownId] = await Promise.all([idOf("arman"), idOf("choob"), idOf("avang"), idOf("own")]);
  });

  it("نقش‌ها و فروشنده‌ها از روی پایگاه داده در /me می‌آیند، نه از درخواست", async () => {
    const a = (await call(fixed, "GET", "/api/auth/me", { cookie: admin })).json(); expect(a.user.roles).toContain("admin"); expect(a.landing).toBe("/admin");
    const s = (await call(fixed, "GET", "/api/auth/me", { cookie: arman })).json(); expect(s.user.sellerIds).toEqual([armanId]); expect(s.landing).toBe("/panel"); expect(s.user.roles).not.toContain("admin");
    expect((await call(fixed, "GET", "/api/auth/me", { cookie: c1 })).json().landing).toBe("/account");
    // تلاش برای تزریق نقش از طریق هدر/کوئری اثری ندارد
    const sneaky = await call(fixed, "GET", "/api/admin/sellers?role=admin", { cookie: c1, headers: { "x-role": "admin", "x-user-id": "x" } });
    expect(sneaky.statusCode).toBe(403);
  });

  it("ماتریس نقش × مسیر", async () => {
    const who: [string, string, number[]][] = [
      // [نام, کوکی, وضعیت‌های مورد انتظار برای: addresses, admin list, seller arman profile, seller choob profile]
      ["anonymous", "", [401, 401, 401, 401]],
      ["customer1", c1, [200, 403, 403, 403]],
      ["armanOwner", arman, [200, 403, 200, 404]],
      ["choobOwner", choob, [200, 403, 404, 200]],
      ["admin", admin, [200, 200, 403, 403]],
    ];
    for (const [name, ck, exp] of who) {
      const got = [
        (await call(fixed, "GET", "/api/me/addresses", { cookie: ck })).statusCode,
        (await call(fixed, "GET", "/api/admin/sellers", { cookie: ck })).statusCode,
        (await call(fixed, "GET", `/api/seller/${armanId}/profile`, { cookie: ck })).statusCode,
        (await call(fixed, "GET", `/api/seller/${choobId}/profile`, { cookie: ck })).statusCode,
      ];
      expect(got, name).toEqual(exp);
    }
  });

  it("مشتری ۲ با تغییر شناسه نشانی مشتری ۱ را نه می‌بیند، نه تغییر می‌دهد، نه حذف می‌کند", async () => {
    const mk = await call(fixed, "POST", "/api/me/addresses", { cookie: c1, body: { label: "کار", recipient: "مشتری یک", mobile: M.customer1, city: "تهران", address: "خیابان نمونه، پلاک ۵", postalCode: "۱۱۱۱۱۱۱۱۱۱" } });
    expect(mk.statusCode).toBe(201); const id = mk.json().item.id as string;
    expect(mk.json().item.postalCode).toBe("1111111111");
    const l2 = (await call(fixed, "GET", "/api/me/addresses", { cookie: c2 })).json().items as { id: string }[];
    expect(l2.some((x) => x.id === id)).toBe(false);
    const foreign = [await call(fixed, "PATCH", `/api/me/addresses/${id}`, { cookie: c2, body: { city: "هک" } }), await call(fixed, "DELETE", `/api/me/addresses/${id}`, { cookie: c2 })];
    const ghost = [await call(fixed, "PATCH", `/api/me/addresses/${GHOST}`, { cookie: c2, body: { city: "هک" } }), await call(fixed, "DELETE", `/api/me/addresses/${GHOST}`, { cookie: c2 })];
    expect(foreign.map((r) => r.statusCode)).toEqual([404, 404]);
    expect(foreign.map((r) => r.body)).toEqual(ghost.map((r) => r.body)); // پاسخ «ناموجود» و «متعلق به دیگری» یکسان است
    // مدیر هم از مسیر مشتری به داده‌ی مشتری دسترسی ندارد
    expect((await call(fixed, "DELETE", `/api/me/addresses/${id}`, { cookie: admin })).statusCode).toBe(404);
    expect((await call(fixed, "PATCH", `/api/me/addresses/not-a-uuid`, { cookie: c2, body: { city: "x" } })).statusCode).toBe(404);
    const row = await db.pool.query("SELECT city, user_id FROM customers_addresses WHERE id = $1", [id]); expect(row.rows[0].city).toBe("تهران");
    // مالک می‌تواند
    expect((await call(fixed, "PATCH", `/api/me/addresses/${id}`, { cookie: c1, body: { city: "کرج" } })).statusCode).toBe(200);
    expect((await call(fixed, "DELETE", `/api/me/addresses/${id}`, { cookie: c1 })).statusCode).toBe(204);
  });
  it("تزریق مالک: ارسال user_id در بدنه رد می‌شود و نشانی همیشه برای کاربر نشست ساخته می‌شود", async () => {
    const bad = await call(fixed, "POST", "/api/me/addresses", { cookie: c2, body: { label: "x", recipient: "علی", mobile: M.customer2, city: "اصفهان", address: "نشانی نمونه ۱۲", postalCode: "2222222222", user_id: "other" } });
    expect(bad.statusCode).toBe(400);
    const ok = await call(fixed, "POST", "/api/me/addresses", { cookie: c2, body: { label: "x", recipient: "علی", mobile: M.customer2, city: "اصفهان", address: "نشانی نمونه ۱۲", postalCode: "2222222222" } });
    const who = await db.pool.query<{ mobile: string }>("SELECT u.mobile FROM customers_addresses a JOIN iam_users u ON u.id = a.user_id WHERE a.id = $1", [ok.json().item.id]);
    expect(who.rows[0]!.mobile).toBe(M.customer2);
  });

  it("فروشنده ۱ با تغییر شناسهٔ فروشنده در URL به پروفایل/ویرایش فروشنده ۲ نمی‌رسد", async () => {
    const foreignGet = await call(fixed, "GET", `/api/seller/${choobId}/profile`, { cookie: arman });
    const ghostGet = await call(fixed, "GET", `/api/seller/${GHOST}/profile`, { cookie: arman });
    expect(foreignGet.statusCode).toBe(404); expect(foreignGet.body).toBe(ghostGet.body);
    const before = (await db.pool.query("SELECT name, city, shipping_rial FROM sellers_sellers WHERE id = $1", [choobId])).rows[0];
    const p = await call(fixed, "PATCH", `/api/seller/${choobId}/profile`, { cookie: arman, body: { name: "تصاحب", city: "هک" } });
    expect(p.statusCode).toBe(404);
    expect((await db.pool.query("SELECT name, city, shipping_rial FROM sellers_sellers WHERE id = $1", [choobId])).rows[0]).toEqual(before);
    expect((await call(fixed, "GET", `/api/seller/${avangId}/profile`, { cookie: choob })).statusCode).toBe(404);
    expect((await call(fixed, "GET", `/api/seller/${ownId}/profile`, { cookie: arman })).statusCode).toBe(404);
  });
  it("فروشنده فقط فیلدهای مجاز پروفایل را عوض می‌کند؛ کمیسیون/بیعانه/نوع/وضعیت رد می‌شود", async () => {
    for (const evil of [{ commission_bp: 0 }, { commissionBp: 0 }, { deposit_enabled: true }, { kind: "platform" }, { status: "active" }, { id: choobId }, { shippingRial: "12.5" }, { shippingRial: "-5" }])
      expect((await call(fixed, "PATCH", `/api/seller/${armanId}/profile`, { cookie: arman, body: evil })).statusCode, JSON.stringify(evil)).toBe(400);
    const ok = await call(fixed, "PATCH", `/api/seller/${armanId}/profile`, { cookie: arman, body: { city: "کرج", shippingRial: "4600000" } });
    expect(ok.statusCode).toBe(200); expect(ok.json().seller.shippingRial).toBe("4600000"); expect(ok.json().seller.city).toBe("کرج");
    const row = (await db.pool.query("SELECT commission_bp, deposit_enabled FROM sellers_sellers WHERE id = $1", [armanId])).rows[0]; expect(row.commission_bp).toBe(800); expect(row.deposit_enabled).toBe(true);
    await call(fixed, "PATCH", `/api/seller/${armanId}/profile`, { cookie: arman, body: { city: "تهران", shippingRial: "4500000" } });
  });
  it("شرایط مالی فقط توسط مدیر: فروشنده (حتی برای خودش) و مشتری ممنوع", async () => {
    for (const ck of [arman, c1, ""]) expect([401, 403]).toContain((await call(fixed, "PATCH", `/api/admin/sellers/${armanId}/terms`, { cookie: ck, body: { commission: { mode: "custom", bp: 0 } } })).statusCode);
    expect((await db.pool.query("SELECT commission_bp FROM sellers_sellers WHERE id = $1", [armanId])).rows[0].commission_bp).toBe(800);
    // فروشنده نرخ مؤثر خودش را می‌بیند (فقط‌خواندنی)
    expect((await call(fixed, "GET", `/api/seller/${armanId}/profile`, { cookie: arman })).json().seller.terms.commission).toEqual({ bp: 800, source: "custom" });
  });
  it("کمیسیون: «صفر اختصاصی» با «استفاده از پیش‌فرض» متفاوت است و فروشگاه خودمان ثابت", async () => {
    const set = (id: string, body: unknown) => call(fixed, "PATCH", `/api/admin/sellers/${id}/terms`, { cookie: admin, body });
    const a = await set(avangId, { commission: { mode: "custom", bp: 0 }, reason: "آزمون" }); expect(a.json().seller.terms.commission).toEqual({ bp: 0, source: "custom_zero" });
    const b = await set(avangId, { commission: { mode: "default" } }); expect(b.json().seller.terms.commission).toEqual({ bp: 1000, source: "default" });
    expect((await db.pool.query("SELECT commission_bp FROM sellers_sellers WHERE id = $1", [avangId])).rows[0].commission_bp).toBeNull();
    for (const bad of [{ commission: { mode: "custom", bp: 10001 } }, { commission: { mode: "custom", bp: -1 } }, { commission: { mode: "custom", bp: 7.5 } }, { commission: { mode: "custom" } }, { deposit: { enabled: true, mode: "custom", bp: 0 } }, { deposit: { enabled: true, mode: "custom" } }, {}])
      expect((await set(avangId, bad)).statusCode, JSON.stringify(bad)).toBe(400);
    expect((await set(ownId, { commission: { mode: "custom", bp: 500 } })).statusCode).toBe(409);
    expect((await set(GHOST, { commission: { mode: "default" } })).statusCode).toBe(404);
    const list = (await call(fixed, "GET", "/api/admin/sellers", { cookie: admin })).json();
    const own = list.items.find((s: { slug: string }) => s.slug === "own"); expect(own.terms.commission).toEqual({ bp: 0, source: "platform_exempt" }); expect(own.terms.subscription).toBe("exempt"); expect(own.terms.deposit.enabled).toBe(false);
  });
  it("بیعانه: کلید فعال‌سازی مستقل، درصد پیش‌فرض و اختصاصی", async () => {
    const set = (id: string, body: unknown) => call(fixed, "PATCH", `/api/admin/sellers/${id}/terms`, { cookie: admin, body });
    expect((await set(choobId, { deposit: { enabled: true, mode: "default" } })).json().seller.terms.deposit).toEqual({ enabled: true, bp: 3000, source: "default" });
    expect((await set(choobId, { deposit: { enabled: true, mode: "custom", bp: 4500 } })).json().seller.terms.deposit).toEqual({ enabled: true, bp: 4500, source: "custom" });
    expect((await set(choobId, { deposit: { enabled: false } })).json().seller.terms.deposit).toEqual({ enabled: false, bp: null, source: "disabled" });
    // خاموش‌کردن بیعانه نرخ اختصاصی را نگه می‌دارد؛ روشن‌کردن دوباره همان را برمی‌گرداند
    expect((await set(choobId, { deposit: { enabled: true } })).json().seller.terms.deposit).toEqual({ enabled: true, bp: 4500, source: "custom" });
    await set(choobId, { deposit: { enabled: false, mode: "default" }, commission: { mode: "custom", bp: 0 } });
  });
  it("هر تغییر شرایط در لاگ ممیزی (فقط‌افزودنی) با قبل/بعد ثبت می‌شود و OTP در لاگ نیست", async () => {
    const r = await db.pool.query<{ actor_id: string; before_json: unknown; after_json: unknown; reason: string }>("SELECT actor_id, before_json, after_json, reason FROM ops_audit_log WHERE action = 'seller.terms_updated' AND reason = 'آزمون' LIMIT 1");
    expect(r.rowCount).toBe(1); expect(JSON.stringify(r.rows[0]!.before_json)).toContain("commission_bp"); expect(JSON.stringify(r.rows[0]!.after_json)).toContain("commission_bp");
    await expect(db.pool.query("UPDATE ops_audit_log SET reason = 'x'")).rejects.toThrow();
    const all = JSON.stringify((await db.pool.query("SELECT entity_id, before_json, after_json, reason FROM ops_audit_log")).rows);
    expect(all).not.toContain("12345");
  });
  it("قیود پایگاه داده: فقط یک فروشگاه پلتفرم و بدون کمیسیون/اشتراک", async () => {
    await expect(db.pool.query("INSERT INTO sellers_sellers(id, slug, name, city, kind, commission_bp, subscription_state) VALUES (UUID(),'p2','x','y','platform',0,'exempt')")).rejects.toThrow();
    await expect(db.pool.query("UPDATE sellers_sellers SET commission_bp = 5 WHERE slug = 'own'")).rejects.toThrow();
    await expect(db.pool.query("UPDATE sellers_sellers SET commission_bp = 10001 WHERE slug = 'arman'")).rejects.toThrow();
  });
});

describe("منطق خالص کمیسیون/بیعانه (پیش‌فرض تعیین‌نشده صفر فرض نمی‌شود)", () => {
  const none: PlatformDefaults = { commissionBp: null, commissionState: null, depositBp: null, depositState: null, commissionBase: "items", depositBase: "total", basisState: "sample", basisProblems: [], holdMinutes: 60 };
  it("پیش‌فرض تعیین‌نشده → default_missing با bp=null", () => {
    expect(effectiveCommission({ kind: "third_party", commission_bp: null }, none)).toEqual({ bp: null, source: "default_missing" });
    expect(effectiveCommission({ kind: "third_party", commission_bp: 0 }, none)).toEqual({ bp: 0, source: "custom_zero" });
    expect(effectiveDeposit({ kind: "third_party", deposit_enabled: true, deposit_bp: null }, none)).toEqual({ enabled: true, bp: null, source: "default_missing" });
    expect(effectiveCommission({ kind: "platform", commission_bp: null }, none)).toEqual({ bp: 0, source: "platform_exempt" });
  });
});
