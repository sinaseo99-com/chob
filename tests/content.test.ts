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
type R = { statusCode: number; body: string; headers: Record<string, unknown>; json(): any };
const call = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, o: { body?: unknown; cookie?: string } = {}): Promise<R> =>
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
    expect(by.db).toBe("ok"); expect(by.sms).toBe("sandbox"); expect(by.gateway).toBe("sandbox"); expect(by.own_seller).toBe("ok"); expect(by.business).toBe("unset"); expect(by.storage_private).toBeTruthy(); expect(by.storage_public).toBeTruthy();
    expect(JSON.stringify(r.json())).not.toMatch(/mysql:\/\/|AUTH_SECRET=|PII_KEY=/);
  });
});

describe("نامک فارسی و لاتین (یک قاعده برای API، دریافت‌کنندهٔ وب و مسیر عمومی)", () => {
  it("نامک فارسی ساخته می‌شود، با نشانی درصدکدگذاری‌شده خوانده می‌شود، نرمال می‌شود و در نقشهٔ سایت می‌آید", async () => {
    const slug = "راهنمای-خرید-مبل-" + Math.random().toString(36).slice(2, 6);
    const a = await mkArt({ slug, status: "published" }); expect(a.slug).toBe(slug);
    expect((await call("GET", `/api/content/articles/${encodeURIComponent(slug)}`)).json().title).toBe("راهنمای خرید مبل");
    // ي/ك عربی و حروف بزرگ لاتین به شکل کانونی نرمال می‌شوند؛ نامک هم‌شکل دوم ساخته نمی‌شود
    const arabic = slug.replace(/ی/g, "ي"); expect(arabic).not.toBe(slug);
    expect((await call("GET", `/api/content/articles/${encodeURIComponent(arabic)}`)).statusCode).toBe(200);
    expect((await call("POST", "/api/admin/content/articles", { cookie: admin, body: art({ slug: arabic }) })).statusCode).toBe(409);
    const page = await call("POST", "/api/admin/content/pages", { cookie: admin, body: { slug: "درباره-ما-" + Math.random().toString(36).slice(2, 6), title: "درباره ما", blocks: [{ type: "text", body: "متن" }], status: "published" } });
    expect(page.statusCode, JSON.stringify(page.json())).toBe(201);
    const sm = (await call("GET", "/api/seo/sitemap")).json().urls.map((u: any) => u.path);
    expect(sm).toContain(`/blog/${slug}`); expect(sm).toContain(`/${page.json().slug}`);
    expect((await call("GET", `/api/content/pages/${encodeURIComponent(page.json().slug)}`)).json().title).toBe("درباره ما");
  });
  it("تغییر نامک فارسی ریدایرکت می‌سازد و resolve با نشانی فارسی کار می‌کند", async () => {
    const s1 = "مبل-کلاسیک-" + Math.random().toString(36).slice(2, 6), s2 = s1 + "-جدید";
    const a = await mkArt({ slug: s1, status: "published" });
    expect((await call("PUT", `/api/admin/content/articles/${a.id}`, { cookie: admin, body: { expectedVersion: a.version, data: art({ slug: s2, status: "published" }) } })).statusCode).toBe(200);
    expect((await call("GET", `/api/seo/resolve?path=${encodeURIComponent("/blog/" + s1)}`)).json()).toEqual({ to: `/blog/${s2}`, status: 301 });
  });
  it("ورودی نامعتبر همچنان رد می‌شود (API ۴۰۰، مسیر عمومی ۴۰۴)", async () => {
    for (const bad of ["a", "-x-", "x--y", "has space", "x/y", "x?y", "x#y", "UPPER.dot", "<script>", "مبل_زیر", "مبلً-اعراب", "x".repeat(101), "عربی٣"]) {
      const r = await call("POST", "/api/admin/content/articles", { cookie: admin, body: art({ slug: bad }) });
      expect(r.statusCode, "رد نشد: " + bad).toBe(400);
    }
    for (const bad of ["x%2Fy", "a b", "..%2F.."]) expect((await call("GET", `/api/content/articles/${bad}`)).statusCode, bad).toBe(404);
  });
  it("قاعدهٔ نامک وب و API یکسان است", async () => {
    const { readFileSync } = await import("node:fs"); const web = readFileSync(join(import.meta.dirname, "../web/src/lib/slug.ts"), "utf8"); const api = await import("../src/content/slug.js");
    const m = (src: string, n: string) => new RegExp(`export const ${n} = (.+);`).exec(src)![1];
    expect(m(web, "SLUG_CHARS")).toBe(m(readFileSync(join(import.meta.dirname, "../src/content/slug.ts"), "utf8"), "SLUG_CHARS"));
    expect(web).toContain("normalizeSlug"); expect(api.parseSlug("  مبل-ي  ")).toBe("مبل-ی"); expect(api.parseSlug("Sofa-Classic")).toBe("sofa-classic");
  });
});

