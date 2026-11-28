import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
import { buildServer } from "../src/api/server.js";
import { seedDev, SEED_MOBILES as M } from "../src/dev/seed.js";

const ORIGIN = "http://127.0.0.1:3000";
let db: Awaited<ReturnType<typeof freshDb>>; let app: ReturnType<typeof buildServer>;
type R = { statusCode: number; json(): any; body: string; headers: Record<string, any> };
const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, o: { body?: unknown; cookie?: string } = {}) =>
  app.inject({ method, url, payload: o.body as object | undefined, headers: { origin: ORIGIN, ...(o.cookie ? { cookie: o.cookie } : {}) } }) as unknown as Promise<R>;
async function login(mobile: string) {
  await call("POST", "/api/auth/otp/request", { body: { mobile } });
  const r = await app.inject({ method: "POST", url: "/api/auth/otp/verify", payload: { mobile, code: "12345" }, headers: { origin: ORIGIN } });
  expect(r.statusCode).toBe(200); return String(r.headers["set-cookie"]).split(";")[0]!;
}
// داده‌های معتبر از نظر چک‌سام (ساخته‌شده در تست، نه هویت واقعی)
const nid = (b: string) => { const r = [...b].reduce((n, c, i) => n + Number(c) * (10 - i), 0) % 11; return b + (r < 2 ? r : 11 - r); };
const NID = nid("123456789"), NID2 = nid("987654321");
const iban = (() => { const body = "0629600000001003242001"; for (let c = 0; c < 100; c++) { const cd = String(c).padStart(2, "0"); const re = (body + "1827" + cd).replace(/./g, (x) => x); let r = 0; for (const ch of re) r = (r * 10 + Number(ch)) % 97; if (r === 1) return "IR" + cd + body; } throw new Error("iban"); })();
const luhnCard = (() => { for (let i = 0; i < 1000; i++) { const b = "603799" + String(1000000 + i * 7).padStart(9, "0"); for (let d = 0; d < 10; d++) { const v = b + d; if ([...v].reduce((n, c, k) => { const x = Number(c) * (k % 2 ? 1 : 2); return n + (x > 9 ? x - 9 : x); }, 0) % 10 === 0) return v; } } throw new Error("card"); })();
const PDF = Buffer.from("%PDF-1.4\n%test\n").toString("base64");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]).toString("base64");

let admin = "", u1 = "", u2 = "", arman = "";
const sec = (ck: string, s: string, data: unknown) => call("PUT", `/api/seller/application/sections/${s}`, { cookie: ck, body: { data } });
async function fillPersonal(ck: string, slug: string) {
  await call("POST", "/api/seller/application", { cookie: ck });
  const steps: [string, unknown][] = [
    ["identity", { entityType: "personal", firstName: "نمونه", lastName: "آزمایشی", nationalId: NID }],
    ["store", { storeName: "کارگاه آزمایشی", storeSlug: slug, storeDescription: "توضیح آزمایشی", activityType: "تولیدکننده", productCategory: "مبلمان" }],
    ["locations", { locationType: "workshop", province: "تهران", city: "تهران", landline: "02112345678", contactMobile: "09121112233", postalCode: "4567891234", unit: "۱", businessAddress: "آدرس آزمایشی", workingHours: "۹ تا ۱۷" }],
    ["bank", { bankOwner: "نمونه آزمایشی", bankName: "بانک نمونه", iban, accountNo: "1234567890", cardNo: luhnCard }],
    ["operations", { preparationDays: 3, coverage: "سراسر کشور", shippingType: "باربری", shippingPolicy: "طبق سیاست", installation: "ندارد", warranty: "۱۲ ماه", returnsContact: "نمونه", returnsMobile: "09121112233" }],
  ];
  for (const [s, d] of steps) { const r = await sec(ck, s, d); expect(r.statusCode, s + JSON.stringify(r.json())).toBe(200); }
}

