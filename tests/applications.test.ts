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
const call = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, o: { body?: unknown; cookie?: string } = {}) =>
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
    expect((await call("POST", "/api/seller/application/terms", { cookie: u1, body: { versionId: tv, bodyHash: "0".repeat(64), acceptTerms: true, acceptPrivacy: true } })).statusCode).toBe(409);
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
  const mk = async (slug: string, o: { onboarding?: number; status?: string } = {}) => { const id = randomUUID(); await db.pool.query("INSERT INTO sellers_sellers(id, slug, name, city, kind, status, onboarding_required) VALUES ($1,$2,$3,'تهران','third_party',$4,$5)", [id, slug, "فروشندهٔ " + slug, o.status ?? "suspended", o.onboarding ?? 0]); return id; };
  const row = async (id: string) => (await db.pool.query<any>("SELECT commission_bp c, status, version v, settlement_enabled se FROM sellers_sellers WHERE id = $1", [id])).rows[0]!;
  const auditCount = async (action: string) => Number((await db.pool.query<any>("SELECT COUNT(*) n FROM ops_audit_log WHERE action = $1", [action])).rows[0].n);
  it("پیش‌نمایش چیزی نمی‌نویسد و نسخه/شناسه می‌دهد؛ اعمال با دلیل؛ پلتفرم و ناموجود مستثنا", async () => {
    const tp = await mk("bulk-a"); const all = (await call("GET", "/api/admin/sellers/search?size=100", { cookie: admin })).json().items as any[]; const pf = all.find((x) => x.kind === "platform");
    const body = { ids: [tp, pf.id, "nope"], changes: { commission: { mode: "custom", bp: 700 } } };
    expect((await post(u1, { ...body, mode: "preview" })).statusCode).toBe(403);
    const pv = (await post(admin, { ...body, mode: "preview" })).json();
    expect(pv.previewId).toBeTruthy(); expect(pv.defaultsVersion).toBeTruthy(); expect(pv.effectiveAt).toBeTruthy();
    expect(pv.items.map((r: any) => r.outcome)).toEqual(["change", "excluded", "excluded"]); expect(pv.items[0].version).toBe(1);
    expect((await row(tp)).c).toBeNull(); // پیش‌نمایش ننوشته
    expect((await post(admin, { mode: "apply", previewId: pv.previewId })).statusCode).toBe(400); // دلیل اجباری
    expect((await row(tp)).c).toBeNull();
    const ap = (await post(admin, { mode: "apply", previewId: pv.previewId, reason: "آزمون" })).json();
    expect(ap.counts).toEqual({ requested: 3, changed: 1, unchanged: 0, excluded: 2, failed: 0 });
    const r = await row(tp); expect(r.c).toBe(700); expect(r.v).toBe(2);
  });
  it("تکرار/دوبار کلیک: همان نتیجه، بدون ممیزی و نسخهٔ تازه", async () => {
    const tp = await mk("bulk-b"); const pv = (await post(admin, { ids: [tp], changes: { commission: { mode: "custom", bp: 500 } }, mode: "preview" })).json();
    const n0 = await auditCount("seller.bulk_edit");
    const a1 = (await post(admin, { mode: "apply", previewId: pv.previewId, reason: "اولین بار" })).json(); const a2 = (await post(admin, { mode: "apply", previewId: pv.previewId, reason: "اولین بار" })).json();
    expect(a1.replayed).toBe(false); expect(a2.replayed).toBe(true); expect(a2.counts).toEqual(a1.counts);
    expect(await auditCount("seller.bulk_edit")).toBe(n0 + 1); expect((await row(tp)).v).toBe(2);
  });
  it("تغییر فروشنده بین پیش‌نمایش و اعمال ⇒ ۴۰۹ و هیچ نوشتنی", async () => {
    const t1 = await mk("bulk-c1"), t2 = await mk("bulk-c2"); const pv = (await post(admin, { ids: [t1, t2], changes: { commission: { mode: "custom", bp: 300 } }, mode: "preview" })).json();
    expect((await call("PATCH", `/api/admin/sellers/${t2}/profile`, { cookie: admin, body: { city: "شیراز" } })).statusCode).toBe(200);
    const r = await post(admin, { mode: "apply", previewId: pv.previewId, reason: "بعد از تغییر" });
    expect(r.statusCode).toBe(409); expect(r.json().error.code).toBe("stale_version"); expect(r.json().error.conflicts[0].id).toBe(t2);
    expect((await row(t1)).c).toBeNull(); expect((await row(t2)).c).toBeNull();
  });
  it("تغییر پیش‌فرض‌های سکو بین پیش‌نمایش و اعمال ⇒ ۴۰۹", async () => {
    const t = await mk("bulk-d"); const pv = (await post(admin, { ids: [t], changes: { deposit: { enabled: true, mode: "default" } }, mode: "preview" })).json();
    await db.pool.query("INSERT INTO config_setting_values(id, setting_key, value, state, set_by, reason) VALUES (UUID(), 'payments.deposit.default_bp', '2750', 'sample', 'test', 'آزمون')");
    const r = await post(admin, { mode: "apply", previewId: pv.previewId, reason: "پس از تغییر پیش‌فرض" });
    expect(r.statusCode).toBe(409); expect(r.json().error.code).toBe("defaults_changed"); expect((await row(t)).v).toBe(1);
  });
  it("«بدون تغییر»، «پیش‌فرض» و «اختصاصی صفر» مستقل‌اند؛ شمارش دقیق", async () => {
    const t = await mk("bulk-e"); const pre = (b: unknown) => post(admin, { ids: [t], changes: b, mode: "preview" }).then((r) => r.json());
    const zero = await pre({ commission: { mode: "custom", bp: 0 } }); expect(zero.items[0].outcome).toBe("change");
    await post(admin, { mode: "apply", previewId: zero.previewId, reason: "صفر اختصاصی" }); expect((await row(t)).c).toBe(0);
    expect((await pre({ commission: { mode: "custom", bp: 0 } })).items[0].outcome).toBe("unchanged");
    const def = await pre({ commission: { mode: "default" } }); expect(def.items[0].outcome).toBe("change");
    await post(admin, { mode: "apply", previewId: def.previewId, reason: "برگشت به پیش‌فرض" }); expect((await row(t)).c).toBeNull();
    const un = await post(admin, { ids: [t], changes: { commission: { mode: "default" } }, mode: "preview" }); const ap = (await post(admin, { mode: "apply", previewId: un.json().previewId, reason: "بدون تغییر" })).json();
    expect(ap.counts).toEqual({ requested: 1, changed: 0, unchanged: 1, excluded: 0, failed: 0 });
  });
  it("اشتراک با زمان شروع/پایان؛ پایان قبل از شروع ۴۰۰", async () => {
    const t = await mk("bulk-f");
    expect((await post(admin, { ids: [t], changes: { subscription: { state: "active", startsAt: "2026-02-01T00:00:00.000Z", endsAt: "2026-01-01T00:00:00.000Z" } }, mode: "preview" })).statusCode).toBe(400);
    const pv = (await post(admin, { ids: [t], changes: { subscription: { state: "active", startsAt: "2030-01-01T00:00:00.000Z", endsAt: "2031-01-01T00:00:00.000Z" } }, mode: "preview" })).json();
    await post(admin, { mode: "apply", previewId: pv.previewId, reason: "اشتراک آینده" });
    const v = (await call("GET", `/api/admin/sellers/${t}`, { cookie: admin })).json().seller; expect(v.subscriptionStartsAt).toBe("2030-01-01T00:00:00.000Z"); expect(v.terms.subscription).toBe("none"); // هنوز شروع نشده
  });
  it("دروازه: فعال‌سازی فروشندهٔ دارای پیش‌نیاز ناقص از همهٔ مسیرها رد می‌شود؛ شکست جزئی در گروهی", async () => {
    const bad = await mk("gate-a", { onboarding: 1 }), ok = await mk("gate-b");
    const r = await call("PATCH", `/api/admin/sellers/${bad}/profile`, { cookie: admin, body: { status: "active" } });
    expect(r.statusCode).toBe(409); expect(r.json().error.code).toBe("activation_blocked"); expect(r.json().error.reasons).toContain("application_not_approved");
    expect((await call("PATCH", `/api/admin/sellers/${bad}/profile`, { cookie: admin, body: { settlementEnabled: true } })).statusCode).toBe(409);
    const pv = (await post(admin, { ids: [bad, ok], changes: { status: "active" }, mode: "preview" })).json();
    expect(pv.items.map((i: any) => i.outcome)).toEqual(["blocked", "change"]); expect(pv.items[0].reasons).toContain("identity_not_verified");
    const ap = (await post(admin, { mode: "apply", previewId: pv.previewId, reason: "فعال‌سازی گروهی" })).json();
    expect(ap.counts).toEqual({ requested: 2, changed: 1, unchanged: 0, excluded: 0, failed: 1 }); // شکست جزئی با علت دقیق
    expect(ap.items[0].reasons).toContain("identity_not_verified"); expect((await row(bad)).status).toBe("suspended"); expect((await row(ok)).status).toBe("active");
  });
  it("انتخاب در چند صفحه یک عملیات واحد است", async () => {
    const ids: string[] = []; for (let i = 0; i < 5; i++) ids.push(await mk("page-" + i));
    const p1 = (await call("GET", "/api/admin/sellers/search?q=page-&size=3&page=1&sort=slug", { cookie: admin })).json(), p2 = (await call("GET", "/api/admin/sellers/search?q=page-&size=3&page=2&sort=slug", { cookie: admin })).json();
    const sel = [...p1.items, ...p2.items].map((x: any) => x.id); expect(sel.length).toBe(5);
    const pv = (await post(admin, { ids: sel, changes: { commission: { mode: "custom", bp: 450 } }, mode: "preview" })).json();
    const ap = (await post(admin, { mode: "apply", previewId: pv.previewId, reason: "چند صفحه" })).json(); expect(ap.counts.changed).toBe(5);
    for (const i of ids) expect((await row(i)).c).toBe(450);
  });
});