describe("آمادگی انتشار: ذخیرهٔ عمومی/خصوصی جدا، آزمون‌های جدا، هویت تجاری از تنظیمات واقعی", () => {
  const checks = async () => Object.fromEntries(((await call("GET", "/api/admin/readiness", { cookie: admin })).json().checks as any[]).map((c) => [c.key, c]));
  it("بدون آزمون، اتصال و خواندن/نوشتن «آزموده نشده» است؛ پس از آزمون صریح، هر مرحله وضعیت جدا دارد و فایل آزمایشی پاک می‌شود", async () => {
    let c = await checks(); expect(c.storage_private.steps.connection.state).toBe("not_run"); expect(c.storage_public.steps.readWrite.state).toBe("not_run"); expect(c.storage_private.status).toBe("info");
    expect((await call("POST", "/api/admin/readiness/storage-test", { cookie: c1 })).statusCode).toBe(403);
    const t = await call("POST", "/api/admin/readiness/storage-test", { cookie: admin }); expect(t.statusCode, JSON.stringify(t.json())).toBe(200);
    for (const a of t.json().areas) { expect(a.configured.state).toBe("ok"); expect(a.connection.state).toBe("ok"); expect(a.readWrite.state).toBe("ok"); expect(a.testedAt).toBeTruthy(); }
    c = await checks(); expect(c.storage_private.steps.readWrite.state).toBe("ok"); expect(c.storage_private.status).toBe("sandbox"); // دیسک موقت: کار می‌کند ولی پایدار نیست
    expect(JSON.stringify(t.json())).not.toMatch(/mysql:\/\/|SECRET|TOKEN=/);
  });
  it("Blob عمومی فضای خصوصی نیست؛ اتصال خراب و ناهمخوانی محتوا هرکدام جدا گزارش می‌شوند", async () => {
    const { testArea, configuredStep } = await import("../src/storage/probe.js"); const mem = new Map<string, Buffer>();
    const blob = { kind: "vercel-blob", durable: true, put: async () => {}, get: async () => { const e = new Error("x"); e.name = "BlobNotFoundError"; throw e; }, del: async () => {} } as any;
    expect(configuredStep(blob, "private").state).toBe("unsupported"); expect(configuredStep(blob, "public").state).toBe("ok");
    const priv = await testArea(blob, "private", true); expect(priv.configured.state).toBe("unsupported"); expect(priv.readWrite.state).toBe("unsupported");
    const down = { kind: "s3", durable: true, put: async () => { throw new Error("no"); }, get: async () => { const e: any = new Error("net"); e.code = "storage_unavailable"; throw e; }, del: async () => {} } as any;
    const d = await testArea(down, "public", true); expect(d.configured.state).toBe("ok"); expect(d.connection.state).toBe("failed"); expect(d.readWrite.state).toBe("not_run");
    const bad = { kind: "s3", durable: true, put: async (_a: any, k: string, b: Buffer) => { mem.set(k, Buffer.from("zzz")); void b; }, get: async (_a: any, k: string) => { const v = mem.get(k); if (!v) { const e: any = new Error(); e.status = 404; throw e; } return v; }, del: async (_a: any, k: string) => { mem.delete(k); } } as any;
    const m = await testArea(bad, "private", true); expect(m.connection.state).toBe("ok"); expect(m.readWrite.state).toBe("failed");
    const none = { kind: "none", durable: false } as any; expect((await testArea(none, "public", true)).configured.state).toBe("unsupported");
  });
  it("هویت تجاری از تنظیمات تأییدشده خوانده می‌شود: ناقص ⇒ تنظیم‌نشده با فهرست موارد ناقص؛ کامل و مؤثر ⇒ آماده", async () => {
    let c = await checks(); expect(c.business.status).toBe("unset"); expect(c.business.detail).toContain("0 از 5");
    const put = (k: string, v: string, confirm: boolean, extra: object = {}) => call("PUT", `/api/admin/settings/${k}`, { cookie: admin, body: { expectedVersion: 0, value: v, confirm, ...extra } });
    expect((await put("business_legal_name", "شرکت آزمون", false)).statusCode).toBe(200); // پیشنهاد: اثر ندارد
    c = await checks(); expect(c.business.detail).toContain("0 از 5");
    expect((await put("business_legal_name", "x", true)).statusCode).toBe(400); // خیلی کوتاه
    expect((await put("business_legal_name", "شرکت آزمونی", true)).statusCode).toBe(409); // نسخهٔ سر عوض شده (پیشنهاد قبلی)
    const vv = async (k: string, v: string, extra: object = {}) => { const h = Number(((await call("GET", "/api/admin/settings", { cookie: admin })).json().settings.find((x: any) => x.key === k)).version); return call("PUT", `/api/admin/settings/${k}`, { cookie: admin, body: { expectedVersion: h, value: v, confirm: true, ...extra } }); };
    expect((await vv("business_legal_name", "شرکت آزمونی")).statusCode).toBe(200);
    c = await checks(); expect(c.business.status).toBe("unset"); expect(c.business.detail).toContain("1 از 5");
    const future = new Date(Date.now() + 86400_000).toISOString();
    for (const [k, v] of [["business_registration_no", "123"], ["business_national_id", "456"], ["business_address", "نشانی آزمایشی"]] as const) expect((await vv(k, v)).statusCode).toBe(200);
    expect((await vv("business_phone", "02100000000", { effectiveFrom: future })).statusCode).toBe(200); // زمان‌بندی‌شدهٔ آینده: هنوز مؤثر نیست
    c = await checks(); expect(c.business.status).toBe("unset"); expect(c.business.detail).toContain("4 از 5"); expect(c.business.detail).toContain("تلفن");
    await db.pool.query("UPDATE app_setting_versions SET effective_from = DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 MINUTE) WHERE skey = 'business_phone'");
    c = await checks(); expect(c.business.status).toBe("ok");
  });
});