beforeAll(async () => {
  db = await freshDb("applications"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool);
  app = buildServer(db.url, { env: { APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "500", OTP_MAX_PER_IP: "5000", AUTH_SECRET: "o".repeat(40), STORAGE_DIR: join(process.env.TMPDIR ?? "/tmp", "kh-test-docs-" + randomUUID()) } });
  [admin, u1, u2, arman] = [await login(M.admin), await login(M.customer1), await login(M.customer2), await login(M.armanOwner)];
  const body = "متن نمونهٔ آزمایشی؛ حقوقی نیست.";
  await db.pool.query("INSERT INTO seller_terms_versions(id, version, status, title, body, body_hash) VALUES ($1,1,'proposed','پیشنهادی نمونه',$2,$3)", [randomUUID(), body, createHash("sha256").update(body).digest("hex")]);
});
afterAll(async () => { await app.close(); await db.drop(); });

describe("درخواست همکاری فروشنده", () => {
  it("ورود لازم است و مدیر-بودن برای ادمین‌پنل", async () => {
    expect((await call("GET", "/api/seller/application")).statusCode).toBe(401);
    expect((await call("GET", "/api/admin/seller-applications", { cookie: u1 })).statusCode).toBe(403);
    expect((await call("GET", "/api/admin/seller-applications", { cookie: arman })).statusCode).toBe(403);
  });
  it("شروع idempotent؛ یک درخواست فعال برای هر کاربر", async () => {
    const a = (await call("POST", "/api/seller/application", { cookie: u1 })).json().application;
    const b = (await call("POST", "/api/seller/application", { cookie: u1 })).json().application;
    expect(a.id).toBe(b.id); expect(a.status).toBe("draft");
  });
  it("اعتبارسنجی چک‌سام و فیلد اضافه/نشانه‌گذاری", async () => {
    expect((await sec(u1, "identity", { entityType: "personal", nationalId: "1234567890" })).statusCode).toBe(400);
    expect((await sec(u1, "bank", { iban: "IR000000000000000000000000" })).statusCode).toBe(400);
    expect((await sec(u1, "store", { storeName: "<script>x</script>" })).statusCode).toBe(400);
    expect((await sec(u1, "store", { role: "admin" })).statusCode).toBe(400);
    expect((await sec(u1, "nope", {})).statusCode).toBe(404);
  });
  it("داده‌های حساس در DB رمز و در پاسخ نقاب‌دار است", async () => {
    await fillPersonal(u1, "own-test-shop");
    const app1 = (await call("GET", "/api/seller/application", { cookie: u1 })).json().application;
    expect(app1.sections.identity.nationalId).not.toContain(NID); expect(app1.sections.bank.iban).not.toContain(iban.slice(8, 20));
    const raw = (await db.pool.query<{ payload: string }>("SELECT payload FROM seller_application_sections WHERE application_id = $1 AND section IN ('identity','bank')", [app1.id])).rows;
    for (const r of raw) { expect(r.payload).not.toContain(NID); expect(r.payload).not.toContain(iban); expect(r.payload).not.toContain(luhnCard); }
    const logs = JSON.stringify((await db.pool.query("SELECT * FROM ops_audit_log")).rows, (_, v) => (typeof v === "bigint" ? String(v) : v));
    expect(logs).not.toContain(NID); expect(logs).not.toContain(iban);
  });
  it("نامک تکراری ۴۰۹", async () => {
    await call("POST", "/api/seller/application", { cookie: u2 });
    expect((await sec(u2, "store", { storeSlug: "own-test-shop" })).statusCode).toBe(409);
  });
  it("مدرک: نوع از محتوا؛ SVG/HTML رد؛ دانلود فقط مالک/مدیر با لینک امضاشده", async () => {
    const bad = await call("POST", "/api/seller/application/documents", { cookie: u1, body: { docType: "identity_document", contentBase64: Buffer.from("<svg onload=alert(1)>").toString("base64") } });
    expect(bad.statusCode).toBe(415);
    const ok = await call("POST", "/api/seller/application/documents", { cookie: u1, body: { docType: "identity_document", contentBase64: PDF } });
    expect(ok.statusCode, ok.body).toBe(200);
    await call("POST", "/api/seller/application/documents", { cookie: u1, body: { docType: "workplace_photo", contentBase64: PNG, publicConsent: false } });
    const doc = ok.json().application.documents[0];
    const link = (await call("GET", `/api/seller/application/documents/${doc.id}/link`, { cookie: u1 })).json().url as string;
    expect((await call("GET", link, { cookie: u1 })).statusCode).toBe(200);
    expect((await call("GET", link, { cookie: u2 })).statusCode).toBeGreaterThanOrEqual(400); // IDOR
    expect((await call("GET", link)).statusCode).toBe(401);
    expect((await call("GET", `/api/seller/application/documents/${doc.id}/link`, { cookie: u2 })).statusCode).toBe(404);
    expect((await call("DELETE", `/api/seller/application/documents/${doc.id}`, { cookie: u2 })).statusCode).toBe(404);
  });
  it("ارسال: بدون شرایط نهایی‌شده هم ممکن است با awaiting_final_terms؛ ناقص رد؛ تکرار بی‌اثر", async () => {
    expect((await call("POST", "/api/seller/application/submit", { cookie: u2, body: { confirmAccuracy: true, confirmReview: true } })).statusCode).toBe(422);
    const s1 = await call("POST", "/api/seller/application/submit", { cookie: u1, body: { confirmAccuracy: true, confirmReview: true } });
    expect(s1.statusCode, s1.body).toBe(200); expect(s1.json().application.status).toBe("submitted"); expect(s1.json().application.awaitingFinalTerms).toBe(true);
    const s2 = await call("POST", "/api/seller/application/submit", { cookie: u1, body: { confirmAccuracy: true, confirmReview: true } });
    expect(s2.json().replayed).toBe(true);
    expect((await sec(u1, "store", { storeName: "تغییر" })).statusCode).toBe(409);
    // پذیرش متن پیشنهادی ممنوع
    const tv = (await db.pool.query<{ id: string }>("SELECT id FROM seller_terms_versions LIMIT 1")).rows[0]!.id;
    expect((await call("POST", "/api/seller/application/terms", { cookie: u1, body: { versionId: tv, acceptTerms: true, acceptPrivacy: true } })).statusCode).toBe(409);
  });
  it("مدیر: بررسی، نمایش کامل با دلیل + ممیزی، درخواست اصلاح، تأیید → فروشندهٔ suspended", async () => {
    const id = (await call("GET", "/api/seller/application", { cookie: u1 })).json().application.id as string;
    let d = (await call("GET", `/api/admin/seller-applications/${id}`, { cookie: admin })).json().application;
    expect(JSON.stringify(d)).not.toContain(NID);
    expect((await call("GET", `/api/admin/seller-applications/${id}?reveal=1&reason=x`, { cookie: admin })).statusCode).toBe(400);
    const full = (await call("GET", `/api/admin/seller-applications/${id}?reveal=1&reason=بررسی+مدارک`, { cookie: admin })).json().application;
    expect(full.sections.identity.nationalId).toBe(NID);
    expect(Number((await db.pool.query<{ n: bigint }>("SELECT COUNT(*) AS n FROM ops_audit_log WHERE action = 'seller_application.reveal_sensitive'")).rows[0]!.n)).toBe(1);
    const dec = (action: string, extra: object = {}) => call("POST", `/api/admin/seller-applications/${id}/decision`, { cookie: admin, body: { action, expectedVersion: d.version, ...extra } });
    expect((await dec("approve")).statusCode).toBe(409); // بدون شروع بررسی
    expect((await call("POST", `/api/admin/seller-applications/${id}/decision`, { cookie: u1, body: { action: "start_review", expectedVersion: d.version } })).statusCode).toBe(403);
    let r = await dec("start_review"); expect(r.statusCode, r.body).toBe(200);
    d = (await call("GET", `/api/admin/seller-applications/${id}`, { cookie: admin })).json().application;
    expect((await dec("request_changes")).statusCode).toBe(400);
    r = await dec("request_changes", { publicMessage: "عکس محل کار واضح نیست" }); expect(r.statusCode).toBe(200);
    expect((await call("GET", "/api/seller/application", { cookie: u1 })).json().application.editable).toBe(true);
    await sec(u1, "store", { storeName: "کارگاه اصلاح‌شده" });
    expect((await call("POST", "/api/seller/application/submit", { cookie: u1, body: { confirmAccuracy: true, confirmReview: true } })).json().application.status).toBe("resubmitted");
    d = (await call("GET", `/api/admin/seller-applications/${id}`, { cookie: admin })).json().application;
    expect((await dec("start_review")).statusCode).toBe(200);
    d = (await call("GET", `/api/admin/seller-applications/${id}`, { cookie: admin })).json().application;
    r = await dec("approve"); expect(r.statusCode, r.body).toBe(200); expect(r.json().application.status).toBe("approved");
    const s = (await db.pool.query<{ status: string; slug: string }>("SELECT status, slug FROM sellers_sellers WHERE slug = 'own-test-shop'")).rows[0]!;
    expect(s.status).toBe("suspended");
    expect(Number((await db.pool.query<{ n: bigint }>("SELECT COUNT(*) AS n FROM sellers_members m JOIN sellers_sellers s ON s.id = m.seller_id WHERE s.slug = 'own-test-shop'")).rows[0]!.n)).toBe(1);
    // رقابت نسخه: تصمیم با نسخهٔ کهنه ۴۰۹
    expect((await dec("reject", { publicMessage: "x" })).statusCode).toBe(409);
  });
  it("لیست ادمین: صفحه‌بندی/فیلتر سروری و موبایل نقاب‌دار", async () => {
    const r = (await call("GET", "/api/admin/seller-applications?status=approved&size=5", { cookie: admin })).json();
    expect(r.total).toBe(1); expect(r.items[0].mobile).toContain("•••"); expect(r.items[0].storeSlug).toBe("own-test-shop");
  });
});