describe("قرارداد: نمایش متن واقعی، پذیرش مقید به نسخه و hash، چرخهٔ انتشار", () => {
  let admin2 = "", user = "", adminId = "";
  const api = (cookie: string, method: "GET" | "POST" | "PATCH", url: string, body?: unknown) => call(method, url, { cookie, body });
  const accept = (id: string, bodyHash: unknown, extra: object = {}) => api(user, "POST", "/api/seller/application/terms", { versionId: id, bodyHash, acceptTerms: true, acceptPrivacy: true, ...extra });
  const view = async () => (await api(user, "GET", "/api/seller/application")).json().application.terms;
  const BODY1 = "ماده ۱ — متن نمونهٔ آزمایشی نسخهٔ دوم؛ حقوقی نیست و فقط برای آزمون است.\nماده ۲ — <script>alert(1)</script>";
  beforeAll(async () => {
    const mobile = "09129990042"; user = await login(mobile); await call("POST", "/api/seller/application", { cookie: user });
    await db.pool.query("INSERT IGNORE INTO iam_users(id, mobile, display_name) VALUES (UUID(), '09129990077', 'مدیر دوم')");
    const uid = (await db.pool.query<{ id: string }>("SELECT id FROM iam_users WHERE mobile = '09129990077'")).rows[0]!.id; await db.pool.query("INSERT IGNORE INTO iam_user_roles(user_id, role) VALUES ($1,'admin')", [uid]);
    admin2 = await login("09129990077"); adminId = uid;
  });
  it("متن پیشنهادی نمایش داده می‌شود ولی نهایی نیست و پذیرفته نمی‌شود", async () => {
    const t = await view(); expect(t.status).toBe("proposed"); expect(t.final).toBe(false); expect(t.body.length).toBeGreaterThan(10); expect(t.bodyHash).toMatch(/^[0-9a-f]{64}$/);
    const r = await accept(t.id, t.bodyHash); expect(r.statusCode).toBe(409); expect(r.json().error.code).toBe("terms_not_final");
  });
  it("چرخه: ساخت → ویرایش → تأیید مالک (قاعدهٔ دو نفر) → انتشار با دلیل؛ تغییرناپذیری", async () => {
    expect((await api(user, "POST", "/api/admin/seller-terms", { title: "x", body: BODY1 })).statusCode).toBe(403);
    const c = (await api(admin, "POST", "/api/admin/seller-terms", { title: "شرایط همکاری — نمونه", body: "کوتاه" })).statusCode; expect(c).toBe(400);
    const v = (await api(admin, "POST", "/api/admin/seller-terms", { title: "شرایط همکاری — نمونه", body: BODY1 })).json().version; expect(v.status).toBe("proposed");
    expect((await api(admin, "POST", `/api/admin/seller-terms/${v.id}/publish`, { bodyHash: v.bodyHash, reason: "انتشار زودهنگام" })).json().error.code).toBe("owner_approval_required");
    expect((await api(admin, "POST", `/api/admin/seller-terms/${v.id}/owner-approve`, { bodyHash: v.bodyHash })).json().error.code).toBe("two_person_rule");
    const e = (await api(admin, "PATCH", `/api/admin/seller-terms/${v.id}`, { title: "شرایط همکاری — نمونه", body: BODY1 + "\nماده ۳ — افزوده" })).json().version; expect(e.bodyHash).not.toBe(v.bodyHash);
    expect((await api(admin2, "POST", `/api/admin/seller-terms/${v.id}/owner-approve`, { bodyHash: v.bodyHash })).json().error.code).toBe("terms_changed"); // hash قدیمی
    expect((await api(admin2, "POST", `/api/admin/seller-terms/${v.id}/owner-approve`, { bodyHash: e.bodyHash })).json().version.status).toBe("approved");
    await api(admin, "PATCH", `/api/admin/seller-terms/${v.id}`, { title: "شرایط همکاری — نمونه", body: BODY1 + "\nماده ۳ — افزوده‌شدهٔ دوباره" }); // ویرایش تأیید را باطل می‌کند
    const st = (await api(admin, "GET", `/api/admin/seller-terms/${v.id}`)).json().version; expect(st.status).toBe("proposed"); expect(st.ownerApprovedBy).toBeNull();
    await api(admin2, "POST", `/api/admin/seller-terms/${v.id}/owner-approve`, { bodyHash: st.bodyHash });
    expect((await api(admin, "POST", `/api/admin/seller-terms/${v.id}/publish`, { bodyHash: st.bodyHash })).statusCode).toBe(400);
    expect((await api(admin, "POST", `/api/admin/seller-terms/${v.id}/publish`, { bodyHash: st.bodyHash, reason: "انتشار آزمایشی" })).json().version.status).toBe("published");
    expect((await api(admin, "PATCH", `/api/admin/seller-terms/${v.id}`, { title: "شرایط همکاری — نمونه", body: "بازنویسی بی‌صدا ".repeat(5) })).json().error.code).toBe("terms_immutable");
    await expect(db.pool.query("UPDATE seller_terms_versions SET body = 'x' WHERE id = $1", [v.id])).rejects.toThrow();
    await expect(db.pool.query("DELETE FROM seller_terms_versions WHERE id = $1", [v.id])).rejects.toThrow();
    expect(adminId).toBeTruthy();
  });
  it("پذیرش: hash لازم و باید با متن دیده‌شده یکی باشد؛ تکرار بی‌اثر؛ شواهد فقط‌افزودنی", async () => {
    const t = await view(); expect(t.final).toBe(true); expect(t.body).toContain("ماده ۱"); expect(t.accepted).toBe(false);
    expect((await accept(t.id, undefined)).statusCode).toBe(400);
    expect((await accept(t.id, "a".repeat(64))).json().error.code).toBe("terms_changed");
    const ok = await accept(t.id, t.bodyHash, { marketingConsent: true }); expect(ok.statusCode, ok.body).toBe(200); expect(ok.json().application.terms.accepted).toBe(true);
    const n = async () => Number((await db.pool.query<any>("SELECT COUNT(*) n FROM seller_terms_acceptances WHERE terms_version_id = $1", [t.id])).rows[0].n);
    const ev = async () => Number((await db.pool.query<any>("SELECT COUNT(*) n FROM seller_application_events WHERE action = 'terms_accepted'")).rows[0].n);
    const n1 = await n(), e1 = await ev(); expect((await accept(t.id, t.bodyHash, { marketingConsent: false })).statusCode).toBe(200);
    expect(await n()).toBe(n1); expect(await ev()).toBe(e1);
    const row = (await db.pool.query<any>("SELECT body_hash, marketing_consent FROM seller_terms_acceptances WHERE terms_version_id = $1 AND user_id = (SELECT id FROM iam_users WHERE mobile = '09129990042')", [t.id])).rows[0]; expect(row.body_hash).toBe(t.bodyHash); expect(row.marketing_consent).toBe(1);
    await expect(db.pool.query("UPDATE seller_terms_acceptances SET marketing_consent = 0")).rejects.toThrow();
    await expect(db.pool.query("DELETE FROM seller_terms_acceptances")).rejects.toThrow();
  });
  it("نسخهٔ جدید بین دیدن و پذیرفتن ⇒ باید دوباره دید و پذیرفت؛ دروازه نسخهٔ جدید را می‌خواهد", async () => {
    const old = await view(); const nv = (await api(admin, "POST", "/api/admin/seller-terms", { title: "شرایط همکاری — نمونه ۳", body: BODY1 + "\nماده ۴ — نسخهٔ سوم" })).json().version;
    await api(admin2, "POST", `/api/admin/seller-terms/${nv.id}/owner-approve`, { bodyHash: nv.bodyHash });
    await api(admin, "POST", `/api/admin/seller-terms/${nv.id}/publish`, { bodyHash: nv.bodyHash, reason: "نسخهٔ سوم" });
    const r = await accept(old.id, old.bodyHash); expect(r.statusCode).toBe(409); expect(r.json().error.code).toBe("terms_changed");
    const t = await view(); expect(t.id).toBe(nv.id); expect(t.accepted).toBe(false); expect((await accept(t.id, t.bodyHash)).statusCode).toBe(200);
  });
});
