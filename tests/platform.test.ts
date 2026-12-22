import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
import { renewDue } from "../src/platform/subscriptions.js";
import { buildServer } from "../src/api/server.js";
import { toMetadata } from "../web/src/lib/sitemap-contract.js";
import { seedDev, seedCatalog, SEED_MOBILES as M } from "../src/dev/seed.js";

/** گالری چندتصویری، پیام‌ها، تنظیمات سئو/ظاهر، درون‌ریزی/برون‌بری و اشتراک sandbox: دیتابیس → API (بدون ماک). */
const ORIGIN = "http://127.0.0.1:3000";
let db: Awaited<ReturnType<typeof freshDb>>; let app: ReturnType<typeof buildServer>;
type R = { statusCode: number; json(): any; body: string; headers: Record<string, any> };
const call = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, o: { body?: unknown; cookie?: string } = {}): Promise<R> =>
  app.inject({ method, url, payload: o.body as object | undefined, headers: { origin: ORIGIN, ...(o.cookie ? { cookie: o.cookie } : {}) } }) as unknown as Promise<R>;
async function login(mobile: string) {
  await call("POST", "/api/auth/otp/request", { body: { mobile } });
  const r = await app.inject({ method: "POST", url: "/api/auth/otp/verify", payload: { mobile, code: "12345" }, headers: { origin: ORIGIN } });
  expect(r.statusCode).toBe(200); return String(r.headers["set-cookie"]).split(";")[0]!;
}
const sql = async <T = any>(q: string, p: unknown[] = []) => (await db.pool.query<T>(q, p)).rows;
let admin = "", arman = "", choob = "", c1 = "", c2 = "";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const png = (n = 0) => Buffer.concat([PNG, Buffer.from([n])]).toString("base64"); // هر فایل یکتا
let seq = 0;
async function mkProduct(ck: string, seller: string, over: Record<string, unknown> = {}) {
  const slug = "plt-" + ++seq + "-" + Math.random().toString(36).slice(2, 6);
  const r = await call("POST", "/api/panel/products", { cookie: admin, body: { title: "محصول گالری " + seq, category: "sofa", status: "published", price: "100000000", sku: slug.toUpperCase(), onHand: 5, slug, seller, material: "چوب", width: 100, height: 50, depth: 40, ...over } });
  expect(r.statusCode, r.body).toBe(201); return { slug, sku: r.json().product.sku as string };
}
beforeAll(async () => {
  db = await freshDb("platform"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
  app = buildServer(db.url, { env: { APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "500", OTP_MAX_PER_IP: "5000", AUTH_SECRET: "f".repeat(40), CRON_SECRET: "cron-test-secret" } });
  [admin, arman, choob, c1, c2] = [await login(M.admin), await login(M.armanOwner), await login(M.choobOwner), await login(M.customer1), await login(M.customer2)];
});
afterAll(async () => { await app.close(); await db.drop(); });
const sid = async (slug: string) => (await sql("SELECT id FROM sellers_sellers WHERE slug = $1", [slug]))[0].id as string;

describe("گالری چندتصویری", () => {
  it("بارگذاری، ترتیب، alt، حذف و ماندگاری پس از بارگیری دوباره", async () => {
    const p = await mkProduct(arman, "arman"); const base = `/api/panel/products/${p.slug}/images`;
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) { const r = await call("POST", base, { cookie: arman, body: { contentBase64: png(i), alt: "نما " + i, name: `a${i}.png` } }); expect(r.statusCode, r.body).toBe(201); ids.push(r.json().images[i].id); }
    let list = (await call("GET", base, { cookie: arman })).json().images; expect(list.map((x: any) => x.alt)).toEqual(["نما 0", "نما 1", "نما 2"]);
    // ترتیب جدید
    const re = await call("PUT", base + "/order", { cookie: arman, body: { ids: [ids[2], ids[0], ids[1]] } }); expect(re.statusCode, re.body).toBe(200);
    list = (await call("GET", base, { cookie: arman })).json().images; expect(list.map((x: any) => x.id)).toEqual([ids[2], ids[0], ids[1]]); expect(list.map((x: any) => x.position)).toEqual([0, 1, 2]);
    // جایگشت ناقص/ناشناس رد می‌شود
    expect((await call("PUT", base + "/order", { cookie: arman, body: { ids: [ids[0], ids[1]] } })).statusCode).toBe(409);
    expect((await call("PUT", base + "/order", { cookie: arman, body: { ids: [ids[0], ids[0], ids[1]] } })).statusCode).toBe(409);
    // alt
    expect((await call("PATCH", `${base}/${ids[0]}`, { cookie: arman, body: { alt: "نمای تازه" } })).statusCode).toBe(200);
    expect((await call("GET", base, { cookie: arman })).json().images.find((x: any) => x.id === ids[0]).alt).toBe("نمای تازه");
    // فایل واقعاً از مسیر عمومی خوانده می‌شود
    const file = await app.inject({ method: "GET", url: list[0].url }); expect(file.statusCode).toBe(200); expect(file.headers["content-type"]).toBe("image/png");
    // حذف + فشرده‌شدن موقعیت‌ها + حذف رکورد رسانه
    const del = await call("DELETE", `${base}/${ids[2]}`, { cookie: arman }); expect(del.statusCode).toBe(200);
    list = del.json().images; expect(list.map((x: any) => x.position)).toEqual([0, 1]); expect(list.map((x: any) => x.id)).toEqual([ids[0], ids[1]]);
    expect(Number((await sql("SELECT COUNT(*) n FROM media_files WHERE id NOT IN (SELECT media_id FROM catalog_product_images) AND original_name LIKE 'a%.png'"))[0].n)).toBe(1 - 1 + 0); // فقط تصویر حذف‌شده پاک شده
    // نمایش عمومی فقط برای منتشرشده
    expect((await call("GET", `/api/catalog/products/${p.slug}/images`)).json().images).toHaveLength(2);
  });
  it("مالکیت: فروشندهٔ دیگر و ناشناس نمی‌تواند؛ نوع/حجم/سقف رد می‌شود", async () => {
    const p = await mkProduct(arman, "arman"); const base = `/api/panel/products/${p.slug}/images`;
    expect((await call("POST", base, { cookie: choob, body: { contentBase64: png(1) } })).statusCode).toBe(404);
    expect((await call("GET", base, { cookie: choob })).statusCode).toBe(404);
    expect((await call("POST", base, { cookie: c1, body: { contentBase64: png(1) } })).statusCode).toBe(404);
    expect((await call("POST", base, { body: { contentBase64: png(1) } })).statusCode).toBe(401);
    const ok = await call("POST", base, { cookie: arman, body: { contentBase64: png(9), alt: "الف" } }); const img = ok.json().images[0].id;
    expect((await call("DELETE", `${base}/${img}`, { cookie: choob })).statusCode).toBe(404);
    expect((await call("PATCH", `${base}/${img}`, { cookie: choob, body: { alt: "x" } })).statusCode).toBe(404);
    expect((await call("POST", base, { cookie: arman, body: { contentBase64: Buffer.from("not an image at all").toString("base64") } })).statusCode).toBe(415);
    expect((await call("POST", base, { cookie: arman, body: { contentBase64: Buffer.alloc(2 * 1024 * 1024 + 10, 1).toString("base64") } })).statusCode).toBe(413);
    for (let i = 0; i < 11; i++) expect((await call("POST", base, { cookie: arman, body: { contentBase64: png(20 + i) } })).statusCode).toBe(201);
    const full = await call("POST", base, { cookie: arman, body: { contentBase64: png(99) } }); expect(full.statusCode).toBe(409); expect(full.json().error.code).toBe("gallery_full");
    expect(Number((await sql("SELECT COUNT(*) n FROM catalog_product_images ci JOIN catalog_products p ON p.id = ci.product_id WHERE p.slug = $1", [p.slug]))[0].n)).toBe(12);
  });
  it("پیش‌نویس در نمایش عمومی ۴۰۴ است", async () => {
    const p = await mkProduct(choob, "choob", { status: "draft" });
    await call("POST", `/api/panel/products/${p.slug}/images`, { cookie: choob, body: { contentBase64: png(3) } });
    expect((await call("GET", `/api/catalog/products/${p.slug}/images`)).statusCode).toBe(404);
  });
});