describe("فروشندگان: جست‌وجوی سروری و ویرایش گروهی", () => {
  const post = (cookie: string, body: unknown) => app.inject({ method: "POST", url: "/api/admin/sellers/bulk-edit", payload: body as object, headers: { origin: ORIGIN, cookie } }) as unknown as Promise<R>;
  it("جست‌وجو/صفحه‌بندی؛ غیرمدیر ۴۰۳", async () => {
    expect((await call("GET", "/api/admin/sellers/search", { cookie: arman })).statusCode).toBe(403);
    const r = (await call("GET", "/api/admin/sellers/search?size=1&page=1&sort=name", { cookie: admin })).json();
    expect(r.items.length).toBe(1); expect(r.total).toBeGreaterThan(1);
    expect((await call("GET", "/api/admin/sellers/search?status=suspended", { cookie: admin })).json().items.every((x: any) => x.status === "suspended")).toBe(true);
  });
  it("پیش‌نمایش چیزی نمی‌نویسد؛ اعمال می‌نویسد؛ فروشگاه خود سایت رد؛ فروشندهٔ ناموجود رد", async () => {
    const all = (await call("GET", "/api/admin/sellers/search?size=100", { cookie: admin })).json().items as any[];
    const tp = all.find((x) => x.kind === "third_party"), pf = all.find((x) => x.kind === "platform");
    const body = { ids: [tp.id, pf.id, "nope"], changes: { commission: { mode: "custom", bp: 700 } } };
    expect((await post(u1, { ...body, mode: "preview" })).statusCode).toBe(403);
    const pv = (await post(admin, { ...body, mode: "preview" })).json();
    expect(pv.applied).toBe(0); expect(pv.results.map((r: any) => r.skipped ?? "ok")).toEqual(["ok", "platform_terms_fixed", "not_found"]);
    const cur = async () => Number((await db.pool.query<{ c: number | null }>("SELECT commission_bp AS c FROM sellers_sellers WHERE id = $1", [tp.id])).rows[0]!.c ?? -1);
    const before = await cur(); expect(before).not.toBe(700);
    expect((await post(admin, { ...body, mode: "apply", reason: "آزمون" })).json().applied).toBe(1);
    expect(await cur()).toBe(700);
    expect((await post(admin, { ids: [tp.id], changes: { commission: { mode: "default" } }, mode: "apply" })).statusCode).toBe(200);
    expect(await cur()).toBe(-1); // «پیش‌فرض» = NULL، نه صفر اختصاصی
    expect((await post(admin, { ids: [tp.id], changes: {}, mode: "apply" })).statusCode).toBe(400);
  });
});