describe("طبقه‌بندی: دسته/زیردسته، برند، برچسب، ویژگی و فیلتر واقعی", () => {
  const A = (m: "GET" | "POST" | "PUT" | "DELETE", u: string, body?: unknown, ck = admin) => call(m, u, { cookie: ck, body });
  it("CRUD فقط مدیر؛ نامک یکتا؛ حذف مورد در حال استفاده ۴۰۹؛ عمق دو سطح", async () => {
    expect((await A("POST", "/api/admin/catalog/brands", { slug: "bx", title: "برند" }, c1)).statusCode).toBe(403);
    const parent = (await A("POST", "/api/admin/catalog/categories", { slug: "living", title: "اتاق نشیمن" })).json(); expect(parent.id).toBeTruthy();
    const kid = await A("POST", "/api/admin/catalog/categories", { slug: "living-sofa", title: "مبل راحتی", parentSlug: "living" }); expect(kid.statusCode).toBe(201);
    expect((await A("POST", "/api/admin/catalog/categories", { slug: "deep", title: "عمیق", parentSlug: "living-sofa" })).statusCode).toBe(422);
    expect((await A("POST", "/api/admin/catalog/categories", { slug: "living", title: "تکراری" })).statusCode).toBe(409);
    expect((await A("POST", "/api/admin/catalog/categories", { slug: "ب", title: "فارسی" })).statusCode).toBe(400);
    const br = (await A("POST", "/api/admin/catalog/brands", { slug: "nava", title: "نوا" })).json(); const tg = (await A("POST", "/api/admin/catalog/tags", { slug: "wood", title: "چوب" })).json();
    await A("POST", "/api/admin/catalog/tags", { slug: "sale", title: "حراج" }); const at = (await A("POST", "/api/admin/catalog/attributes", { slug: "seats", title: "تعداد نفر" })).json();
    const t = (await A("GET", "/api/admin/catalog/taxonomy")).json(); expect(t.categories.find((c: any) => c.slug === "living-sofa").parentSlug).toBe("living"); expect(t.brands.map((b: any) => b.slug)).toContain("nava");
    const pr = await mk("arman", { price: "100000000", category: "living-sofa" }); const pr2 = await mk("arman", { price: "200000000" }); const pr3 = await mk("choob", { price: "300000000" });
    expect((await A("PUT", `/api/admin/catalog/products/${pr.slug}/taxonomy`, { brand: "nope", tags: [], attributes: {} })).statusCode).toBe(422);
    expect((await A("PUT", `/api/admin/catalog/products/${pr.slug}/taxonomy`, { brand: "nava", tags: ["wood", "sale"], attributes: { seats: "۳" } })).statusCode).toBe(200);
    expect((await A("PUT", `/api/admin/catalog/products/${pr2.slug}/taxonomy`, { brand: "nava", tags: ["wood"], attributes: { seats: "۲" } }, arman)).statusCode).toBe(403);
    expect((await A("PUT", `/api/admin/catalog/products/${pr2.slug}/taxonomy`, { brand: null, tags: ["wood"], attributes: { seats: "۲" } })).statusCode).toBe(200);
    expect((await A("PUT", `/api/admin/catalog/products/${pr3.slug}/taxonomy`, { brand: "nava", tags: [], attributes: {} })).statusCode).toBe(200);
    expect((await A("DELETE", `/api/admin/catalog/brands/${br.id}`)).json().error.code).toBe("in_use"); expect((await A("DELETE", `/api/admin/catalog/categories/${parent.id}`)).json().error.code).toBe("in_use");
    // فیلتر واقعی سروری (عمومی)
    const f = async (q: string) => ((await call("GET", `/api/catalog/products?${q}`)).json().products as any[]).map((x) => x.id).filter((id) => [pr.slug, pr2.slug, pr3.slug].includes(id)).sort();
    expect(await f("brand=nava")).toEqual([pr.slug, pr3.slug].sort()); expect(await f("tag=wood")).toEqual([pr.slug, pr2.slug].sort()); expect(await f("tag=wood&tag=sale")).toEqual([pr.slug]);
    expect(await f("attr=seats:۲")).toEqual([pr2.slug]); expect(await f("attr=seats:۲&attr=seats:۳")).toEqual([pr.slug, pr2.slug].sort()); expect(await f("category=living")).toEqual([pr.slug]); // دستهٔ والد شامل زیردسته
    expect(await f("brand=nava&tag=wood&attr=seats:۳")).toEqual([pr.slug]); expect(await f("brand=none")).toEqual([]);
    expect((await call("GET", "/api/catalog/products?attr=bad")).statusCode).toBe(400); expect((await call("GET", "/api/catalog/products?brand=UP%20PER")).statusCode).toBe(400);
    // کاتالوگ عمومی: برند/برچسب/ویژگی روی محصول و فهرست فیلتر فقط موارد دارای محصول
    const cat = (await call("GET", "/api/catalog")).json(); const cp = cat.products.find((x: any) => x.id === pr.slug); expect(cp).toMatchObject({ brand: "nava", brandName: "نوا", tags: ["sale", "wood"], attrs: { seats: "۳" } });
    expect(cat.taxonomy.brands.map((b: any) => b.slug)).toContain("nava"); expect(cat.taxonomy.attributes.find((a: any) => a.slug === "seats").values.map((v: any) => v.value).sort()).toEqual(["۲", "۳"]);
    // بعد از جداسازی، حذف ممکن است
    for (const s of [pr, pr2, pr3]) await A("PUT", `/api/admin/catalog/products/${s.slug}/taxonomy`, { brand: null, tags: [], attributes: {} });
    expect((await A("DELETE", `/api/admin/catalog/brands/${br.id}`)).statusCode).toBe(200); expect((await A("DELETE", `/api/admin/catalog/tags/${tg.id}`)).statusCode).toBe(200); expect((await A("DELETE", `/api/admin/catalog/attributes/${at.id}`)).statusCode).toBe(200);
    expect((await call("GET", "/api/catalog")).json().taxonomy.brands.map((b: any) => b.slug)).not.toContain("nava");
    // دستهٔ مخفی از کاتالوگ عمومی بیرون است
    await A("PUT", `/api/admin/catalog/categories/${kid.json().id}`, { slug: "living-sofa", title: "مبل راحتی", parentSlug: "living", status: "hidden" }); expect((await call("GET", "/api/catalog")).json().categories.map((c: any) => c.slug)).not.toContain("living-sofa");
  });
});