describe("تصویر هر تنوع محصول", () => {
  it("اتصال تصویر به تنوع، مالکیت، دادهٔ عمومی (اصلی/ترتیب/alt)، fallback و حذف", async () => {
    const mk = async () => { const p = await mkProduct(arman, "arman"); const prod = (await call("GET", `/api/panel/products/${p.slug}`, { cookie: arman })).json().product;
      const up = await call("PATCH", `/api/panel/products/${p.slug}`, { cookie: arman, body: { title: prod.title, category: "sofa", status: "published", price: "100000000", sku: p.sku, onHand: 5, seenOnHand: 5, material: "چوب راش", width: 50, height: 90, depth: 40, variants: [{ name: "قرمز", sku: p.sku + "-R", onHand: 3 }, { name: "آبی", sku: p.sku + "-B", onHand: 3 }], version: prod.version } }); expect(up.statusCode, up.body).toBe(200); return p; };
    const p = await mk(); const base = `/api/panel/products/${p.slug}/images`;
    const vs = (await call("GET", `/api/panel/products/${p.slug}`, { cookie: arman })).json().product.variants as { id: string; sku: string }[]; const red = vs.find((v) => v.sku.endsWith("-R"))!, blue = vs.find((v) => v.sku.endsWith("-B"))!;
    const ids: string[] = []; for (let i = 0; i < 4; i++) { const r = await call("POST", base, { cookie: arman, body: { contentBase64: png(50 + i), alt: "alt" + i, name: `v${i}.png` } }); expect(r.statusCode, r.body).toBe(201); ids.push(r.json().images[i].id); }
    // ۰: عمومی، ۱ و ۲: قرمز (به ترتیب)، ۳: آبی
    for (const [i, v] of [[1, red.id], [2, red.id], [3, blue.id]] as const) { const r = await call("PATCH", `${base}/${ids[i]}`, { cookie: arman, body: { variantId: v } }); expect(r.statusCode, r.body).toBe(200); }
    expect((await call("GET", base, { cookie: arman })).json().images.map((x: any) => x.variantId)).toEqual([null, red.id, red.id, blue.id]);
    // مالکیت: فروشندهٔ دیگر نه محصول را می‌بیند نه تنوع را می‌بندد؛ تنوع محصول دیگر رد می‌شود
    expect((await call("PATCH", `${base}/${ids[0]}`, { cookie: choob, body: { variantId: red.id } })).statusCode).toBe(404);
    const other = await mk(); const ov = (await call("GET", `/api/panel/products/${other.slug}`, { cookie: arman })).json().product.variants[0];
    expect((await call("PATCH", `${base}/${ids[0]}`, { cookie: arman, body: { variantId: ov.id } })).statusCode).toBe(404);
    expect((await call("PATCH", `${base}/${ids[0]}`, { cookie: arman, body: {} })).statusCode).toBe(400);
    // دادهٔ عمومی: گالری عمومی = بدون تنوع؛ تنوع قرمز = دو تصویر خودش (اولین اصلی) و alt همان؛ آبی = یکی
    const pub = (await call("GET", "/api/catalog")).json().products.find((x: any) => x.id === p.slug);
    expect(pub.gallery).toHaveLength(1); expect(pub.galleryAlts).toEqual(["alt0"]);
    expect(pub.variantGallery[red.sku].galleryAlts).toEqual(["alt1", "alt2"]); expect(pub.variantGallery[red.sku].gallery[0]).toMatch(/^\/api\/files\/media\//); expect(pub.variantGallery[blue.sku].galleryAlts).toEqual(["alt3"]);
    // ترتیب تصویر تنوع از ترتیب گالری می‌آید
    expect((await call("PUT", base + "/order", { cookie: arman, body: { ids: [ids[0], ids[2], ids[1], ids[3]] } })).statusCode).toBe(200);
    expect((await call("GET", "/api/catalog")).json().products.find((x: any) => x.id === p.slug).variantGallery[red.sku].galleryAlts).toEqual(["alt2", "alt1"]);
    // حذف تصویر آبی ⇒ آبی بدون تصویر اختصاصی (fallback عمومی: کلید حذف می‌شود)؛ برداشتن اتصال ⇒ عمومی
    expect((await call("DELETE", `${base}/${ids[3]}`, { cookie: arman })).statusCode).toBe(200);
    let pub2 = (await call("GET", "/api/catalog")).json().products.find((x: any) => x.id === p.slug); expect(pub2.variantGallery[blue.sku]).toBeUndefined();
    expect((await call("PATCH", `${base}/${ids[1]}`, { cookie: arman, body: { variantId: null } })).statusCode).toBe(200);
    pub2 = (await call("GET", "/api/catalog")).json().products.find((x: any) => x.id === p.slug); expect(pub2.galleryAlts).toEqual(["alt0", "alt1"]); expect(pub2.variantGallery[red.sku].galleryAlts).toEqual(["alt2"]);
  });
});

describe("پیام‌های فروشنده", () => {
  it("گفتگو، خوانده‌شدن، پاسخ و کنترل دسترسی", async () => {
    const st = await call("POST", "/api/messages", { cookie: c1, body: { seller: "arman", subject: "پرسش دربارهٔ ارسال", body: "ارسال به اصفهان چند روزه است؟" } }); expect(st.statusCode, st.body).toBe(201); const id = st.json().id;
    const a = await sid("arman"), b = await sid("choob");
    const lm = await call("GET", `/api/seller/${a}/messages`, { cookie: arman }); expect(lm.statusCode, lm.body).toBe(200);
    expect(lm.json().conversations[0]).toMatchObject({ id, unread: 1, subject: "پرسش دربارهٔ ارسال" });
    expect((await call("GET", `/api/messages/unread?seller=${a}`, { cookie: arman })).json()).toEqual({ customer: 0, seller: 1 });
    // دیگران: فروشندهٔ دیگر، مشتری دیگر و ناشناس
    expect((await call("GET", `/api/seller/${a}/messages`, { cookie: choob })).statusCode).toBe(403);
    expect((await call("GET", `/api/messages/${id}`, { cookie: choob })).statusCode).toBe(404);
    expect((await call("GET", `/api/messages/${id}`, { cookie: c2 })).statusCode).toBe(404);
    expect((await call("POST", `/api/messages/${id}/reply`, { cookie: c2, body: { body: "نفوذ" } })).statusCode).toBe(404);
    expect((await call("GET", `/api/messages/${id}`)).statusCode).toBe(401);
    // باز کردن توسط فروشنده = خوانده شدن
    const op = (await call("GET", `/api/messages/${id}`, { cookie: arman })).json(); expect(op.side).toBe("seller"); expect(op.messages).toHaveLength(1);
    expect(Number((await sql("SELECT COUNT(*) n FROM msg_messages WHERE conversation_id = $1 AND read_at IS NULL", [id]))[0].n)).toBe(0);
    expect((await call("GET", `/api/seller/${a}/messages`, { cookie: arman })).json().conversations[0].unread).toBe(0);
    // پاسخ فروشنده → ناخواندهٔ مشتری
    expect((await call("POST", `/api/messages/${id}/reply`, { cookie: arman, body: { body: "۳ تا ۵ روز کاری." } })).statusCode).toBe(201);
    expect((await call("GET", "/api/messages", { cookie: c1 })).json().conversations[0]).toMatchObject({ id, unread: 1 });
    const mine = (await call("GET", `/api/messages/${id}`, { cookie: c1 })).json(); expect(mine.messages.map((m: any) => m.from)).toEqual(["customer", "seller"]); expect(mine.messages[0].read).toBe(true);
    expect((await call("GET", "/api/messages", { cookie: c1 })).json().conversations[0].unread).toBe(0);
    // بستن: پاسخ جدید رد می‌شود
    expect((await call("POST", `/api/messages/${id}/close`, { cookie: arman, body: { closed: true } })).statusCode).toBe(200);
    expect((await call("POST", `/api/messages/${id}/reply`, { cookie: c1, body: { body: "پس از بستن" } })).statusCode).toBe(409);
    void b;
  });
  it("ورودی نامعتبر، فروشندهٔ ناموجود و پیام به فروشگاه خود رد می‌شود", async () => {
    expect((await call("POST", "/api/messages", { cookie: c1, body: { seller: "nope", subject: "سلام سلام", body: "متن" } })).statusCode).toBe(404);
    expect((await call("POST", "/api/messages", { cookie: c1, body: { seller: "arman", subject: "x", body: "" } })).statusCode).toBe(400);
    expect((await call("POST", "/api/messages", { cookie: arman, body: { seller: "arman", subject: "به خودم", body: "سلام" } })).statusCode).toBe(409);
    expect((await call("POST", "/api/messages", { body: { seller: "arman", subject: "ناشناس", body: "سلام" } })).statusCode).toBe(401);
  });
});

describe("تنظیمات سئو و ظاهر", () => {
  it("ذخیرهٔ نسخه‌دار، قفل خوش‌بینانه، اعتبارسنجی و ممیزی", async () => {
    const g0 = (await call("GET", "/api/admin/site-config/seo", { cookie: admin })).json(); expect(g0.version).toBe(0);
    const v = { ...g0.value, siteName: "خانه‌آرا", titleTemplate: "%title% | %site%", defaultDescription: "توضیح", disallowPaths: ["/tmp"] };
    expect((await call("PUT", "/api/admin/site-config/seo", { cookie: admin, body: { expectedVersion: 0, value: { ...v, titleTemplate: "بدون جایگاه" } } })).statusCode).toBe(400);
    expect((await call("PUT", "/api/admin/site-config/seo", { cookie: admin, body: { expectedVersion: 0, value: { ...v, disallowPaths: ["tmp"] } } })).statusCode).toBe(400);
    expect((await call("PUT", "/api/admin/site-config/seo", { cookie: admin, body: { expectedVersion: 0, value: { ...v, ogImageMediaId: randomUUID() } } })).statusCode).toBe(422);
    const ok = await call("PUT", "/api/admin/site-config/seo", { cookie: admin, body: { expectedVersion: 0, value: v } }); expect(ok.statusCode, ok.body).toBe(200); expect(ok.json().version).toBe(1);
    expect((await call("PUT", "/api/admin/site-config/seo", { cookie: admin, body: { expectedVersion: 0, value: v } })).statusCode).toBe(409);
    expect((await call("GET", "/api/admin/site-config/seo", { cookie: admin })).json().value.siteName).toBe("خانه‌آرا");
    expect((await call("PUT", "/api/admin/site-config/seo", { cookie: arman, body: { expectedVersion: 1, value: v } })).statusCode).toBe(403);
    expect((await call("GET", "/api/admin/site-config/nope", { cookie: admin })).statusCode).toBe(404);
    expect(Number((await sql("SELECT COUNT(*) n FROM ops_audit_log WHERE action = 'site_config.changed'"))[0].n)).toBeGreaterThanOrEqual(1);
  });
  it("ظاهر: رنگ/اعلان معتبر و خواندن عمومی", async () => {
    const bad = await call("PUT", "/api/admin/site-config/appearance", { cookie: admin, body: { expectedVersion: 0, value: { accentColor: "red" } } }); expect(bad.statusCode).toBe(400);
    const bad2 = await call("PUT", "/api/admin/site-config/appearance", { cookie: admin, body: { expectedVersion: 0, value: { announcement: { enabled: true, text: "ا" } } } }); expect(bad2.statusCode).toBe(400);
    const ok = await call("PUT", "/api/admin/site-config/appearance", { cookie: admin, body: { expectedVersion: 0, value: { accentColor: "#8a5a2b", density: "compact", footerNote: "پاورقی", announcement: { enabled: true, text: "ارسال رایگان نیست", href: "/shop" } } } }); expect(ok.statusCode, ok.body).toBe(200);
    const pub = (await call("GET", "/api/site-config/appearance")).json(); expect(pub.value).toMatchObject({ accentColor: "#8a5a2b", density: "compact" }); expect(pub.value.homeSections.featured).toBe(true);
  });
  it("robots/sitemap: حالت بسته همه‌چیز را می‌بندد؛ تنظیم فقط سخت‌گیرانه‌تر می‌کند؛ پر کردن گروهی با پیش‌نمایش", async () => {
    const robots = (await call("GET", "/api/seo/robots.txt")).body; expect(robots).toContain("Disallow: /"); expect(robots).not.toContain("Sitemap:"); // NEXT_PUBLIC_ALLOW_INDEX خاموش
    expect((await call("GET", "/api/seo/sitemap.xml")).statusCode).toBe(404);
    process.env.NEXT_PUBLIC_ALLOW_INDEX = "1";
    try {
      const r2 = (await call("GET", "/api/seo/robots.txt")).body; expect(r2).toContain("Allow: /"); expect(r2).toContain("Disallow: /tmp"); expect(r2).toContain("Sitemap:");
      const sm = await call("GET", "/api/seo/sitemap.xml"); expect(sm.statusCode).toBe(200); expect(sm.body).toContain("<urlset");
      const cur = (await call("GET", "/api/admin/site-config/seo", { cookie: admin })).json();
      await call("PUT", "/api/admin/site-config/seo", { cookie: admin, body: { expectedVersion: cur.version, value: { ...cur.value, indexing: "closed" } } });
      expect((await call("GET", "/api/seo/robots.txt")).body).toBe("User-agent: *\nDisallow: /\n"); expect((await call("GET", "/api/seo/sitemap.xml")).statusCode).toBe(404);
    } finally { delete process.env.NEXT_PUBLIC_ALLOW_INDEX; }
    await mkProduct(arman, "arman", { title: "کاناپه سئو آزمون" });
    const pv = (await call("POST", "/api/admin/seo/bulk-fill", { cookie: admin, body: { entity: "products", apply: false } })).json(); expect(pv.applied).toBe(false); expect(pv.count).toBeGreaterThan(0);
    expect(Number((await sql("SELECT COUNT(*) n FROM catalog_products WHERE seo_title = ''"))[0].n)).toBe(pv.count); // پیش‌نمایش چیزی ننوشت
    const ap = (await call("POST", "/api/admin/seo/bulk-fill", { cookie: admin, body: { entity: "products", apply: true } })).json(); expect(ap.count).toBe(pv.count);
    expect(Number((await sql("SELECT COUNT(*) n FROM catalog_products WHERE seo_title = ''"))[0].n)).toBe(0);
    expect((await sql("SELECT seo_title FROM catalog_products WHERE title = 'کاناپه سئو آزمون'"))[0].seo_title).toBe("کاناپه سئو آزمون | خانه‌آرا");
    expect((await call("POST", "/api/admin/seo/bulk-fill", { cookie: arman, body: { entity: "products", apply: true } })).statusCode).toBe(403);
  });
});

describe("درون‌ریزی و برون‌بری", () => {
  it("برون‌بری، پیش‌نمایش با اثر و گزارش خطا، اعمال و تکرار بی‌اثر", async () => {
    const a = await sid("arman"); const p = await mkProduct(arman, "arman", { price: "100000000" });
    const exp = await call("GET", `/api/seller/${a}/export/variants.csv`, { cookie: arman }); expect(exp.statusCode).toBe(200); expect(exp.body).toContain(p.sku); expect(exp.body.split("\r\n")[0]).toContain("sku,product_slug,name,price_rial,on_hand");
    expect((await call("GET", `/api/seller/${a}/export/variants.csv`, { cookie: choob })).statusCode).toBe(403);
    const csv = ["sku,price_rial,on_hand", `${p.sku},120000000,9`, "NOPE-1,100,1", `${p.sku},1,1`, "X,abc,1"].join("\n");
    const pv = await call("POST", `/api/seller/${a}/import/preview`, { cookie: arman, body: { csv } }); expect(pv.statusCode, pv.body).toBe(200);
    const j = pv.json(); expect(j).toMatchObject({ totalRows: 4, changed: 1, errorCount: 3 }); expect(j.impact).toEqual({ priceChanges: 1, stockChanges: 1 });
    expect(j.errors.map((e: any) => e.line)).toEqual([3, 4, 5]); expect(j.changes[0]).toMatchObject({ priceFrom: "100000000", priceTo: "120000000", onHandFrom: 5, onHandTo: 9 });
    // پیش‌نمایش چیزی ننوشته است
    expect(Number((await sql("SELECT on_hand n FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [p.sku]))[0].n)).toBe(5);
    // خطا دارد → اعمال بدون skipInvalid رد
    expect((await call("POST", `/api/seller/${a}/import/${j.id}/apply`, { cookie: arman, body: {} })).statusCode).toBe(409);
    // فروشندهٔ دیگر به job دسترسی ندارد
    expect((await call("POST", `/api/seller/${a}/import/${j.id}/apply`, { cookie: choob, body: { skipInvalid: true } })).statusCode).toBe(403);
    const ap = await call("POST", `/api/seller/${a}/import/${j.id}/apply`, { cookie: arman, body: { skipInvalid: true } }); expect(ap.statusCode, ap.body).toBe(200); expect(ap.json()).toMatchObject({ applied: 1, replayed: false });
    expect((await sql("SELECT on_hand, price_rial FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [p.sku]))[0]).toMatchObject({ on_hand: 9 });
    expect(String((await sql("SELECT price_rial FROM catalog_variants WHERE sku = $1", [p.sku]))[0].price_rial)).toBe("120000000");
    const mv = Number((await sql("SELECT COUNT(*) n FROM inventory_movements WHERE ref = $1", [`import:${j.id}`]))[0].n);
    const again = await call("POST", `/api/seller/${a}/import/${j.id}/apply`, { cookie: arman, body: { skipInvalid: true } }); expect(again.json()).toMatchObject({ applied: 1, replayed: true });
    expect(Number((await sql("SELECT COUNT(*) n FROM inventory_movements WHERE ref = $1", [`import:${j.id}`]))[0].n)).toBe(mv);
    // پس از اعمال، اعمال کار قدیمی بعد از تغییر دستی: ردیف رد می‌شود
    const pv2 = (await call("POST", `/api/seller/${a}/import/preview`, { cookie: arman, body: { csv: `sku,on_hand\n${p.sku},3` } })).json(); expect(pv2.errorCount).toBe(0);
    await db.pool.query("UPDATE inventory_stock SET on_hand = 20 WHERE variant_id = (SELECT id FROM catalog_variants WHERE sku = $1)", [p.sku]);
    const ap2 = (await call("POST", `/api/seller/${a}/import/${pv2.id}/apply`, { cookie: arman, body: {} })).json(); expect(ap2.applied).toBe(0); expect(ap2.skipped[0].sku).toBe(p.sku);
  });
  it("هدر ناشناس، موجودی کمتر از رزرو، فرمول در خروجی و سقف ردیف", async () => {
    const a = await sid("arman");
    expect((await call("POST", `/api/seller/${a}/import/preview`, { cookie: arman, body: { csv: "sku,evil\nA,1" } })).statusCode).toBe(422);
    expect((await call("POST", `/api/seller/${a}/import/preview`, { cookie: arman, body: { csv: "price_rial\n100" } })).statusCode).toBe(422);
    const rows = ["sku,on_hand", ...Array.from({ length: 501 }, (_, i) => `S${i},1`)].join("\n"); expect((await call("POST", `/api/seller/${a}/import/preview`, { cookie: arman, body: { csv: rows } })).statusCode).toBe(413);
    const p = await mkProduct(arman, "arman"); await db.pool.query("UPDATE inventory_stock SET reserved = 3 WHERE variant_id = (SELECT id FROM catalog_variants WHERE sku = $1)", [p.sku]);
    const pv = (await call("POST", `/api/seller/${a}/import/preview`, { cookie: arman, body: { csv: `sku,on_hand\n${p.sku},2` } })).json(); expect(pv.errorCount).toBe(1); expect(pv.errors[0].message).toContain("رزرو");
    await db.pool.query("UPDATE catalog_variants SET name = '=HYPERLINK(1)' WHERE sku = $1", [p.sku]);
    expect((await call("GET", `/api/seller/${a}/export/variants.csv`, { cookie: arman })).body).toContain("'=HYPERLINK(1)");
  });
});

describe("تنظیمات همگانی/رسانه/گفت‌وگو/پیوندها: ذخیرهٔ سروری، مجوز و اثر واقعی", () => {
  const put = async (key: string, value: unknown, cookie = admin) => { const cur = (await call("GET", `/api/admin/site-config/${key}`, { cookie: admin })).json(); return call("PUT", `/api/admin/site-config/${key}`, { cookie, body: { expectedVersion: cur.version, value } }); };
  it("مجوز: فقط مدیر می‌نویسد؛ مقدار نامعتبر رد می‌شود؛ ممیزی و نسخه ثبت می‌شود", async () => {
    for (const k of ["general", "discussion", "media"]) { expect((await call("PUT", `/api/admin/site-config/${k}`, { cookie: arman, body: { expectedVersion: 0, value: {} } })).statusCode).toBe(403); expect((await call("GET", `/api/admin/site-config/${k}`, { cookie: c1 })).statusCode).toBe(403); }
    expect((await put("media", { maxUploadKb: 10, allowedTypes: ["image/png"] })).statusCode).toBe(400); expect((await put("media", { maxUploadKb: 100, allowedTypes: [] })).statusCode).toBe(400); expect((await put("discussion", { commentsEnabled: true, maxPerHour: 0 })).statusCode).toBe(400);
    expect((await put("general", { tagline: "x".repeat(121) })).statusCode).toBe(400); expect((await put("general", { tagline: "ساخته‌شده برای خانه", extra: 1 })).statusCode).toBe(400);
    const ok = await put("general", { tagline: "همه‌چیز برای خانهٔ چوبی" }); expect(ok.statusCode, ok.body).toBe(200); expect(ok.json().version).toBeGreaterThanOrEqual(1);
    expect((await call("GET", "/api/site/public-config")).json().general.tagline).toBe("همه‌چیز برای خانهٔ چوبی");
    // نسخه‌ی قدیمی ⇒ ۴۰۹
    expect((await call("PUT", "/api/admin/site-config/general", { cookie: admin, body: { expectedVersion: 0, value: { tagline: "قدیمی" } } })).statusCode).toBe(409);
    expect(Number((await sql("SELECT COUNT(*) n FROM ops_audit_log WHERE action = 'site_config.changed' AND entity_id = 'general'"))[0].n)).toBeGreaterThanOrEqual(1);
  });
  it("رسانه: حجم و نوع مجاز روی بارگذاری گالری و رسانهٔ مدیر اثر می‌گذارد", async () => {
    const p = await mkProduct(arman, "arman"); const base = `/api/panel/products/${p.slug}/images`;
    expect((await put("media", { maxUploadKb: 50, allowedTypes: ["image/png"] })).statusCode).toBe(200);
    expect((await call("POST", base, { cookie: arman, body: { contentBase64: png(90), alt: "ok" } })).statusCode).toBe(201); // PNG کوچک مجاز
    const big = Buffer.concat([PNG, Buffer.alloc(60 * 1024, 1)]).toString("base64"); const r = await call("POST", base, { cookie: arman, body: { contentBase64: big, alt: "big" } }); expect(r.statusCode).toBe(413); expect(r.body).toContain("50"); // حجم بیش از ۵۰ کیلوبایت
    expect((await call("POST", "/api/admin/content/media", { cookie: admin, body: { contentBase64: big, alt: "b" } })).statusCode).toBe(413);
    const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(20)]).toString("base64");
    expect((await call("POST", base, { cookie: arman, body: { contentBase64: webp, alt: "w" } })).statusCode).toBe(415); // WebP دیگر مجاز نیست
    expect((await put("media", { maxUploadKb: 2048, allowedTypes: ["image/jpeg", "image/png", "image/webp"] })).statusCode).toBe(200);
  });
  it("گفت‌وگو: بستن دیدگاه‌ها و سقف ساعتی اثر واقعی دارد", async () => {
    const art = await call("POST", "/api/admin/content/articles", { cookie: admin, body: { slug: "post-comments-x", title: "مقالهٔ دیدگاه", body: "متن", status: "published" } }); expect(art.statusCode, art.body).toBe(201);
    const send = () => call("POST", "/api/content/articles/post-comments-x/comments", { cookie: c1, body: { body: "دیدگاه آزمایشی" } });
    expect((await put("discussion", { commentsEnabled: false, maxPerHour: 5 })).statusCode).toBe(200); const closed = await send(); expect(closed.statusCode).toBe(403); expect(closed.body).toContain("comments_closed");
    expect((await put("discussion", { commentsEnabled: true, maxPerHour: 1 })).statusCode).toBe(200);
    const first = await send(); expect(first.statusCode, first.body).toBe(201); expect((await send()).statusCode).toBe(429);
    expect((await put("discussion", { commentsEnabled: true, maxPerHour: 5 })).statusCode).toBe(200);
  });
  it("پیوندهای یکتا: قرارداد فقط‌خواندنی و عمومی؛ تنظیم قابل نوشتن وجود ندارد", async () => {
    const j = (await call("GET", "/api/site/permalinks")).json(); expect(j.editable).toBe(false); expect(j.paths.product).toBe("/p/{slug}");
    expect((await call("PUT", "/api/admin/site-config/permalinks", { cookie: admin, body: { expectedVersion: 0, value: { product: "/product/{slug}" } } })).statusCode).toBe(404);
  });
});

describe("نمای مدیریتی ماژول‌ها و سئو (فقط‌خواندنی)", () => {
  it("فقط مدیر؛ داده از وضعیت واقعی؛ محیط تست ایندکس را بسته نشان می‌دهد", async () => {
    expect((await call("GET", "/api/admin/platform/overview", { cookie: arman })).statusCode).toBe(403);
    expect((await call("GET", "/api/admin/platform/overview")).statusCode).toBe(401);
    const r = await call("GET", "/api/admin/platform/overview", { cookie: admin }); expect(r.statusCode, r.body).toBe(200);
    const j = r.json(); expect(j.modules.map((m: any) => m.key)).toEqual(expect.arrayContaining(["catalog", "messages", "subscriptions", "seo"]));
    expect(j.modules.find((m: any) => m.key === "subscriptions").state).toBe("sandbox");
    expect(typeof j.seo.sitemapUrls).toBe("number"); expect(j.seo.sitemapOpen).toBe(j.seo.allowIndex && j.seo.indexing !== "closed");
    const n = Number((await sql("SELECT COUNT(*) n FROM catalog_products WHERE status = 'published' AND is_sample = 0"))[0].n);
    expect(j.modules.find((m: any) => m.key === "catalog").detail).toContain(`${n} محصول`);
  });
});

describe("درون‌ریزی/برون‌بری نسخهٔ مدیر: دامنهٔ فروشندهٔ صریح و مجوز", () => {
  it("فقط مدیر؛ فروشندهٔ ناموجود ۴۰۴؛ دامنه همان فروشنده (SKU فروشندهٔ دیگر خطا)؛ اعمال با نام مدیر ممیزی می‌شود", async () => {
    const a = await sid("arman"), ch = await sid("choob"); const p = await mkProduct(arman, "arman", { price: "100000000" }), other = await mkProduct(choob, "choob", { price: "100000000" });
    // مجوز: فروشنده/مشتری/بی‌ورود به مسیر مدیر نمی‌رسند
    expect((await call("GET", `/api/admin/sellers/${a}/export/variants.csv`, { cookie: arman })).statusCode).toBe(403);
    expect((await call("GET", `/api/admin/sellers/${a}/export/variants.csv`, { cookie: c1 })).statusCode).toBe(403);
    expect((await call("GET", `/api/admin/sellers/${a}/export/variants.csv`)).statusCode).toBe(401);
    expect((await call("GET", `/api/admin/sellers/${randomUUID()}/export/variants.csv`, { cookie: admin })).statusCode).toBe(404);
    expect((await call("GET", `/api/admin/sellers/not-a-uuid/export/variants.csv`, { cookie: admin })).statusCode).toBe(404);
    // مدیر فقط از مسیر مدیر (با فروشندهٔ صریح) کار می‌کند؛ مسیر فروشنده برای او همچنان ۴۰۳ است
    expect((await call("GET", `/api/seller/${a}/export/variants.csv`, { cookie: admin })).statusCode).toBe(403);
    const exp = await call("GET", `/api/admin/sellers/${a}/export/variants.csv`, { cookie: admin }); expect(exp.statusCode).toBe(200); expect(exp.body).toContain(p.sku); expect(exp.body).not.toContain(other.sku);
    const csv = ["sku,price_rial,on_hand", `${p.sku},130000000,7`, `${other.sku},1,1`].join("\n");
    const pv = await call("POST", `/api/admin/sellers/${a}/import/preview`, { cookie: admin, body: { csv } }); expect(pv.statusCode, pv.body).toBe(200);
    const j = pv.json(); expect(j).toMatchObject({ totalRows: 2, changed: 1, errorCount: 1 }); expect(j.errors[0].line).toBe(3); // SKU فروشندهٔ دیگر در دامنهٔ arman پذیرفته نمی‌شود
    // job متعلق به فروشندهٔ دیگر را نمی‌توان با sid دیگر اعمال کرد
    expect((await call("POST", `/api/admin/sellers/${ch}/import/${j.id}/apply`, { cookie: admin, body: { skipInvalid: true } })).statusCode).toBe(404);
    expect((await call("POST", `/api/admin/sellers/${a}/import/${j.id}/apply`, { cookie: arman, body: { skipInvalid: true } })).statusCode).toBe(403);
    const ap = await call("POST", `/api/admin/sellers/${a}/import/${j.id}/apply`, { cookie: admin, body: { skipInvalid: true } }); expect(ap.statusCode, ap.body).toBe(200); expect(ap.json().applied).toBe(1);
    expect(Number((await sql("SELECT on_hand n FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [p.sku]))[0].n)).toBe(7);
    expect(Number((await sql("SELECT on_hand n FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [other.sku]))[0].n)).toBe(5); // فروشندهٔ دیگر دست‌نخورده
    const au = await sql("SELECT actor_id FROM ops_audit_log WHERE action LIKE 'import%' ORDER BY id DESC LIMIT 1"); const adminId = (await sql("SELECT id FROM iam_users WHERE mobile = $1", [M.admin]))[0].id; expect(au[0]?.actor_id).toBe(adminId);
  });
});

describe("اتمی‌بودن اعمال درون‌ریزی", () => {
  const snap = async (sku: string) => { const r = (await sql("SELECT v.price_rial vp, p.version, i.on_hand, i.reserved, (SELECT COUNT(*) FROM inventory_movements m WHERE m.variant_id = v.id) mv FROM catalog_variants v JOIN catalog_products p ON p.id = v.product_id JOIN inventory_stock i ON i.variant_id = v.id WHERE v.sku = $1", [sku]))[0]; return JSON.stringify([String(r.vp), r.version, r.on_hand, r.reserved, Number(r.mv)]); };
  it("رزرو پس از پیش‌نمایش بالا رفته: ردیف کاملاً رد می‌شود و هیچ اثر جزئی (قیمت، نسخه، موجودی، دفتر) نمی‌ماند؛ ردیف سالم هم‌کار اعمال می‌شود", async () => {
    const a = await sid("arman"); const p1 = await mkProduct(arman, "arman"), p2 = await mkProduct(arman, "arman");
    const pv = (await call("POST", `/api/seller/${a}/import/preview`, { cookie: arman, body: { csv: `sku,price_rial,on_hand\n${p1.sku},130000000,2\n${p2.sku},140000000,7` } })).json(); expect(pv.changed).toBe(2);
    await db.pool.query("UPDATE inventory_stock SET reserved = 4 WHERE variant_id = (SELECT id FROM catalog_variants WHERE sku = $1)", [p1.sku]); // رزرو بالا رفت، موجودی فیزیکی ثابت
    const before = await snap(p1.sku);
    const ap = (await call("POST", `/api/seller/${a}/import/${pv.id}/apply`, { cookie: arman, body: {} })).json(); expect(ap).toMatchObject({ applied: 1, replayed: false }); expect(ap.skipped).toHaveLength(1); expect(ap.skipped[0].sku).toBe(p1.sku);
    expect(await snap(p1.sku)).toBe(before);
    expect(String((await sql("SELECT price_rial FROM catalog_variants WHERE sku = $1", [p2.sku]))[0].price_rial)).toBe("140000000");
    const again = (await call("POST", `/api/seller/${a}/import/${pv.id}/apply`, { cookie: arman, body: {} })).json(); expect(again).toMatchObject({ applied: 1, replayed: true }); expect(again.skipped).toEqual(ap.skipped);
    expect(await snap(p1.sku)).toBe(before);
  });
  it("تنوع غیرفعال یا محصول بایگانی‌شده پس از پیش‌نمایش: رد کامل", async () => {
    const a = await sid("arman"); const p1 = await mkProduct(arman, "arman"), p2 = await mkProduct(arman, "arman");
    const pv = (await call("POST", `/api/seller/${a}/import/preview`, { cookie: arman, body: { csv: `sku,price_rial\n${p1.sku},111000000\n${p2.sku},112000000` } })).json();
    await db.pool.query("UPDATE catalog_variants SET status = 'disabled' WHERE sku = $1", [p1.sku]); await db.pool.query("UPDATE catalog_products SET status = 'archived' WHERE id = (SELECT product_id FROM catalog_variants WHERE sku = $1)", [p2.sku]);
    const b1 = await snap(p1.sku), b2 = await snap(p2.sku);
    const ap = (await call("POST", `/api/seller/${a}/import/${pv.id}/apply`, { cookie: arman, body: {} })).json(); expect(ap.applied).toBe(0); expect(ap.skipped).toHaveLength(2);
    expect(await snap(p1.sku)).toBe(b1); expect(await snap(p2.sku)).toBe(b2);
  });
});

describe("سئو: خروجی واقعی sitemap و پیکربندی عمومی", () => {
  it("sitemap فقط /p/ معتبر، منتشرشده، فروشندهٔ فعال، غیرنمونه و تنوع فعال؛ پیش‌نویس/فروشندهٔ غیرفعال/نامک خراب وارد نمی‌شود", async () => {
    process.env.NEXT_PUBLIC_ALLOW_INDEX = "1";
    try {
      const c0 = (await call("GET", "/api/admin/site-config/seo", { cookie: admin })).json(); expect((await call("PUT", "/api/admin/site-config/seo", { cookie: admin, body: { expectedVersion: c0.version, value: { ...c0.value, indexing: "inherit" } } })).statusCode).toBe(200);
      const ok = await mkProduct(arman, "arman"); const draft = await mkProduct(arman, "arman", { status: "draft" }); const other = await mkProduct(choob, "choob");
      await db.pool.query("UPDATE catalog_products SET slug = $2 WHERE slug = $1", [other.slug, "bad slug!"]); // نامک خراب
      const okC = await mkProduct(choob, "choob"); await db.pool.query("UPDATE sellers_sellers SET status = 'suspended' WHERE slug = 'choob'");
      const x = (await call("GET", "/api/seo/sitemap.xml")).body;
      expect(x).toContain(`/p/${ok.slug}</loc>`); expect(x).not.toContain("/product/");
      expect(x).not.toContain(`/p/${draft.slug}<`); expect(x).not.toContain(`/p/${okC.slug}<`); expect(x).not.toContain("bad%20slug"); expect(x).not.toContain("bad slug");
      await db.pool.query("UPDATE sellers_sellers SET status = 'active' WHERE slug = 'choob'");
    } finally { delete process.env.NEXT_PUBLIC_ALLOW_INDEX; }
  });
  it("پیکربندی عمومی: بدون ورود در دسترس، با نشانی لوگو/OG و بدون راز؛ ذخیره و خواندن دوباره", async () => {
    expect((await call("GET", "/api/site/public-config")).statusCode).toBe(200); // بدون کوکی
    const cur = (await call("GET", "/api/admin/site-config/seo", { cookie: admin })).json();
    const w = await call("PUT", "/api/admin/site-config/seo", { cookie: admin, body: { expectedVersion: cur.version, value: { ...cur.value, siteName: "نام آزمایشی", titleTemplate: "%title% – %site%", defaultDescription: "توضیح پیش‌فرض آزمایشی" } } }); expect(w.statusCode, w.body).toBe(200);
    const after = (await call("GET", "/api/site/public-config")).json(); expect(after.seo).toMatchObject({ siteName: "نام آزمایشی", titleTemplate: "%title% – %site%" }); expect(after.stored.seo).toBe(true); expect(JSON.stringify(after)).not.toMatch(/secret|token|password/i);
  });
});

describe("قرارداد نقشهٔ سایت: یک منبع قواعد، lastmod معتبر، تطبیق XML و نقشهٔ وب", () => {
  it("noindex/canonical دیگر/فروشندهٔ غیرفعال/نامعتبر/غیرمنتشر خارج؛ نامک فارسی و canonical خود داخل؛ XML و نقشهٔ وب یکسان", async () => {
    process.env.NEXT_PUBLIC_ALLOW_INDEX = "1";
    try {
      const c0 = (await call("GET", "/api/admin/site-config/seo", { cookie: admin })).json(); await call("PUT", "/api/admin/site-config/seo", { cookie: admin, body: { expectedVersion: c0.version, value: { ...c0.value, indexing: "inherit" } } });
      const faA = await call("POST", "/api/admin/content/articles", { cookie: admin, body: { slug: "راهنمای-خرید-مبل", title: "راهنمای خرید مبل", body: "متن", status: "published" } }); expect(faA.statusCode, faA.body).toBe(201);
      const noA = await call("POST", "/api/admin/content/articles", { cookie: admin, body: { slug: "post-noindex-x", title: "مقالهٔ بدون ایندکس", body: "متن", status: "published", noindex: true } }); expect(noA.statusCode, noA.body).toBe(201);
      const cnA = await call("POST", "/api/admin/content/articles", { cookie: admin, body: { slug: "post-canon-x", title: "مقالهٔ canonical دیگر", body: "متن", status: "published", canonical: "/blog/somewhere" } }); expect(cnA.statusCode, cnA.body).toBe(201);
      const noidx = await mkProduct(arman, "arman"); await db.pool.query("UPDATE catalog_products SET extra = $2 WHERE slug = $1", [noidx.slug, JSON.stringify({ noindex: true })]);
      const other = await mkProduct(arman, "arman"); await db.pool.query("UPDATE catalog_products SET extra = $2 WHERE slug = $1", [other.slug, JSON.stringify({ canonical: ORIGIN + "/p/somewhere-else" })]);
      const selfC = await mkProduct(arman, "arman"); await db.pool.query("UPDATE catalog_products SET extra = $2 WHERE slug = $1", [selfC.slug, JSON.stringify({ canonical: `${ORIGIN}/p/${selfC.slug}` })]);
      const foreign = await mkProduct(arman, "arman"); await db.pool.query("UPDATE catalog_products SET extra = $2 WHERE slug = $1", [foreign.slug, JSON.stringify({ canonical: `https://evil.example/p/${foreign.slug}` })]);
      const draft = await mkProduct(arman, "arman", { status: "draft" });
      const past = "2026-03-04 05:06:07.000000"; await db.pool.query("UPDATE catalog_products SET updated_at = $2 WHERE slug = $1", [selfC.slug, past]);
      await db.pool.query("UPDATE catalog_products SET updated_at = '2999-01-01 00:00:00' WHERE slug = $1", [foreign.slug]); // آینده ⇒ lastmod ندارد
      const j = (await call("GET", "/api/site/sitemap-entries")).json(); expect(j.open).toBe(true);
      const paths: string[] = j.entries.map((e: any) => e.path);
      expect(paths).toContain("/blog/" + encodeURIComponent("راهنمای-خرید-مبل")); expect(paths).not.toContain("/blog/post-noindex-x"); expect(paths).not.toContain("/blog/post-canon-x"); expect(paths).toContain(`/p/${selfC.slug}`);
      for (const bad of [noidx.slug, other.slug, foreign.slug, draft.slug]) expect(paths, bad).not.toContain(`/p/${bad}`);
      const lm = (slug: string) => j.entries.find((e: any) => e.path === `/p/${slug}`)?.lastmod;
      expect(lm(selfC.slug)).toBe("2026-03-04T05:06:07.000Z");
      const j2 = (await call("GET", "/api/site/sitemap-entries")).json(); expect(j2.entries.find((e: any) => e.path === `/p/${selfC.slug}`).lastmod).toBe(lm(selfC.slug)); // با گذشت زمان درخواست تغییر نمی‌کند
      // تغییر واقعی محصول ⇒ lastmod جلو می‌رود
      for (const st of ["archived", "published"]) { const cur = (await call("GET", `/api/panel/products/${selfC.slug}`, { cookie: admin })).json().product; const r = await call("POST", `/api/panel/products/${selfC.slug}/status`, { cookie: admin, body: { status: st, version: cur.version } }); expect(r.statusCode, r.body).toBe(200); }
      const after = (await call("GET", "/api/site/sitemap-entries")).json().entries.find((e: any) => e.path === `/p/${selfC.slug}`).lastmod; expect(Date.parse(after)).toBeGreaterThan(Date.parse(lm(selfC.slug)));
      // فروشنده: فعال و دارای محصول پذیرفته‌شده؛ تعلیق ⇒ خارج
      expect(paths).toContain("/s/arman"); await db.pool.query("UPDATE sellers_sellers SET status = 'suspended' WHERE slug = 'arman'");
      try { const sus = (await call("GET", "/api/site/sitemap-entries")).json().entries.map((e: any) => e.path); expect(sus).not.toContain("/s/arman"); expect(sus).not.toContain(`/p/${selfC.slug}`); }
      finally { await db.pool.query("UPDATE sellers_sellers SET status = 'active' WHERE slug = 'arman'"); }
      // تطبیق: loc های XML = فهرست API = خروجی نقشهٔ وب
      const ent = (await call("GET", "/api/site/sitemap-entries")).json().entries as { path: string; kind: any; lastmod: string | null }[];
      const xml = (await call("GET", "/api/seo/sitemap.xml")).body; const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      const web = toMetadata(ent, (p) => ORIGIN + p).map((u) => u.url);
      expect(locs).toEqual(ent.map((e) => ORIGIN + e.path)); expect(web).toEqual(locs);
      expect(new Set(locs).size).toBe(locs.length);
      for (const m of [...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)]) expect(Date.parse(m[1]!)).toBeLessThanOrEqual(Date.now());
      // بسته‌بودن از پنل ⇒ هر دو خروجی خالی
      const c1_ = (await call("GET", "/api/admin/site-config/seo", { cookie: admin })).json(); await call("PUT", "/api/admin/site-config/seo", { cookie: admin, body: { expectedVersion: c1_.version, value: { ...c1_.value, indexing: "closed" } } });
      expect((await call("GET", "/api/site/sitemap-entries")).json()).toEqual({ open: false, entries: [] }); expect((await call("GET", "/api/seo/sitemap.xml")).statusCode).toBe(404);
      await call("PUT", "/api/admin/site-config/seo", { cookie: admin, body: { expectedVersion: c1_.version + 1, value: { ...c1_.value, indexing: "inherit" } } });
    } finally { delete process.env.NEXT_PUBLIC_ALLOW_INDEX; }
  });
});

describe("پیام مشتری و فروشنده: مالکیت، تکرار، صفحه‌بندی", () => {
  it("دو مشتری و دو فروشنده: هر طرف فقط گفتگوی خودش را می‌بیند؛ ارسال/پاسخ تکراری پیام تکراری نمی‌سازد", async () => {
    const key = "11111111-1111-4111-8111-111111111111";
    const a = (await call("POST", "/api/messages", { cookie: c1, body: { seller: "arman", subject: "پرسش مالکیت یک", body: "سلام، موجود است؟", clientKey: key } })); expect(a.statusCode, a.body).toBe(201);
    const a2 = (await call("POST", "/api/messages", { cookie: c1, body: { seller: "arman", subject: "پرسش مالکیت یک", body: "سلام، موجود است؟", clientKey: key } })).json(); expect(a2).toMatchObject({ id: a.json().id, replayed: true });
    const a3 = (await call("POST", "/api/messages", { cookie: c1, body: { seller: "arman", subject: "پرسش مالکیت یک", body: "سلام، موجود است؟" } })).json(); expect(a3.id).toBe(a.json().id); // بدون کلید: همان متن در ۶۰ ثانیه
    const b = (await call("POST", "/api/messages", { cookie: c2, body: { seller: "choob", subject: "پرسش مالکیت دو", body: "قیمت نهایی؟" } })).json();
    expect(Number((await sql("SELECT COUNT(*) n FROM msg_conversations WHERE subject IN ('پرسش مالکیت یک','پرسش مالکیت دو')"))[0].n)).toBe(2);
    expect((await call("GET", `/api/messages/${a.json().id}`, { cookie: c2 })).statusCode).toBe(404); expect((await call("GET", `/api/messages/${a.json().id}`, { cookie: choob })).statusCode).toBe(404); expect((await call("GET", `/api/messages/${b.id}`, { cookie: arman })).statusCode).toBe(404);
    expect((await call("POST", `/api/messages/${a.json().id}/reply`, { cookie: c2, body: { body: "نفوذ" } })).statusCode).toBe(404);
    expect((await call("GET", "/api/messages", { cookie: c1 })).json().conversations.map((x: any) => x.subject)).not.toContain("پرسش مالکیت دو");
    const rk = "22222222-2222-4222-8222-222222222222";
    const r1 = (await call("POST", `/api/messages/${a.json().id}/reply`, { cookie: arman, body: { body: "بله موجود است", clientKey: rk } })).json(); const r2 = (await call("POST", `/api/messages/${a.json().id}/reply`, { cookie: arman, body: { body: "بله موجود است", clientKey: rk } })).json();
    expect(r2).toMatchObject({ id: r1.id, replayed: true }); expect(Number((await sql("SELECT COUNT(*) n FROM msg_messages WHERE conversation_id = $1", [a.json().id]))[0].n)).toBe(2);
    expect((await call("GET", "/api/messages/unread", { cookie: c1 })).json().customer).toBeGreaterThanOrEqual(1);
    expect((await call("POST", "/api/messages", { cookie: c1, body: { seller: "arman", subject: "x", body: "y" } })).statusCode).toBe(400); // اعتبارسنجی سروری
    expect((await call("POST", "/api/messages", { body: { seller: "arman", subject: "بدون ورود", body: "سلام" } })).statusCode).toBe(401);
  });
  it("صفحه‌بندی رشتهٔ پیام: صفحهٔ آخر + قدیمی‌تر؛ فهرست گفتگوها صفحه‌بندی", async () => {
    const id = (await call("POST", "/api/messages", { cookie: c1, body: { seller: "choob", subject: "رشتهٔ طولانی", body: "پیام 0" } })).json().id as string;
    for (let i = 1; i <= 6; i++) { await db.pool.query("INSERT INTO msg_messages(id, conversation_id, sender_id, sender_side, body, created_at) SELECT UUID(), $1, customer_id, 'customer', $2, TIMESTAMPADD(SECOND, $3, CURRENT_TIMESTAMP(6)) FROM msg_conversations WHERE id = $1", [id, "پیام " + i, i]); }
    const p1 = (await call("GET", `/api/messages/${id}?limit=4`, { cookie: c1 })).json(); expect(p1.messages.map((m: any) => m.body)).toEqual(["پیام 3", "پیام 4", "پیام 5", "پیام 6"]); expect(p1.hasMore).toBe(true);
    const p2 = (await call("GET", `/api/messages/${id}?limit=4&before=${p1.nextBefore}`, { cookie: c1 })).json(); expect(p2.messages.map((m: any) => m.body)).toEqual(["پیام 0", "پیام 1", "پیام 2"]); expect(p2.hasMore).toBe(false);
    expect((await call("GET", `/api/messages/${id}?before=00000000-0000-4000-8000-000000000000`, { cookie: c1 })).statusCode).toBe(400);
    for (let i = 0; i < 22; i++) await db.pool.query("INSERT INTO msg_conversations(id, seller_id, customer_id, subject) SELECT UUID(), seller_id, customer_id, $2 FROM msg_conversations WHERE id = $1", [id, "گفتگو " + i]);
    const l1 = (await call("GET", "/api/messages?page=1", { cookie: c1 })).json(); expect(l1.conversations).toHaveLength(20); expect(l1.hasMore).toBe(true); expect((await call("GET", "/api/messages?page=2", { cookie: c1 })).json().conversations.length).toBeGreaterThan(0);
  });
});

describe("اشتراک (sandbox)", () => {
  const DAY = 86_400_000;
  it("طرح پیشنهادی بدون تأیید قابل استفاده نیست؛ شروع، صورتحساب، پرداخت sandbox، لغو و تکرار", async () => {
    const pl = await call("POST", "/api/admin/subscription/plans", { cookie: admin, body: { code: "basic-30", title: "پایه", priceRial: "5000000", periodDays: 30, features: "ثبت محصول نامحدود" } }); expect(pl.statusCode, pl.body).toBe(201); const planId = pl.json().id;
    expect((await call("POST", "/api/admin/subscription/plans", { cookie: admin, body: { code: "basic-30", title: "تکراری", priceRial: "1", periodDays: 30 } })).statusCode).toBe(409);
    expect((await call("POST", "/api/admin/subscription/plans", { cookie: arman, body: { code: "x1", title: "نفوذ", priceRial: "1", periodDays: 30 } })).statusCode).toBe(403);
    const a = await sid("arman"), own = await sid("own");
    expect((await call("POST", `/api/admin/sellers/${a}/subscription`, { cookie: admin, body: { planCode: "basic-30" } })).statusCode).toBe(409); // هنوز پیشنهادی
    expect((await call("POST", `/api/admin/subscription/plans/${planId}/status`, { cookie: admin, body: { status: "active" } })).statusCode).toBe(409); // بدون confirm
    expect((await call("POST", `/api/admin/subscription/plans/${planId}/status`, { cookie: admin, body: { status: "active", confirm: true } })).statusCode).toBe(200);
    expect((await call("POST", `/api/admin/sellers/${own}/subscription`, { cookie: admin, body: { planCode: "basic-30" } })).statusCode).toBe(409);
    const before = (await sql("SELECT subscription_state, commission_bp FROM sellers_sellers WHERE id = $1", [a]))[0];
    const st = await call("POST", `/api/admin/sellers/${a}/subscription`, { cookie: admin, body: { planCode: "basic-30" } }); expect(st.statusCode, st.body).toBe(201);
    expect(st.json()).toMatchObject({ sandbox: true, salesEnabled: false }); expect(st.json().invoices).toHaveLength(1); expect(st.json().invoices[0]).toMatchObject({ status: "open", amountRial: "5000000", sandbox: true });
    expect((await call("POST", `/api/admin/sellers/${a}/subscription`, { cookie: admin, body: { planCode: "basic-30" } })).statusCode).toBe(409); // یک اشتراک فعال
    expect((await sql("SELECT subscription_state, commission_bp FROM sellers_sellers WHERE id = $1", [a]))[0]).toEqual(before); // مستقل از کمیسیون و وضعیت فعلی
    // فروشنده فقط اشتراک خودش را می‌بیند
    expect((await call("GET", `/api/seller/${a}/subscription`, { cookie: arman })).statusCode).toBe(200);
    expect((await call("GET", `/api/seller/${a}/subscription`, { cookie: choob })).statusCode).toBe(403);
    const inv = st.json().invoices[0].id; expect((await call("POST", `/api/admin/subscription/invoices/${inv}/sandbox-pay`, { cookie: arman })).statusCode).toBe(403);
    expect((await call("POST", `/api/admin/subscription/invoices/${inv}/sandbox-pay`, { cookie: admin })).json()).toMatchObject({ status: "paid", replayed: false });
    expect((await call("POST", `/api/admin/subscription/invoices/${inv}/sandbox-pay`, { cookie: admin })).json()).toMatchObject({ status: "paid", replayed: true });
    const ledger0 = Number((await sql("SELECT COUNT(*) n FROM fin_txns"))[0].n); expect(ledger0).toBe(0); // هیچ سند مالی واقعی ساخته نشد
    // لغو (تکرار بی‌اثر): تا پایان دوره فعال و تمدید خودکار خاموش
    const c1r = (await call("POST", `/api/seller/${a}/subscription/cancel`, { cookie: arman })).json(); expect(c1r.subscription).toMatchObject({ status: "active", autoRenew: false });
    const when = c1r.subscription.cancelledAt; expect((await call("POST", `/api/seller/${a}/subscription/cancel`, { cookie: arman })).json().subscription.cancelledAt).toBe(when);
    // سررسید: لغوشده → cancelled؛ فاکتور جدید ساخته نمی‌شود؛ سابقه می‌ماند
    const r = await renewDue(db.pool, new Date(Date.now() + 31 * DAY)); expect(r).toEqual({ renewed: 0, expired: 0, cancelled: 1 });
    expect((await call("GET", `/api/seller/${a}/subscription`, { cookie: arman })).json()).toMatchObject({ subscription: { status: "cancelled" } });
    expect(Number((await sql("SELECT COUNT(*) n FROM sub_invoices WHERE seller_id = $1", [a]))[0].n)).toBe(1);
    expect(await renewDue(db.pool, new Date(Date.now() + 31 * DAY))).toEqual({ renewed: 0, expired: 0, cancelled: 0 });
  });
  it("تمدید فقط با صورتحساب پرداخت‌شده و فقط یک‌بار؛ بدون پرداخت منقضی و صورتحساب باطل", async () => {
    const choobId = await sid("choob"), avangId = await sid("avang");
    for (const s of [choobId, avangId]) expect((await call("POST", `/api/admin/sellers/${s}/subscription`, { cookie: admin, body: { planCode: "basic-30" } })).statusCode).toBe(201);
    const invOf = async (s: string) => (await sql("SELECT id FROM sub_invoices WHERE seller_id = $1 ORDER BY period_start LIMIT 1", [s]))[0].id as string;
    await call("POST", `/api/admin/subscription/invoices/${await invOf(choobId)}/sandbox-pay`, { cookie: admin });
    const t = new Date(Date.now() + 31 * DAY);
    const [x, y] = await Promise.all([renewDue(db.pool, t), renewDue(db.pool, t)]); // اجرای هم‌زمان
    expect(x.renewed + y.renewed).toBe(1); expect(x.expired + y.expired).toBe(1);
    expect(Number((await sql("SELECT COUNT(*) n FROM sub_invoices WHERE seller_id = $1", [choobId]))[0].n)).toBe(2);
    expect(Number((await sql("SELECT COUNT(*) n FROM sub_invoices WHERE seller_id = $1 AND status = 'open'", [choobId]))[0].n)).toBe(1);
    expect((await sql("SELECT status FROM sub_subscriptions WHERE seller_id = $1", [avangId]))[0].status).toBe("expired");
    expect((await sql("SELECT status FROM sub_invoices WHERE seller_id = $1", [avangId]))[0].status).toBe("void");
    expect(await renewDue(db.pool, t)).toEqual({ renewed: 0, expired: 0, cancelled: 0 });
  });
  it("snapshot قیمت/دوره/شرایط، اجرای دیرهنگام، تکراری و job زمان‌بندی‌شدهٔ محافظت‌شده", async () => {
    const own = await sid("own"); const a = await sid("arman");
    // اشتراک فعلی arman را کنار بگذار: لغو و سررسید، سپس اشتراک تازه
    await db.pool.query("UPDATE sub_subscriptions SET status = 'cancelled' WHERE seller_id = $1", [a]);
    const st = await call("POST", `/api/admin/sellers/${a}/subscription`, { cookie: admin, body: { planCode: "basic-30" } }); expect(st.statusCode, st.body).toBe(201);
    const snap = st.json().subscription.plan; expect(snap).toMatchObject({ priceRial: "5000000", periodDays: 30 });
    await db.pool.query("UPDATE sub_plans SET price_rial = 9000000, period_days = 10, features = 'تغییر بعدی' WHERE code = 'basic-30'"); // تغییر طرح بعد از شروع
    const inv = st.json().invoices[0].id as string; await call("POST", `/api/admin/subscription/invoices/${inv}/sandbox-pay`, { cookie: admin });
    const late = new Date(Date.now() + 100 * DAY); // اجرای خیلی دیرهنگام
    expect(await renewDue(db.pool, late)).toMatchObject({ renewed: 1 });
    const sid2 = st.json().subscription.id as string; const invs = await sql("SELECT amount_rial, period_start, period_end FROM sub_invoices WHERE subscription_id = $1 ORDER BY period_start", [sid2]);
    expect(invs).toHaveLength(2); expect(String(invs[1].amount_rial)).toBe("5000000"); // قیمت snapshot، نه طرح جدید
    expect(new Date(invs[1].period_start).getTime()).toBe(new Date(invs[0].period_end).getTime()); expect(new Date(invs[1].period_end).getTime() - new Date(invs[1].period_start).getTime()).toBe(30 * DAY); // دورهٔ پیوسته و ۳۰ روزه
    expect(await renewDue(db.pool, late)).toMatchObject({ renewed: 0, expired: 1 }); // دورهٔ بعد هنوز پرداخت‌نشده و سررسیدشده ⇒ انقضا؛ صورتحساب تکراری نیست
    expect(Number((await sql("SELECT COUNT(*) n FROM sub_invoices WHERE subscription_id = $1", [sid2]))[0].n)).toBe(2);
    const sub = (await call("GET", `/api/seller/${a}/subscription`, { cookie: arman })).json().subscription; expect(sub.plan.terms).toBe("ثبت محصول نامحدود");
    // فروشگاه خود پلتفرم معاف است حتی اگر ردیف اشتراک دستی ساخته شود
    expect((await call("POST", `/api/admin/sellers/${own}/subscription`, { cookie: admin, body: { planCode: "basic-30" } })).statusCode).toBe(409);
    // job محافظت‌شده
    expect((await call("GET", "/api/internal/jobs/expire-orders")).statusCode).toBe(401);
    const job = await app.inject({ method: "GET", url: "/api/internal/jobs/expire-orders", headers: { authorization: "Bearer cron-test-secret" } }); expect(job.statusCode).toBe(200); expect(job.json().subscriptions).toMatchObject({ renewed: 0 });
  });
  it("فروش واقعی هنوز غیرقابل‌فعال‌سازی است", async () => {
    const r = await call("PUT", "/api/admin/settings/subscription_sales_enabled", { cookie: admin, body: { expectedVersion: 0, value: "on", confirm: true } });
    expect(r.statusCode).toBe(409); expect(r.json().error.code).toBe("infrastructure_missing");
  });
});
