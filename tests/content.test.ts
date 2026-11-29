import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
import { expireStaleOrders } from "../src/orders/service.js";
import { reconcileOpenPayments } from "../src/payments/service.js";
import { resetLazyDue } from "../src/content/service.js";
import { buildServer } from "../src/api/server.js";
import { seedDev, seedCatalog, SEED_MOBILES as M } from "../src/dev/seed.js";

const ORIGIN = "http://127.0.0.1:3000";
let db: Awaited<ReturnType<typeof freshDb>>; let app: ReturnType<typeof buildServer>;
type R = { statusCode: number; json(): any };
const call = (method: "GET" | "POST" | "PUT" | "PATCH", url: string, o: { body?: unknown; cookie?: string } = {}): Promise<R> =>
  app.inject({ method, url, payload: o.body as object | undefined, headers: { origin: ORIGIN, ...(o.cookie ? { cookie: o.cookie } : {}) } }) as unknown as Promise<R>;
async function login(mobile: string) {
  await call("POST", "/api/auth/otp/request", { body: { mobile } });
  const r = await app.inject({ method: "POST", url: "/api/auth/otp/verify", payload: { mobile, code: "12345" }, headers: { origin: ORIGIN } });
  expect(r.statusCode).toBe(200); return String(r.headers["set-cookie"]).split(";")[0]!;
}
let admin = "", arman = "", choob = "", c1 = "", c2 = "";
const addr: Record<string, string> = {};
const uid = () => randomUUID().replace(/-/g, "");
let seq = 0;
const mk = async (seller: string, o: Record<string, unknown> = {}) => {
  const slug = "pay-" + ++seq + "-" + Math.random().toString(36).slice(2, 6);
  const r = await call("POST", "/api/panel/products", { cookie: admin, body: { title: "محصول پرداخت " + seq, category: "sofa", status: "published", price: "100000000", sku: slug.toUpperCase(), onHand: 5, slug, seller, width: 100, height: 70, depth: 50, material: "چوب راش", color: "گردویی", ...o } });
  expect(r.statusCode, JSON.stringify(r.json())).toBe(201); return { slug, sku: r.json().product.sku as string };
};
const put = (ck: string, product: string, sku: string, qty: number) => call("PUT", "/api/cart/items", { cookie: ck, body: { product, sku, qty } });
/** سفارش مختلط: آرام (بیعانه‌دار، کمیسیون ۸٪) + خانه چوب (بدون بیعانه) */
async function mixedOrder(ck = c1, who = "c1") {
  const pa = await mk("arman", { price: "200000000" }), pc = await mk("choob", { price: "50000000" });
  await put(ck, pa.slug, pa.sku, 2); await put(ck, pc.slug, pc.sku, 1);
  const r = await call("POST", "/api/orders", { cookie: ck, body: { idempotencyKey: uid(), addressId: addr[who] } }); expect(r.statusCode, JSON.stringify(r.json())).toBe(201);
  return { order: r.json().order, pa, pc };
}
const start = (ck: string, id: string, kind: string, key = uid()) => call("POST", `/api/orders/${id}/payments`, { cookie: ck, body: { kind, idempotencyKey: key } });
const decide = (ck: string, authority: string, outcome: string) => call("POST", `/api/sandbox-gateway/${authority}/decide`, { cookie: ck, body: { outcome } });
const cb = (authority: string) => call("POST", "/api/payments/callback", { body: { authority } });
const sql = async <T = any>(q: string, p: unknown[] = []) => (await db.pool.query<T>(q, p)).rows;
async function payOk(ck: string, id: string, kind: string) {
  const s = await start(ck, id, kind); expect(s.statusCode, JSON.stringify(s.json())).toBe(201);
  const a = s.json().payment.authority; expect((await decide(ck, a, "success")).statusCode).toBe(200);
  const c = await cb(a); expect(c.statusCode, JSON.stringify(c.json())).toBe(200); expect(c.json().payment.status).toBe("succeeded"); return s.json().payment;
}
const tb = async () => (await call("GET", "/api/admin/finance/trial-balance", { cookie: admin })).json();
const getOrder = async (ck: string, id: string) => (await call("GET", `/api/orders/${id}`, { cookie: ck })).json().order;
const reservedOf = async (sku: string) => Number((await sql<{ r: number }>("SELECT i.reserved AS r FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [sku]))[0]!.r);

beforeAll(async () => {
  db = await freshDb("content"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
  app = buildServer(db.url, { env: { APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "500", OTP_MAX_PER_IP: "5000", AUTH_SECRET: "f".repeat(40), CRON_SECRET: "cron-test-secret" } });
  [admin, arman, choob, c1, c2] = [await login(M.admin), await login(M.armanOwner), await login(M.choobOwner), await login(M.customer1), await login(M.customer2)];
  for (const [k, ck] of [["c1", c1], ["c2", c2]] as const) {
    const r = await call("POST", "/api/me/addresses", { cookie: ck, body: { label: "خانه", recipient: "گیرنده " + k, mobile: "09121234567", city: "تهران", address: "تهران، خیابان آزمون، پلاک ۱", postalCode: "1234567891" } });
    expect(r.statusCode).toBe(201); addr[k] = r.json().item.id;
  }
});
afterAll(async () => { await app.close(); await db.drop(); });



const armanId = async () => (await sql("SELECT id FROM sellers_sellers WHERE slug = 'arman'"))[0].id as string;
const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const day = () => new Date().toISOString().slice(0, 10);
const art = (o: Record<string, unknown> = {}) => ({ slug: "post-" + Math.random().toString(36).slice(2, 8), title: "راهنمای خرید مبل", body: "متن", ...o });
const mkArt = async (o: Record<string, unknown> = {}) => { const r = await call("POST", "/api/admin/content/articles", { cookie: admin, body: art(o) }); expect(r.statusCode, JSON.stringify(r.json())).toBe(201); return r.json(); };

describe("مقاله و زمان‌بندی", () => {
  it("فقط مدیر می‌سازد؛ پیش‌نویس عمومی دیده نمی‌شود؛ انتشار می‌دهد", async () => {
    expect((await call("POST", "/api/admin/content/articles", { cookie: c1, body: art() })).statusCode).toBe(403);
    expect((await call("POST", "/api/admin/content/articles", { body: art() })).statusCode).toBe(401);
    const a = await mkArt(); expect(a.status).toBe("draft");
    expect((await call("GET", `/api/content/articles/${a.slug}`)).statusCode).toBe(404);
    const u = await call("PUT", `/api/admin/content/articles/${a.id}`, { cookie: admin, body: { expectedVersion: a.version, data: art({ slug: a.slug, status: "published" }) } });
    expect(u.statusCode, JSON.stringify(u.json())).toBe(200); expect(u.json().version).toBe(a.version + 1);
    expect((await call("GET", `/api/content/articles/${a.slug}`)).json().title).toBe("راهنمای خرید مبل");
    expect((await call("GET", "/api/content/articles")).json().articles.some((x: any) => x.slug === a.slug)).toBe(true);
  });
  it("نسخهٔ کهنه ۴۰۹ می‌دهد و اثری نمی‌گذارد؛ نامک تکراری ۴۰۹", async () => {
    const a = await mkArt(); const ok = await call("PUT", `/api/admin/content/articles/${a.id}`, { cookie: admin, body: { expectedVersion: a.version, data: art({ slug: a.slug, title: "جدید" }) } }); expect(ok.statusCode).toBe(200);
    const stale = await call("PUT", `/api/admin/content/articles/${a.id}`, { cookie: admin, body: { expectedVersion: a.version, data: art({ slug: a.slug, title: "کهنه" }) } });
    expect(stale.statusCode).toBe(409); expect(stale.json().error.code).toBe("version_conflict");
    expect((await call("GET", `/api/admin/content/articles/${a.id}`, { cookie: admin })).json().title).toBe("جدید");
    expect((await call("POST", "/api/admin/content/articles", { cookie: admin, body: art({ slug: a.slug }) })).statusCode).toBe(409);
  });
  it("زمان‌بندی: بدون تاریخ رد؛ پیش از سررسید منتشر نمی‌شود؛ publishDue پس از سررسید منتشر می‌کند و تکرار بی‌اثر است", async () => {
    expect((await call("POST", "/api/admin/content/articles", { cookie: admin, body: art({ status: "scheduled" }) })).statusCode).toBe(400);
    const a = await mkArt({ status: "scheduled", publishAt: new Date(Date.now() + 3600_000).toISOString() });
    expect((await call("POST", "/api/admin/content/publish-due", { cookie: admin })).json().published).toBe(0);
    expect((await call("GET", `/api/content/articles/${a.slug}`)).statusCode).toBe(404);
    await sql("UPDATE content_articles SET publish_at = (CURRENT_TIMESTAMP(6) - INTERVAL 1 MINUTE) WHERE id = $1", [a.id]);
    expect((await call("POST", "/api/admin/content/publish-due", { cookie: admin })).json().published).toBe(1);
    expect((await call("POST", "/api/admin/content/publish-due", { cookie: admin })).json().published).toBe(0);
    const g = await call("GET", `/api/content/articles/${a.slug}`); expect(g.statusCode).toBe(200);
    expect((await sql("SELECT published_at FROM content_articles WHERE id = $1", [a.id]))[0].published_at).not.toBeNull();
  });
  it("تأخیر cron: مقالهٔ موعدرسیده با اولین خواندن عمومی منتشر می‌شود (بدون publish-due)", async () => {
    const a = await mkArt({ status: "scheduled", publishAt: new Date(Date.now() + 3600_000).toISOString() });
    await sql("UPDATE content_articles SET publish_at = (CURRENT_TIMESTAMP(6) - INTERVAL 1 MINUTE) WHERE id = $1", [a.id]);
    resetLazyDue();
    expect((await call("GET", `/api/content/articles/${a.slug}`)).statusCode).toBe(200);
    expect((await sql("SELECT status FROM content_articles WHERE id = $1", [a.id]))[0].status).toBe("published");
  });
  it("تغییر نامک مقالهٔ منتشرشده ریدایرکت ۳۰۱ می‌سازد؛ نویسنده/تصویر ناموجود ۴۲۲", async () => {
    const a = await mkArt({ status: "published" }); const ns = a.slug + "-v2";
    await call("PUT", `/api/admin/content/articles/${a.id}`, { cookie: admin, body: { expectedVersion: a.version, data: art({ slug: ns, status: "published" }) } });
    expect((await call("GET", `/api/seo/resolve?path=/blog/${a.slug}`)).json()).toEqual({ to: `/blog/${ns}`, status: 301 });
    expect((await call("POST", "/api/admin/content/articles", { cookie: admin, body: art({ authorId: randomUUID() }) })).statusCode).toBe(422);
    expect((await call("POST", "/api/admin/content/articles", { cookie: admin, body: art({ coverMediaId: randomUUID() }) })).statusCode).toBe(422);
  });
  it("نویسنده: ساخت و نمایش در مقاله", async () => {
    const au = await call("POST", "/api/admin/content/authors", { cookie: admin, body: { slug: "ali-" + Math.random().toString(36).slice(2, 6), name: "علی رضایی" } }); expect(au.statusCode).toBe(201);
    const a = await mkArt({ status: "published", authorId: au.json().id });
    expect((await call("GET", `/api/content/articles/${a.slug}`)).json().authorName).toBe("علی رضایی");
  });
});

describe("صفحه با بلوک", () => {
  const page = (o: Record<string, unknown> = {}) => ({ slug: "pg-" + Math.random().toString(36).slice(2, 7), title: "درباره", blocks: [{ type: "hero", title: "سلام" }, { type: "faq", items: [{ q: "؟", a: "پاسخ" }] }], ...o });
  it("بلوک ناشناس/HTML-پیوند خطرناک/نامک رزرو رد می‌شود؛ صفحهٔ معتبر منتشر و عمومی می‌شود", async () => {
    expect((await call("POST", "/api/admin/content/pages", { cookie: admin, body: page({ blocks: [{ type: "script", src: "x" }] }) })).statusCode).toBe(400);
    expect((await call("POST", "/api/admin/content/pages", { cookie: admin, body: page({ blocks: [{ type: "cta", label: "برو", href: "javascript:alert(1)" }] }) })).statusCode).toBe(400);
    expect((await call("POST", "/api/admin/content/pages", { cookie: admin, body: page({ slug: "admin" }) })).statusCode).toBe(422);
    const p = await call("POST", "/api/admin/content/pages", { cookie: admin, body: page() }); expect(p.statusCode, JSON.stringify(p.json())).toBe(201);
    expect((await call("GET", `/api/content/pages/${p.json().slug}`)).statusCode).toBe(404);
    const u = await call("PUT", `/api/admin/content/pages/${p.json().id}`, { cookie: admin, body: { expectedVersion: p.json().version, data: page({ slug: p.json().slug, status: "published" }) } }); expect(u.statusCode).toBe(200);
    const g = await call("GET", `/api/content/pages/${p.json().slug}`); expect(g.json().blocks[0]).toMatchObject({ type: "hero", title: "سلام" });
    expect((await call("PUT", `/api/admin/content/pages/${p.json().id}`, { cookie: admin, body: { expectedVersion: p.json().version, data: page({ slug: p.json().slug }) } })).statusCode).toBe(409);
  });
});

describe("نظرات", () => {
  it("نظر در انتظار می‌ماند تا مدیر تأیید کند؛ سقف ساعتی؛ مشتری نمی‌تواند تأیید کند", async () => {
    const a = await mkArt({ status: "published" });
    const c = await call("POST", `/api/content/articles/${a.slug}/comments`, { cookie: c1, body: { body: "عالی بود" } }); expect(c.statusCode).toBe(201); expect(c.json().status).toBe("pending");
    expect((await call("GET", `/api/content/articles/${a.slug}/comments`)).json().comments).toHaveLength(0);
    expect((await call("POST", `/api/admin/content/comments/${c.json().id}/moderate`, { cookie: c1, body: { status: "approved" } })).statusCode).toBe(403);
    expect((await call("POST", `/api/admin/content/comments/${c.json().id}/moderate`, { cookie: admin, body: { status: "approved" } })).statusCode).toBe(200);
    expect((await call("GET", `/api/content/articles/${a.slug}/comments`)).json().comments).toHaveLength(1);
    expect((await call("POST", `/api/content/articles/${a.slug}/comments`, { body: { body: "ناشناس" } })).statusCode).toBe(401);
    for (let i = 0; i < 4; i++) expect((await call("POST", `/api/content/articles/${a.slug}/comments`, { cookie: c2, body: { body: "نظر " + i + "x" } })).statusCode).toBe(201);
    expect((await call("POST", `/api/content/articles/${a.slug}/comments`, { cookie: c2, body: { body: "نظر ششم" } })).statusCode).toBe(201);
    expect((await call("POST", `/api/content/articles/${a.slug}/comments`, { cookie: c2, body: { body: "نظر هفتم" } })).statusCode).toBe(429);
    const draft = await mkArt(); expect((await call("POST", `/api/content/articles/${draft.slug}/comments`, { cookie: c1, body: { body: "پیش‌نویس" } })).statusCode).toBe(404);
  });
});

describe("منو و فوتر", () => {
  it("ذخیرهٔ نسخه‌دار؛ عمق >۳ و پیوند خطرناک رد؛ نسخهٔ کهنه ۴۰۹", async () => {
    expect((await call("GET", "/api/content/menus/footer")).json()).toEqual({ location: "footer", items: [], version: 0 });
    expect((await call("GET", "/api/content/menus/nope")).statusCode).toBe(404);
    const items = [{ label: "راهنما", href: "/blog", children: [{ label: "خرید", href: "/blog/buy" }] }];
    const s = await call("PUT", "/api/admin/content/menus/footer", { cookie: admin, body: { expectedVersion: 0, items } }); expect(s.statusCode, JSON.stringify(s.json())).toBe(200); expect(s.json().version).toBe(1);
    expect((await call("GET", "/api/content/menus/footer")).json().items[0].children[0].href).toBe("/blog/buy");
    expect((await call("PUT", "/api/admin/content/menus/footer", { cookie: admin, body: { expectedVersion: 0, items } })).statusCode).toBe(409);
    expect((await call("PUT", "/api/admin/content/menus/footer", { cookie: c1, body: { expectedVersion: 1, items } })).statusCode).toBe(403);
    const deep = [{ label: "a", href: "/a", children: [{ label: "b", href: "/b", children: [{ label: "c", href: "/c", children: [{ label: "d", href: "/d" }] }] }] }];
    expect((await call("PUT", "/api/admin/content/menus/mega", { cookie: admin, body: { expectedVersion: 0, items: deep } })).statusCode).toBe(400);
    expect((await call("PUT", "/api/admin/content/menus/mega", { cookie: admin, body: { expectedVersion: 0, items: [{ label: "x", href: "//evil.com" }] } })).statusCode).toBe(400);
  });
});

describe("ریدایرکت و ۴۰۴", () => {
  it("ریدایرکت اعمال و شمارش می‌شود؛ حلقه و خودارجاع رد؛ غیرفعال‌کردن", async () => {
    const r = await call("POST", "/api/admin/seo/redirects", { cookie: admin, body: { from: "/old-a/", to: "/new-a" } }); expect(r.statusCode, JSON.stringify(r.json())).toBe(201);
    expect((await call("GET", "/api/seo/resolve?path=/old-a")).json()).toEqual({ to: "/new-a", status: 301 });
    expect((await call("GET", "/api/seo/resolve?path=/old-a/")).statusCode).toBe(200);
    expect(Number((await sql("SELECT hits FROM seo_redirects WHERE id = $1", [r.json().id]))[0].hits)).toBe(2);
    const loop = await call("POST", "/api/admin/seo/redirects", { cookie: admin, body: { from: "/new-a", to: "/old-a" } }); expect(loop.statusCode).toBe(409); expect(loop.json().error.code).toBe("redirect_loop");
    expect((await call("POST", "/api/admin/seo/redirects", { cookie: admin, body: { from: "/x", to: "/x" } })).statusCode).toBe(422);
    expect((await call("POST", "/api/admin/seo/redirects", { cookie: admin, body: { from: "/old-a", to: "/z" } })).statusCode).toBe(409);
    expect((await call("POST", "/api/admin/seo/redirects", { cookie: c1, body: { from: "/q", to: "/z" } })).statusCode).toBe(403);
    expect((await call("POST", `/api/admin/seo/redirects/${r.json().id}/active`, { cookie: admin, body: { active: false } })).statusCode).toBe(200);
    expect((await call("GET", "/api/seo/resolve?path=/old-a")).statusCode).toBe(404);
    expect((await call("POST", "/api/admin/seo/redirects", { cookie: admin, body: { from: "/p", to: "javascript:x" } })).statusCode).toBe(400);
  });
  it("بیکن ۴۰۴ می‌شمارد، مسیر داخلی را نمی‌پذیرد و با ساخت ریدایرکت «redirected» می‌شود", async () => {
    for (let i = 0; i < 3; i++) await call("POST", "/api/seo/404", { body: { path: "/gone-page" } });
    expect((await call("POST", "/api/seo/404", { body: { path: "/api/secret" } })).json().recorded).toBe(false);
    expect((await call("POST", "/api/seo/404", { body: { path: "/a?b=1" } })).statusCode).toBe(400);
    const l = (await call("GET", "/api/admin/seo/404", { cookie: admin })).json().items; expect(l.find((x: any) => x.path === "/gone-page")).toMatchObject({ hits: 3, status: "open" }); expect(l.some((x: any) => x.path === "/api/secret")).toBe(false);
    expect((await call("GET", "/api/admin/seo/404", { cookie: c1 })).statusCode).toBe(403);
    await call("POST", "/api/admin/seo/redirects", { cookie: admin, body: { from: "/gone-page", to: "/blog" } });
    expect((await call("GET", "/api/admin/seo/404", { cookie: admin })).json().items.find((x: any) => x.path === "/gone-page").status).toBe("redirected");
  });
  it("نقشهٔ سایت فقط منتشرشده و ایندکس‌پذیر را دارد", async () => {
    const a = await mkArt({ status: "published" }), h = await mkArt({ status: "published", noindex: true }), d = await mkArt();
    const u = (await call("GET", "/api/seo/sitemap")).json().urls.map((x: any) => x.path);
    expect(u).toContain(`/blog/${a.slug}`); expect(u).not.toContain(`/blog/${h.slug}`); expect(u).not.toContain(`/blog/${d.slug}`);
  });
});

describe("رسانه", () => {
  const up = (ck: string, b: unknown) => call("POST", "/api/admin/media", { cookie: ck, body: b as object });
  it("PNG واقعی با تشخیص از محتوا؛ بازیابی با نوع درست؛ فایل جعلی/غیرمدیر رد", async () => {
    const r = await up(admin, { contentBase64: png, alt: "تست", name: "a.png" }); expect(r.statusCode, JSON.stringify(r.json())).toBe(201); expect(r.json().mime).toBe("image/png");
    const g = await app.inject({ method: "GET", url: r.json().url }); expect(g.statusCode).toBe(200); expect(g.headers["content-type"]).toBe("image/png"); expect(g.rawPayload.subarray(1, 4).toString()).toBe("PNG");
    expect((await up(admin, { contentBase64: Buffer.from("<script>alert(1)</script>").toString("base64") })).statusCode).toBe(415);
    expect((await up(c1, { contentBase64: png })).statusCode).toBe(403);
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2 * 1024 * 1024)]).toString("base64"); expect((await up(admin, { contentBase64: big })).statusCode).toBe(413);
    expect((await call("PUT", `/api/admin/media/${r.json().id}`, { cookie: admin, body: { alt: "جدید" } })).json().alt).toBe("جدید");
    const a = await mkArt({ coverMediaId: r.json().id, status: "published" }); expect((await call("GET", `/api/content/articles/${a.slug}`)).json().coverUrl).toBe(r.json().url);
  });
});

describe("پیام‌های تماس", () => {
  const msg = (o: Record<string, unknown> = {}) => ({ name: "مریم", mobile: "09120000001", subject: "سؤال", body: "سلام، یک سؤال دارم", ...o });
  it("ثبت عمومی؛ اعتبارسنجی؛ سقف ساعتی؛ مدیریت فقط مدیر", async () => {
    const m = await call("POST", "/api/contact", { body: msg() }); expect(m.statusCode, JSON.stringify(m.json())).toBe(201);
    expect((await call("POST", "/api/contact", { body: msg({ mobile: "123" }) })).statusCode).toBe(400);
    await call("POST", "/api/contact", { body: msg() }); await call("POST", "/api/contact", { body: msg() });
    expect((await call("POST", "/api/contact", { body: msg() })).statusCode).toBe(429);
    expect((await call("GET", "/api/admin/contact-messages", { cookie: c1 })).statusCode).toBe(403);
    const l = (await call("GET", "/api/admin/contact-messages?status=new", { cookie: admin })).json().messages; expect(l.length).toBeGreaterThanOrEqual(3);
    expect((await call("POST", `/api/admin/contact-messages/${m.json().id}/handle`, { cookie: admin, body: { status: "answered", note: "تماس گرفته شد" } })).json().status).toBe("answered");
    expect((await sql("SELECT status, note FROM contact_messages WHERE id = $1", [m.json().id]))[0]).toMatchObject({ status: "answered", note: "تماس گرفته شد" });
  });
});

describe("گزارش فروش", () => {
  it("جمع روزانه با پرداخت واقعی برابر است؛ فروشنده فقط سهم خودش را می‌بیند؛ مشتری ۴۰۳؛ بازه نامعتبر ۴۰۰", async () => {
    const { order } = await mixedOrder(); await payOk(c1, order.id, "full");
    const rep = (ck: string, q = "") => call("GET", `/api/reports/sales?from=${day()}&to=${day()}${q}`, { cookie: ck });
    const a = await rep(admin); expect(a.statusCode, JSON.stringify(a.json())).toBe(200);
    const direct = (await sql("SELECT SUM(g.paid_rial) AS p, SUM(g.commission_paid_rial) AS c FROM orders_groups g")); 
    expect(a.json().totals.paidRial).toBe(String(direct[0].p)); expect(a.json().totals.commissionNetRial).toBe(String(direct[0].c));
    expect(BigInt(a.json().totals.sellerNetRial) + BigInt(a.json().totals.commissionNetRial)).toBe(BigInt(a.json().totals.paidRial));
    const ar = await rep(arman); expect(ar.statusCode).toBe(200);
    const aid = await armanId(); const own = (await sql("SELECT SUM(paid_rial) AS p FROM orders_groups WHERE seller_id = $1", [aid]))[0].p;
    expect(ar.json().totals.paidRial).toBe(String(own)); expect(BigInt(ar.json().totals.paidRial)).toBeLessThan(BigInt(a.json().totals.paidRial));
    const other = (await sql("SELECT id FROM sellers_sellers WHERE slug = 'choob'"))[0].id; expect((await rep(arman, `&sellerId=${other}`)).statusCode).toBe(404);
    expect((await rep(c1)).statusCode).toBe(403);
    expect((await call("GET", `/api/reports/sales?from=${day()}&to=2000-01-01`, { cookie: admin })).statusCode).toBe(400);
    const ro = (await rep(admin, `&sellerId=${aid}`)).json(); expect(ro.totals.paidRial).toBe(String(own));
  });
});

describe("آمادگی انتشار (وضعیت واقعی)", () => {
  it("فقط مدیر؛ وضعیت واقعی sandbox/نبود فروشندهٔ own و هیچ مقدار محرمانه‌ای نشت نمی‌کند", async () => {
    const anon = await call("GET", "/api/admin/readiness"); expect([401, 403]).toContain(anon.statusCode);
    const cust = await call("GET", "/api/admin/readiness", { cookie: c1 }); expect(cust.statusCode).toBe(403);
    const r = await call("GET", "/api/admin/readiness", { cookie: admin }); expect(r.statusCode).toBe(200);
    const by = Object.fromEntries((r.json().checks as { key: string; status: string }[]).map((c) => [c.key, c.status]));
    expect(by.db).toBe("ok"); expect(by.sms).toBe("sandbox"); expect(by.gateway).toBe("sandbox"); expect(by.own_seller).toBe("ok"); expect(by.business).toBe("unset");
    expect(JSON.stringify(r.json())).not.toMatch(/mysql:\/\/|AUTH_SECRET=|PII_KEY=/);
  });
});
