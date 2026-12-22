import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
import { renewDue } from "../src/platform/subscriptions.js";
import { buildServer } from "../src/api/server.js";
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
  it("فروش واقعی هنوز غیرقابل‌فعال‌سازی است", async () => {
    const r = await call("PUT", "/api/admin/settings/subscription_sales_enabled", { cookie: admin, body: { expectedVersion: 0, value: "on", confirm: true } });
    expect(r.statusCode).toBe(409); expect(r.json().error.code).toBe("infrastructure_missing");
  });
});