describe("تاریخچهٔ نسخه و پیش‌نمایش امن", () => {
  it("هر ذخیره نسخه می‌سازد؛ بازگردانی نسخهٔ جدید «پیش‌نویس» می‌سازد و منتشرشده را تغییر نمی‌دهد؛ پیش‌نمایش فقط مدیر، noindex و بدون کش", async () => {
    const a = await mkArt({ body: "نسخهٔ اول" });
    const u = await call("PUT", `/api/admin/content/articles/${a.id}`, { cookie: admin, body: { expectedVersion: a.version, data: art({ slug: a.slug, status: "published", body: "نسخهٔ دوم منتشرشده" }) } });
    expect(u.statusCode).toBe(200);
    const l0 = await call("GET", `/api/admin/content/articles/${a.id}/revisions`, { cookie: admin }); expect(l0.statusCode, l0.body).toBe(200); const l = l0.json().revisions;
    expect(l.map((r: any) => r.version)).toEqual([a.version + 1, a.version]);
    expect((await call("GET", `/api/admin/content/articles/${a.id}/revisions`, { cookie: c1 })).statusCode).toBe(403);
    const old = (await call("GET", `/api/admin/content/articles/${a.id}/revisions/${a.version}`, { cookie: admin })).json(); expect(old.snapshot.body).toBe("نسخهٔ اول");
    const rs = await call("POST", `/api/admin/content/articles/${a.id}/revisions/${a.version}/restore`, { cookie: admin });
    expect(rs.statusCode, JSON.stringify(rs.json())).toBe(200); expect(rs.json().body).toBe("نسخهٔ اول"); expect(rs.json().status).toBe("draft"); expect(rs.json().version).toBe(a.version + 2);
    expect((await call("GET", `/api/admin/content/articles/${a.id}/revisions`, { cookie: admin })).json().revisions).toHaveLength(3);
    expect((await call("GET", `/api/admin/content/articles/${a.id}/revisions/99`, { cookie: admin })).statusCode).toBe(404);
    const pv = await call("GET", `/api/admin/content/articles/${a.id}/preview`, { cookie: admin });
    expect(pv.statusCode).toBe(200); expect(pv.headers["cache-control"]).toBe("no-store"); expect(String(pv.headers["x-robots-tag"])).toContain("noindex"); expect(pv.json()).toMatchObject({ preview: true, noindex: true, status: "draft", body: "نسخهٔ اول" });
    expect((await call("GET", `/api/admin/content/articles/${a.id}/preview`, { cookie: c1 })).statusCode).toBe(403);
    expect((await call("GET", `/api/admin/content/articles/${a.id}/preview`)).statusCode).toBe(401);
    // صفحه با بلوک
    const pg = await call("POST", "/api/admin/content/pages", { cookie: admin, body: { slug: "rev-" + Math.random().toString(36).slice(2, 7), title: "درباره", blocks: [{ type: "text", heading: "الف", body: "متن اول" }] } });
    expect(pg.statusCode, JSON.stringify(pg.json())).toBe(201);
    expect((await call("GET", `/api/admin/content/pages/${pg.json().id}/revisions`, { cookie: admin })).json().revisions).toHaveLength(1);
    expect((await call("GET", `/api/admin/content/pages/${pg.json().id}/preview`, { cookie: admin })).json().blocks[0].body).toBe("متن اول");
  });
});

describe("فهرست‌های مدیر: ممیزی، کاربران، مشتریان", () => {
  it("فقط مدیر؛ موبایل ماسک؛ ممیزی صفحه‌بندی و فیلتر دارد؛ مشتری با سفارش‌هایش", async () => {
    for (const u of ["/api/admin/audit", "/api/admin/users", "/api/admin/customers"]) { expect((await call("GET", u, { cookie: c1 })).statusCode).toBe(403); expect((await call("GET", u)).statusCode).toBe(401); }
    await mkArt();
    const au = (await call("GET", "/api/admin/audit?action=article.&limit=1", { cookie: admin })).json(); expect(au.items).toHaveLength(1); expect(au.items[0].action).toMatch(/^article\./);
    const nx = (await call("GET", `/api/admin/audit?action=article.&limit=1&beforeId=${au.nextBeforeId}`, { cookie: admin })).json(); expect(Number(nx.items[0]?.id ?? 0)).toBeLessThan(Number(au.items[0].id));
    const us = (await call("GET", "/api/admin/users", { cookie: admin })).json().users; expect(us.length).toBeGreaterThan(1);
    for (const u of us) expect(u.mobile).toMatch(/^09\d\d\*\*\*\d{4}$/);
    const cu = (await call("GET", "/api/admin/customers", { cookie: admin })).json().customers; expect(cu.length).toBeGreaterThan(0);
    const d = await call("GET", `/api/admin/customers/${cu[0].id}`, { cookie: admin }); expect(d.statusCode).toBe(200); expect(Array.isArray(d.json().orders)).toBe(true);
    expect((await call("GET", "/api/admin/customers/not-a-uuid", { cookie: admin })).statusCode).toBe(404);
  });
});


