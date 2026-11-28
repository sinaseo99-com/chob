import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
import { buildServer } from "../src/api/server.js";
import { seedDev, seedCatalog, SEED_MOBILES as M } from "../src/dev/seed.js";
import * as stock from "../src/inventory/stock.js";
import { tx } from "../src/db/pool.js";

const ORIGIN = "http://127.0.0.1:3000";
let db: Awaited<ReturnType<typeof freshDb>>;
let app: ReturnType<typeof buildServer>;
type R = { statusCode: number; json(): any; body: string };
const call = (a: typeof app, method: "GET" | "POST" | "PATCH" | "PUT", url: string, o: { body?: unknown; cookie?: string } = {}): Promise<R> =>
  a.inject({ method, url, payload: o.body as object | undefined, headers: { origin: ORIGIN, ...(o.cookie ? { cookie: o.cookie } : {}) } }) as unknown as Promise<R>;
async function login(mobile: string) {
  await call(app, "POST", "/api/auth/otp/request", { body: { mobile } });
  const r = await app.inject({ method: "POST", url: "/api/auth/otp/verify", payload: { mobile, code: "12345" }, headers: { origin: ORIGIN } });
  expect(r.statusCode).toBe(200); return String(r.headers["set-cookie"]).split(";")[0]!;
}
let admin = "", arman = "", choob = "", c1 = "";
const base = (o: Record<string, unknown> = {}) => ({ title: "محصول آزمایشی تازه", category: "sofa", price: "120000000", sku: "T-" + Math.random().toString(36).slice(2, 8).toUpperCase(), onHand: 5, material: "چوب راش", width: 100, height: 70, depth: 50, status: "draft", ...o });
const pub = async () => (await call(app, "GET", "/api/catalog")).json();
const n = async (sql: string, p: unknown[] = []) => Number((await db.pool.query<{ n: bigint }>(sql, p)).rows[0]!.n);

beforeAll(async () => {
  db = await freshDb("catalog"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
  app = buildServer(db.url, { env: { APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "500", OTP_MAX_PER_IP: "5000", AUTH_SECRET: "c".repeat(40) } });
  [admin, arman, choob, c1] = [await login(M.admin), await login(M.armanOwner), await login(M.choobOwner), await login(M.customer1)];
});
afterAll(async () => { await app.close(); await db.drop(); });

describe("کاتالوگ عمومی", () => {
  it("فقط منتشرشدهٔ فروشندهٔ فعال؛ بدون وضعیت/نسخه/شناسهٔ داخلی؛ قیمت رشتهٔ ریالی", async () => {
    const c = await pub();
    expect(c.products.length).toBe(10); // ۱۲ نمونه − یک pending − یک draft
    expect(c.products.find((p: { id: string }) => p.id === "bed-vonis")).toBeUndefined();
    expect(c.products.find((p: { id: string }) => p.id === "table-leno")).toBeUndefined();
    const nava = c.products.find((p: { id: string }) => p.id === "sofa-nava");
    expect(nava).toMatchObject({ price: "489000000", stock: 6, seller: "arman", category: "sofa", sku: "KH-101" });
    for (const k of ["status", "version", "uuid", "seoKeyword"]) expect(nava[k]).toBeUndefined();
    expect(c.sellers.map((s: { id: string }) => s.id).sort()).toEqual(["arman", "avang", "choob", "own"]);
  });
  it("seedCatalog دوباره بی‌اثر است و موجودی هر تنوع یک ردیف دارد", async () => {
    await seedCatalog(db.pool);
    expect(await n("SELECT COUNT(*) AS n FROM catalog_products")).toBe(12);
    expect(await n("SELECT COUNT(*) AS n FROM inventory_stock")).toBe(12);
  });
  it("آمادگی انتشار: محصول نمونهٔ منتشرشده مانع است", async () => {
    const r = (await call(app, "GET", "/ops/launch-readiness")).json();
    expect(r.ready).toBe(false); expect(r.blockers.some((b: { key: string }) => b.key === "catalog.sample_products")).toBe(true);
  });
});

describe("چرخهٔ محصول: ایجاد، بازبینی، انتشار، ویرایش، ماندگاری", () => {
  it("فروشنده می‌سازد (انتشارِ مستقیم → در انتظار)، عمومی دیده نمی‌شود؛ مدیر منتشر می‌کند؛ ویرایش قیمت/موجودی پس از راه‌اندازی مجدد حفظ می‌شود", async () => {
    const mk = await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ title: "میز کنسول تازه", status: "published", price: "۲۵۰۰۰۰۰۰۰", sku: "ARM-NEW-1", onHand: 7, seoSlug: undefined, slug: "console-taze" }) });
    expect(mk.statusCode, mk.body).toBe(201);
    const p = mk.json().product; expect(p).toMatchObject({ id: "console-taze", seller: "arman", status: "pending", price: "250000000", stock: 7, sku: "ARM-NEW-1", version: 1 });
    expect((await pub()).products.some((x: { id: string }) => x.id === "console-taze")).toBe(false);
    // فروشنده نمی‌تواند خودش منتشر کند
    const tryPub = await call(app, "POST", "/api/panel/products/console-taze/status", { cookie: arman, body: { status: "published", version: 1 } });
    expect(tryPub.json().product.status).toBe("pending");
    // مدیر منتشر می‌کند
    const v = tryPub.json().product.version;
    const pubd = await call(app, "POST", "/api/panel/products/console-taze/status", { cookie: admin, body: { status: "published", version: v } });
    expect(pubd.statusCode).toBe(200); expect(pubd.json().product.status).toBe("published");
    const shown = (await pub()).products.find((x: { id: string }) => x.id === "console-taze"); expect(shown).toMatchObject({ price: "250000000", stock: 7, title: "میز کنسول تازه" });
    // فروشنده محصول منتشرشدهٔ خودش را ویرایش می‌کند: منتشرشده می‌ماند
    const cur = pubd.json().product;
    const ed = await call(app, "PATCH", "/api/panel/products/console-taze", { cookie: arman, body: base({ title: "میز کنسول تازه", status: "published", price: "260000000", sku: "ARM-NEW-1", onHand: 4, seenOnHand: 7, version: cur.version }) });
    expect(ed.statusCode, ed.body).toBe(200); expect(ed.json().product).toMatchObject({ status: "published", price: "260000000", stock: 4, version: cur.version + 1 });
    // «راه‌اندازی مجدد»: نمونهٔ API تازه روی همان دیتابیس همان را می‌بیند
    const app2 = buildServer(db.url, { env: { APP_ENV: "test", AUTH_SECRET: "c".repeat(40) } });
    try { const again = (await call(app2, "GET", "/api/catalog")).json().products.find((x: { id: string }) => x.id === "console-taze"); expect(again).toMatchObject({ price: "260000000", stock: 4 }); } finally { await app2.close(); }
    // مدیر بایگانی می‌کند → از فروشگاه می‌رود، در پنل می‌ماند
    await call(app, "POST", "/api/panel/products/console-taze/status", { cookie: admin, body: { status: "archived", version: ed.json().product.version } });
    expect((await pub()).products.some((x: { id: string }) => x.id === "console-taze")).toBe(false);
    expect((await call(app, "GET", "/api/panel/products/console-taze", { cookie: arman })).json().product.status).toBe("archived");
  });
  it("مدیر برای هر فروشنده می‌سازد (seller اجباری) و فروشگاه خودمان هم", async () => {
    expect((await call(app, "POST", "/api/panel/products", { cookie: admin, body: base() })).statusCode).toBe(400);
    const r = await call(app, "POST", "/api/panel/products", { cookie: admin, body: base({ seller: "own", status: "published", slug: "own-new" }) });
    expect(r.statusCode).toBe(201); expect(r.json().product).toMatchObject({ seller: "own", status: "published" });
    expect((await pub()).products.some((x: { id: string }) => x.id === "own-new")).toBe(true);
  });
  it("تنوع‌ها: افزودن، قیمت اختصاصی، حذف=غیرفعال؛ قیمت و موجودی عمومی از تنوع‌های فعال", async () => {
    const mk = await call(app, "POST", "/api/panel/products", { cookie: admin, body: base({ seller: "choob", status: "published", slug: "var-prod", price: "100000000", sku: "V-0", onHand: 2, variants: [{ name: "بزرگ", sku: "V-1", price: "90000000", onHand: 3 }, { name: "کوچک", sku: "V-2", onHand: 1 }] }) });
    expect(mk.statusCode, mk.body).toBe(201); let p = mk.json().product;
    expect(p.variants.length).toBe(3);
    let s = (await pub()).products.find((x: { id: string }) => x.id === "var-prod"); expect(s).toMatchObject({ price: "90000000", stock: 6 });
    // حذف تنوع «بزرگ» از فرم → غیرفعال؛ قیمت پایه می‌شود
    const keep = p.variants.find((v: { sku: string }) => v.sku === "V-2");
    const ed = await call(app, "PATCH", "/api/panel/products/var-prod", { cookie: admin, body: base({ status: "published", price: "100000000", sku: "V-0", onHand: 2, seenOnHand: 2, version: p.version, variants: [{ id: keep.id, name: "کوچک", sku: "V-2", onHand: 1, seenOnHand: 1 }] }) });
    expect(ed.statusCode, ed.body).toBe(200); p = ed.json().product;
    expect(p.variants.find((v: { sku: string }) => v.sku === "V-1").status).toBe("disabled");
    s = (await pub()).products.find((x: { id: string }) => x.id === "var-prod"); expect(s).toMatchObject({ price: "100000000", stock: 3 });
    expect(s.variants.length).toBe(2);
    // شناسهٔ تنوع محصول دیگر → ۴۰۴ و چیزی تغییر نمی‌کند
    const other = (await call(app, "GET", "/api/panel/products/sofa-nava", { cookie: admin })).json().product.variants[0];
    const bad = await call(app, "PATCH", "/api/panel/products/var-prod", { cookie: admin, body: base({ status: "published", price: "100000000", sku: "V-0", onHand: 2, seenOnHand: 2, version: p.version, variants: [{ id: other.id, name: "x", sku: "V-X", onHand: 1, seenOnHand: 1 }] }) });
    expect(bad.statusCode).toBe(404);
  });
});

describe("کنترل دسترسی و مالکیت", () => {
  it("بی‌ورود ۴۰۱؛ مشتری ۴۰۳؛ فروشنده فقط محصولات خودش را می‌بیند", async () => {
    expect((await call(app, "GET", "/api/panel/bootstrap")).statusCode).toBe(401);
    expect((await call(app, "GET", "/api/panel/bootstrap", { cookie: c1 })).statusCode).toBe(403);
    expect((await call(app, "POST", "/api/panel/products", { cookie: c1, body: base() })).statusCode).toBe(403);
    const a = (await call(app, "GET", "/api/panel/bootstrap", { cookie: arman })).json(); expect(a.scope).toBe("seller"); expect(a.mySeller).toBe("arman");
    expect(a.products.length).toBeGreaterThan(0); expect(a.products.every((p: { seller: string }) => p.seller === "arman")).toBe(true);
    const c = (await call(app, "GET", "/api/panel/bootstrap", { cookie: choob })).json(); expect(c.products.every((p: { seller: string }) => p.seller === "choob")).toBe(true);
    const ad = (await call(app, "GET", "/api/panel/bootstrap", { cookie: admin })).json(); expect(ad.scope).toBe("admin"); expect(new Set(ad.products.map((p: { seller: string }) => p.seller)).size).toBe(4);
  });
  it("فروشنده ۱ با تغییر شناسه/نامک: خواندن، ویرایش، وضعیت، موجودی و ساخت برای فروشنده ۲ = ۴۰۴ یکسان با ناموجود", async () => {
    const foreign = "table-gardo", ghost = "no-such-product";
    const before = (await db.pool.query("SELECT title, price_rial, status, version FROM catalog_products WHERE slug = $1", [foreign])).rows[0];
    const own = (await call(app, "GET", "/api/panel/products/table-gardo", { cookie: admin })).json().product;
    const body = base({ price: "1000", version: own.version });
    const pairs: [R, R][] = [
      [await call(app, "GET", `/api/panel/products/${foreign}`, { cookie: arman }), await call(app, "GET", `/api/panel/products/${ghost}`, { cookie: arman })],
      [await call(app, "PATCH", `/api/panel/products/${foreign}`, { cookie: arman, body }), await call(app, "PATCH", `/api/panel/products/${ghost}`, { cookie: arman, body })],
      [await call(app, "POST", `/api/panel/products/${foreign}/status`, { cookie: arman, body: { status: "archived", version: own.version } }), await call(app, "POST", `/api/panel/products/${ghost}/status`, { cookie: arman, body: { status: "archived", version: 1 } })],
      [await call(app, "POST", `/api/panel/products/${foreign}/stock`, { cookie: arman, body: { sku: "KH-103", delta: -3 } }), await call(app, "POST", `/api/panel/products/${ghost}/stock`, { cookie: arman, body: { sku: "KH-103", delta: -3 } })],
      [await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ seller: "choob", title: "INTRUDER محصول" }) }), await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ seller: "no-such-seller" }) })],
    ];
    for (const [f, g] of pairs) { expect(f.statusCode).toBe(404); expect(f.body).toBe(g.body); }
    expect((await db.pool.query("SELECT title, price_rial, status, version FROM catalog_products WHERE slug = $1", [foreign])).rows[0]).toEqual(before);
    expect(await n("SELECT COUNT(*) AS n FROM catalog_products WHERE title = 'INTRUDER محصول'")).toBe(0);
  });
  it("تغییر فروشنده یا نامک یک محصول موجود ممنوع است؛ مالکیت از بدنه تزریق نمی‌شود", async () => {
    const p = (await call(app, "GET", "/api/panel/products/sofa-nava", { cookie: arman })).json().product;
    const mv = await call(app, "PATCH", "/api/panel/products/sofa-nava", { cookie: admin, body: base({ seller: "choob", sku: "KH-101", version: p.version }) });
    expect(mv.statusCode).toBe(400); expect(mv.json().error.code).toBe("seller_immutable");
    const sl = await call(app, "PATCH", "/api/panel/products/sofa-nava", { cookie: admin, body: base({ slug: "other", sku: "KH-101", version: p.version }) });
    expect(sl.json().error.code).toBe("slug_immutable");
    const inj = await call(app, "POST", "/api/panel/products", { cookie: arman, body: { ...base(), seller_id: "x", sellerId: "y" } });
    expect(inj.statusCode).toBe(400);
  });
  it("هر تغییر در لاگ ممیزی ثبت می‌شود", async () => {
    expect(await n("SELECT COUNT(*) AS n FROM ops_audit_log WHERE action IN ('catalog.product_created','catalog.product_updated','catalog.product_status')")).toBeGreaterThan(3);
  });
});

describe("اعتبارسنجی ورودی (سرور مرجع است)", () => {
  it("قیمت فقط ریال صحیح مثبت؛ ارقام فارسی نرمال می‌شوند", async () => {
    for (const price of ["-5", "12.5", "1e9", "abc", "1000000000000000000", "00123"]) expect((await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ price }) })).statusCode, price).toBe(400);
    for (const price of [100, 1.5, "-5", "1e5"]) expect((await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ price }) })).statusCode).toBe(400);
    for (const price of ["0", "", " "]) expect((await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ price }) })).statusCode, "draft " + price).toBe(201); // پیش‌نویس بدون قیمت
    expect((await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ price: "0", status: "published" }) })).statusCode).toBe(422);
    const ok = await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ price: "۱۲۳۴۵۶۷۸۹" }) }); expect(ok.statusCode).toBe(201); expect(ok.json().product.price).toBe("123456789");
  });
  it("فیلدهای نامعتبر: عنوان کوتاه، SKU، موجودی، ابعاد، تصویر dataURL، دسته، اضافه", async () => {
    const bad: Record<string, unknown>[] = [{ title: "ab" }, { sku: "bad sku!" }, { onHand: -1 }, { onHand: 1.5 }, { onHand: 1000001 }, { width: -3 }, { image: "data:image/png;base64,AAAA" }, { image: "../etc/passwd" }, { category: "no-cat" }, { status: "live" }, { slug: "Bad Slug" }, { extra: 1 }, { variants: [{ name: "x", sku: "A", stock: 1, price: "0" }] }];
    for (const b of bad) { const r = await call(app, "POST", "/api/panel/products", { cookie: arman, body: base(b) }); expect(r.statusCode, JSON.stringify(b)).toBe(400); expect(r.body).not.toMatch(/at |\.ts|sql/i); }
  });
  it("SKU در محدودهٔ فروشنده یکتاست (در فروشندگان مختلف مجاز)", async () => {
    const a = await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ sku: "DUP-1" }) }); expect(a.statusCode).toBe(201);
    const same = await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ sku: "DUP-1" }) }); expect(same.statusCode).toBe(409); expect(same.json().error.field).toBe("sku");
    const inReq = await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ sku: "DUP-2", variants: [{ name: "a", sku: "DUP-2", onHand: 1 }] }) }); expect(inReq.statusCode).toBe(409);
    const other = await call(app, "POST", "/api/panel/products", { cookie: choob, body: base({ sku: "DUP-1" }) }); expect(other.statusCode).toBe(201);
  });
  it("شکست ساخت به‌صورت اتمی برگشت می‌خورد: نه محصول نیمه‌کاره، نه موجودی یتیم", async () => {
    const before = [await n("SELECT COUNT(*) AS n FROM catalog_products"), await n("SELECT COUNT(*) AS n FROM catalog_variants"), await n("SELECT COUNT(*) AS n FROM inventory_stock")];
    const r = await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ sku: "ATOM-1", variants: [{ name: "الف", sku: "KH-101", onHand: 1 }] }) }); // KH-101 قبلاً برای آرام هست
    expect(r.statusCode).toBe(409);
    expect([await n("SELECT COUNT(*) AS n FROM catalog_products"), await n("SELECT COUNT(*) AS n FROM catalog_variants"), await n("SELECT COUNT(*) AS n FROM inventory_stock")]).toEqual(before);
  });
});

describe("هم‌زمانی", () => {
  it("۱۰ ساخت هم‌زمان با یک کلید idempotency: فقط یک محصول", async () => {
    const body = base({ sku: "IDEM-1", idempotencyKey: "idem-key-0001", slug: "idem-prod" });
    const rs = await Promise.all(Array.from({ length: 10 }, () => call(app, "POST", "/api/panel/products", { cookie: arman, body })));
    expect(rs.every((r) => [200, 201].includes(r.statusCode)), rs.map((r) => r.statusCode + r.body).join("|")).toBe(true);
    expect(rs.filter((r) => r.statusCode === 201).length).toBe(1);
    expect(new Set(rs.map((r) => r.json().product.id)).size).toBe(1);
    expect(await n("SELECT COUNT(*) AS n FROM catalog_products WHERE slug = 'idem-prod'")).toBe(1);
    expect(await n("SELECT COUNT(*) AS n FROM inventory_stock s JOIN catalog_variants v ON v.id = s.variant_id WHERE v.sku = 'IDEM-1'")).toBe(1);
  });
  it("دو ویرایش هم‌زمان با یک نسخه: دقیقاً یکی موفق، دیگری ۴۰۹", async () => {
    const p = (await call(app, "GET", "/api/panel/products/sofa-ava", { cookie: arman })).json().product;
    const mk = (price: string) => call(app, "PATCH", "/api/panel/products/sofa-ava", { cookie: arman, body: base({ title: p.title, status: "published", price, sku: p.sku, onHand: p.baseOnHand, seenOnHand: p.baseOnHand, version: p.version }) });
    const rs = await Promise.all([mk("111000000"), mk("222000000"), mk("333000000"), mk("444000000")]);
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409, 409, 409]);
    const final = (await call(app, "GET", "/api/panel/products/sofa-ava", { cookie: arman })).json().product;
    expect(final.version).toBe(p.version + 1); expect(["111000000", "222000000", "333000000", "444000000"]).toContain(final.price);
  });
  it("۲۰ کاهش هم‌زمان یک‌تایی از موجودی ۱۰: دقیقاً ۱۰ موفق و موجودی صفر (منفی نمی‌شود)", async () => {
    const mk = await call(app, "POST", "/api/panel/products", { cookie: arman, body: base({ sku: "STK-1", onHand: 10, slug: "stock-prod", status: "draft" }) }); expect(mk.statusCode).toBe(201);
    const rs = await Promise.all(Array.from({ length: 20 }, () => call(app, "POST", "/api/panel/products/stock-prod/stock", { cookie: arman, body: { sku: "STK-1", delta: -1, reason: "فروش دستی" } })));
    expect(rs.filter((r) => r.statusCode === 200).length).toBe(10); expect(rs.filter((r) => r.statusCode === 409).length).toBe(10);
    const row = (await db.pool.query<{ on_hand: number }>("SELECT i.on_hand FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = 'STK-1'")).rows[0]!; expect(row.on_hand).toBe(0);
    expect(await n("SELECT COALESCE(SUM(delta),0) AS n FROM inventory_movements m JOIN catalog_variants v ON v.id = m.variant_id WHERE v.sku = 'STK-1'")).toBe(0); // اولیه ۱۰ + ده کاهش
  });
});

describe("هستهٔ موجودی: رزرو/آزادسازی/خروج و قیدها", () => {
  let vid = "";
  beforeAll(async () => {
    const mk = await call(app, "POST", "/api/panel/products", { cookie: choob, body: base({ sku: "RSV-1", onHand: 10, slug: "reserve-prod" }) });
    vid = mk.json().product.variants[0].id;
  });
  const q = () => db.pool;
  it("۳۰ رزرو هم‌زمان یک‌تایی روی ۱۰: دقیقاً ۱۰ موفق؛ رزرو هرگز از موجودی بیشتر نمی‌شود", async () => {
    const rs = await Promise.allSettled(Array.from({ length: 30 }, (_, i) => tx(db.pool, (c) => stock.reserve(c, vid, 1, { ref: "order:" + i }))));
    expect(rs.filter((r) => r.status === "fulfilled").length).toBe(10);
    const s = (await q().query<{ on_hand: number; reserved: number }>("SELECT on_hand, reserved FROM inventory_stock WHERE variant_id = $1", [vid])).rows[0]!; expect(s).toEqual({ on_hand: 10, reserved: 10 });
  });
  it("کاهش موجودی به کمتر از رزرو ۴۰۹ است؛ از طریق فرم محصول هم", async () => {
    const r = await call(app, "POST", "/api/panel/products/reserve-prod/stock", { cookie: choob, body: { sku: "RSV-1", delta: -1 } }); expect(r.statusCode).toBe(409);
    const p = (await call(app, "GET", "/api/panel/products/reserve-prod", { cookie: choob })).json().product;
    const ed = await call(app, "PATCH", "/api/panel/products/reserve-prod", { cookie: choob, body: base({ title: p.title, sku: "RSV-1", onHand: 5, seenOnHand: 10, version: p.version }) });
    expect(ed.statusCode).toBe(409); expect(ed.json().error.code).toBe("stock_conflict");
    expect(p.stock).toBe(0); // موجودی آزاد = موجود − رزرو
  });
  it("آزادسازی بیش از رزرو رد می‌شود؛ خروج قطعی هم موجود و هم رزرو را کم می‌کند؛ دفتر فقط‌افزودنی است", async () => {
    await expect(tx(db.pool, (c) => stock.release(c, vid, 11))).rejects.toThrow();
    await tx(db.pool, (c) => stock.release(c, vid, 4, { ref: "order:cancel" }));
    await tx(db.pool, (c) => stock.fulfil(c, vid, 3, { ref: "order:ship" }));
    expect((await q().query<{ on_hand: number; reserved: number }>("SELECT on_hand, reserved FROM inventory_stock WHERE variant_id = $1", [vid])).rows[0]).toEqual({ on_hand: 7, reserved: 3 });
    await expect(tx(db.pool, (c) => stock.fulfil(c, vid, 4))).rejects.toThrow();
    await expect(q().query("UPDATE inventory_movements SET delta = 0")).rejects.toThrow();
    await expect(q().query("DELETE FROM inventory_movements")).rejects.toThrow();
    // ledger: مجموع حرکت‌های adjust/initial/fulfil = on_hand؛ reserve+release+fulfil(رزرو) = reserved
    const onHand = await n("SELECT COALESCE(SUM(CASE WHEN kind IN ('initial','adjust','fulfil') THEN delta ELSE 0 END),0) AS n FROM inventory_movements WHERE variant_id = $1", [vid]);
    expect(onHand).toBe(7);
  });
  it("قیدهای پایگاه داده: منفی، رزرو بیش از موجودی، سقف", async () => {
    await expect(q().query("UPDATE inventory_stock SET on_hand = -1 WHERE variant_id = $1", [vid])).rejects.toThrow();
    await expect(q().query("UPDATE inventory_stock SET reserved = on_hand + 1 WHERE variant_id = $1", [vid])).rejects.toThrow();
    await expect(q().query("UPDATE inventory_stock SET on_hand = 1000001 WHERE variant_id = $1", [vid])).rejects.toThrow();
    await expect(q().query("UPDATE catalog_products SET price_rial = 0 WHERE slug = 'sofa-nava'")).rejects.toThrow();
    await expect(q().query("UPDATE catalog_products SET status = 'live' WHERE slug = 'sofa-nava'")).rejects.toThrow();
  });
});


describe("ذخیرهٔ فرم قدیمی و ذخیرهٔ بدون تغییر (موارد ۲، ۳ و ۵)", () => {
  type Dto = Record<string, any>;
  const get = async (slug: string, cookie = admin) => (await call(app, "GET", `/api/panel/products/${slug}`, { cookie })).json().product as Dto;
  /** همان کاری که فرم بدون تغییر می‌کند: مقادیر نمایش‌داده‌شده را عیناً برمی‌گرداند. */
  const echo = (p: Dto, over: Dto = {}) => ({ title: p.title, category: p.category, status: p.status, price: p.basePrice, sku: p.sku, onHand: p.baseOnHand, seenOnHand: p.baseOnHand, image: p.image, gallery: p.gallery, material: p.material, color: p.color, style: p.style, width: p.width, height: p.height, depth: p.depth, ready: p.ready, description: p.description, seoTitle: p.seoTitle, seoDescription: p.seoDescription, seoKeyword: p.seoKeyword, extra: p.extra, version: p.version,
    variants: p.variants.filter((v: Dto) => !v.isDefault && v.status === "active").map((v: Dto) => ({ id: v.id, name: v.name, sku: v.sku, price: v.price, onHand: v.onHand, seenOnHand: v.onHand })), ...over });
  const onHandOf = async (sku: string) => (await db.pool.query<{ on_hand: number }>("SELECT i.on_hand FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [sku])).rows[0]!.on_hand;

  it("فرم قدیمی (موجودی ۱۰) پس از تعدیل مستقل به ۸: ویرایش عنوان/قیمت موجودی را به ۱۰ برنمی‌گرداند", async () => {
    const mk = await call(app, "POST", "/api/panel/products", { cookie: admin, body: base({ seller: "choob", slug: "stale-form", sku: "STALE-1", onHand: 10, status: "published" }) }); expect(mk.statusCode, mk.body).toBe(201);
    const old = await get("stale-form"); // فرمی که با ۱۰ باز شده
    expect((await call(app, "POST", "/api/panel/products/stale-form/stock", { cookie: admin, body: { sku: "STALE-1", delta: -2, reason: "فروش حضوری" } })).statusCode).toBe(200);
    const ed = await call(app, "PATCH", "/api/panel/products/stale-form", { cookie: admin, body: echo(old, { title: "عنوان ویرایش‌شده از فرم قدیمی", price: "130000000", version: (await get("stale-form")).version }) });
    expect(ed.statusCode, ed.body).toBe(200);
    expect(await onHandOf("STALE-1")).toBe(8); // تغییر مستقل حفظ شد
    expect(ed.json().product).toMatchObject({ title: "عنوان ویرایش‌شده از فرم قدیمی", price: "130000000", baseOnHand: 8 });
  });
  it("فرم قدیمی که خودش موجودی را عوض می‌کند: ۴۰۹ و موجودی دست‌نخورده", async () => {
    const old = await get("stale-form"); // ۸
    await call(app, "POST", "/api/panel/products/stale-form/stock", { cookie: admin, body: { sku: "STALE-1", delta: -1 } }); // → ۷
    const ed = await call(app, "PATCH", "/api/panel/products/stale-form", { cookie: admin, body: echo(old, { onHand: 12, version: (await get("stale-form")).version }) });
    expect(ed.statusCode).toBe(409); expect(ed.json().error.code).toBe("stock_conflict");
    expect(await onHandOf("STALE-1")).toBe(7);
  });
  it("تعدیل هم‌زمان با ذخیرهٔ فرم: هر دو اثر یا ۴۰۹؛ هرگز بازنویسی بی‌صدا", async () => {
    const mk = await call(app, "POST", "/api/panel/products", { cookie: admin, body: base({ seller: "choob", slug: "race-form", sku: "RACE-1", onHand: 20 }) }); expect(mk.statusCode).toBe(201);
    const old = await get("race-form");
    const [a, b] = await Promise.all([
      call(app, "POST", "/api/panel/products/race-form/stock", { cookie: admin, body: { sku: "RACE-1", delta: -5 } }),
      call(app, "PATCH", "/api/panel/products/race-form", { cookie: admin, body: echo(old, { title: "عنوان هم‌زمان", onHand: 20 }) }),
    ]);
    expect(a.statusCode).toBe(200); expect([200, 409]).toContain(b.statusCode);
    expect(await onHandOf("RACE-1")).toBe(15); // کم‌شدن ۵ تایی هرگز گم نمی‌شود
  });
  it("فیلد seenOnHand برای ویرایش لازم است (نبودنش ۴۰۰)", async () => {
    const p = await get("stale-form"); const body = echo(p) as Dto; delete body.seenOnHand;
    const r = await call(app, "PATCH", "/api/panel/products/stale-form", { cookie: admin, body }); expect(r.statusCode).toBe(400);
  });
  it("onHand/reserved/available جدا هستند؛ ذخیرهٔ بدون تغییر با رزرو غیرصفر موجودی فیزیکی را کم نمی‌کند (محصول ساده)", async () => {
    const mk = await call(app, "POST", "/api/panel/products", { cookie: admin, body: base({ seller: "choob", slug: "res-simple", sku: "RS-1", onHand: 10, status: "published" }) }); expect(mk.statusCode).toBe(201);
    const vid = mk.json().product.variants[0].id;
    await tx(db.pool, (c) => stock.reserve(c, vid, 3, { ref: "order:t" }));
    const p = await get("res-simple");
    expect(p).toMatchObject({ baseOnHand: 10, baseReserved: 3, baseAvailable: 7, onHand: 10, reserved: 3, available: 7, stock: 7 });
    expect(p.variants[0]).toMatchObject({ onHand: 10, reserved: 3, available: 7 });
    const ed = await call(app, "PATCH", "/api/panel/products/res-simple", { cookie: admin, body: echo(p) }); expect(ed.statusCode, ed.body).toBe(200);
    expect(await onHandOf("RS-1")).toBe(10);
    expect((await db.pool.query("SELECT reserved FROM inventory_stock WHERE variant_id = $1", [vid])).rows[0].reserved).toBe(3);
  });
  it("ذخیرهٔ بدون تغییر با رزرو غیرصفر برای تنوع‌ها: موجودی فیزیکی همه حفظ می‌شود", async () => {
    const mk = await call(app, "POST", "/api/panel/products", { cookie: admin, body: base({ seller: "choob", slug: "res-var", sku: "RV-0", onHand: 4, status: "published", variants: [{ name: "الف", sku: "RV-1", onHand: 9 }, { name: "ب", sku: "RV-2", onHand: 6, price: "99000000" }] }) }); expect(mk.statusCode, mk.body).toBe(201);
    const vs = mk.json().product.variants as Dto[];
    await tx(db.pool, async (c) => { await stock.reserve(c, vs.find((v) => v.sku === "RV-1")!.id, 4, { ref: "order:1" }); await stock.reserve(c, vs.find((v) => v.sku === "RV-0")!.id, 1, { ref: "order:2" }); });
    const p = await get("res-var");
    expect(p).toMatchObject({ onHand: 19, reserved: 5, available: 14, baseOnHand: 4, baseReserved: 1, baseAvailable: 3 });
    const ed = await call(app, "PATCH", "/api/panel/products/res-var", { cookie: admin, body: echo(p) }); expect(ed.statusCode, ed.body).toBe(200);
    expect([await onHandOf("RV-0"), await onHandOf("RV-1"), await onHandOf("RV-2")]).toEqual([4, 9, 6]);
  });
  it("باز کردن محصول موجود و ذخیرهٔ بدون تغییر: گالری، سبک، تنوع‌ها و فیلدهای دیگر حفظ می‌شود", async () => {
    const mk = await call(app, "POST", "/api/panel/products", { cookie: admin, body: base({ seller: "choob", slug: "keep-all", sku: "KA-0", onHand: 3, status: "published", style: "classic", gallery: ["cream-sofa", "oak-table", "walnut-bed"], image: "cream-sofa", material: "چوب راش", color: "گردویی", width: 120, height: 75, depth: 60, ready: false, description: "توضیح کامل محصول", seoTitle: "عنوان سئو", seoDescription: "توضیح سئو", seoKeyword: "کلید", extra: { warranty: "24", excerpt: "خلاصه", noindex: true }, variants: [{ name: "الف", sku: "KA-1", onHand: 2, price: "90000000" }] }) });
    expect(mk.statusCode, mk.body).toBe(201);
    const before = await get("keep-all");
    expect(before).toMatchObject({ style: "classic", gallery: ["cream-sofa", "oak-table", "walnut-bed"] });
    const ed = await call(app, "PATCH", "/api/panel/products/keep-all", { cookie: admin, body: echo(before) }); expect(ed.statusCode, ed.body).toBe(200);
    const after = await get("keep-all");
    const strip = ({ version, updatedAt, ...r }: Dto) => r;
    expect(strip(after)).toEqual(strip(before));
    expect(after.version).toBe(before.version + 1);
  });
});

describe("PUT موجودی با مقدار دیده‌شده و محرمانگی کاتالوگ عمومی", () => {
  it("PUT: موفق با مقدار دیده‌شدهٔ درست؛ ۴۰۹ با مقدار کهنه؛ رقابت دو PUT هم‌مقدار: فقط یکی", async () => {
    const mk = await call(app, "POST", "/api/panel/products", { cookie: admin, body: base({ seller: "choob", slug: "put-stock", sku: "PUT-1", onHand: 10, status: "published" }) }); expect(mk.statusCode).toBe(201);
    const put = (onHand: number, seenOnHand: number) => call(app, "PUT", "/api/panel/products/put-stock/stock", { cookie: admin, body: { sku: "PUT-1", onHand, seenOnHand } });
    expect((await put(8, 10)).statusCode).toBe(200);
    const stale = await put(15, 10); expect(stale.statusCode).toBe(409); expect(stale.json().error.code).toBe("stock_conflict");
    const rs = await Promise.all([put(3, 8), put(4, 8), put(5, 8), put(6, 8)]);
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409, 409, 409]);
  });
  it("کاتالوگ عمومی onHand/reserved را بیرون نمی‌دهد؛ فقط موجودی قابل فروش", async () => {
    const pubJson = (await call(app, "GET", "/api/catalog")).json();
    const x = pubJson.products.find((p: { id: string }) => p.id === "put-stock");
    expect(x).toBeTruthy(); expect(x).not.toHaveProperty("onHand"); expect(x).not.toHaveProperty("reserved"); expect(x).not.toHaveProperty("baseOnHand");
    expect(JSON.stringify(pubJson)).not.toMatch(/"onHand"|"reserved"/);
  });
});

describe("محصول ناقص: پیش‌نویس آزاد، انتشار با خطای روشن (ناسازگاری فرم/API)", () => {
  const min = (o: Record<string, unknown> = {}) => ({ title: "پیش‌نویس ناقص", category: "sofa", seller: "choob", ...o });
  it("حداقل پیش‌نویس (عنوان + دسته) ذخیره می‌شود؛ بدون قیمت/SKU/متریال/ابعاد", async () => {
    const r = await call(app, "POST", "/api/panel/products", { cookie: admin, body: min({ slug: "draft-min" }) });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().product).toMatchObject({ status: "draft", basePrice: "0", baseOnHand: 0, material: "", width: 0 });
    expect(r.json().product.sku).toMatch(/^DRAFT-/);
    const pub = (await call(app, "GET", "/api/catalog")).json().products.map((x: { id: string }) => x.id); expect(pub).not.toContain("draft-min");
  });
  it("ویرایش پیش‌نویس ناقص هم بدون قیمت ذخیره می‌شود و SKU خودکار حفظ می‌شود", async () => {
    const p = (await call(app, "GET", "/api/panel/products/draft-min", { cookie: admin })).json().product;
    const ed = await call(app, "PATCH", "/api/panel/products/draft-min", { cookie: admin, body: min({ title: "پیش‌نویس ناقص ویرایش", seenOnHand: 0, version: p.version }) });
    expect(ed.statusCode, ed.body).toBe(200); expect(ed.json().product.sku).toBe(p.sku);
  });
  it("انتشار ناقص: ۴۲۲ با فهرست دقیق فیلدها؛ هم در ایجاد، هم ویرایش، هم تغییر وضعیت", async () => {
    const c = await call(app, "POST", "/api/panel/products", { cookie: admin, body: min({ slug: "draft-pub", status: "published", title: "ناقص منتشر" }) });
    expect(c.statusCode).toBe(422); const e = c.json().error; expect(e.code).toBe("publish_incomplete");
    expect(e.issues.map((i: { field: string }) => i.field)).toEqual(["price", "sku", "material", "width", "height", "depth"]); expect(e.field).toBe("price");
    const mk = await call(app, "POST", "/api/panel/products", { cookie: admin, body: min({ slug: "draft-pub" }) }); const p = mk.json().product;
    const st = await call(app, "POST", "/api/panel/products/draft-pub/status", { cookie: admin, body: { status: "published", version: p.version } });
    expect(st.statusCode).toBe(422); expect(st.json().error.issues.length).toBe(6);
    const ed = await call(app, "PATCH", "/api/panel/products/draft-pub", { cookie: admin, body: min({ status: "pending", price: "1000000", seenOnHand: 0, version: p.version }) });
    expect(ed.statusCode).toBe(422); expect(ed.json().error.issues.map((i: { field: string }) => i.field)).toEqual(["sku", "material", "width", "height", "depth"]);
    const ok = await call(app, "PATCH", "/api/panel/products/draft-pub", { cookie: admin, body: min({ status: "published", price: "1000000", sku: "DP-1", material: "چوب", width: 10, height: 10, depth: 10, seenOnHand: 0, version: p.version }) });
    expect(ok.statusCode, ok.body).toBe(200); expect(ok.json().product.status).toBe("published");
  });
  it("فروشنده هم برای «در انتظار» تکمیل‌بودن لازم دارد؛ و قید پایگاه داده قیمت صفر را برای منتشرشده رد می‌کند", async () => {
    const r = await call(app, "POST", "/api/panel/products", { cookie: arman, body: { title: "پیش‌نویس فروشنده", category: "sofa", status: "published" } });
    expect(r.statusCode).toBe(422);
    const d = await call(app, "POST", "/api/panel/products", { cookie: arman, body: { title: "پیش‌نویس فروشنده", category: "sofa" } }); expect(d.statusCode).toBe(201);
    await expect(db.pool.query("UPDATE catalog_products SET status = 'published' WHERE slug = $1", [d.json().product.id])).rejects.toThrow();
  });
});

describe("فروشندگان در پنل: bootstrap و ویرایش نام/مشخصات", () => {
  const boot = async (ck: string) => (await call(app, "GET", "/api/panel/bootstrap", { cookie: ck })).json();
  const uuidOf = async (slug: string) => (await boot(admin)).sellers.find((s: { slug: string }) => s.slug === slug).id as string;
  it("bootstrap مدیر همهٔ فروشندگان و پیش‌فرض‌ها را می‌دهد؛ فروشنده فقط خودش را (بدون نشت شرایط دیگران)", async () => {
    const a = await boot(admin); expect(a.sellers.map((s: { slug: string }) => s.slug)).toEqual(expect.arrayContaining(["arman", "choob", "own"]));
    expect(a.defaults).toHaveProperty("commissionBp");
    const m = await boot(arman); expect(m.sellers.map((s: { slug: string }) => s.slug)).toEqual(["arman"]);
    expect(JSON.stringify(m)).not.toContain("choob\",\"name");
  });
  it("مدیر نام/شهر/ارسال/وضعیت/اشتراک را ذخیره می‌کند و در bootstrap دیده می‌شود", async () => {
    const id = await uuidOf("avang");
    const r = await call(app, "PATCH", `/api/admin/sellers/${id}/profile`, { cookie: admin, body: { name: "کارگاه آونگ ۲", city: "یزد", shippingRial: "4300000", status: "suspended", subscription: "active", reason: "آزمون" } });
    expect(r.statusCode).toBe(200); expect(r.json().seller).toMatchObject({ name: "کارگاه آونگ ۲", city: "یزد", shippingRial: "4300000", status: "suspended" });
    const s = (await boot(admin)).sellers.find((x: { slug: string }) => x.slug === "avang"); expect(s.terms.subscription).toBe("active");
    expect(await n("SELECT COUNT(*) AS n FROM ops_audit_log WHERE action = 'seller.profile_updated' AND entity_id = $1", [id])).toBeGreaterThan(0);
    await call(app, "PATCH", `/api/admin/sellers/${id}/profile`, { cookie: admin, body: { status: "active", name: "کارگاه آونگ", city: "شیراز", subscription: "expired", shippingRial: "4200000" } });
  });
  it("دسترسی و اعتبارسنجی: فروشنده/مشتری ۴۰۳، فیلد ناشناخته/وضعیت نامعتبر ۴۰۰، فروشگاه خود سایت ثابت (۴۰۹)، نام کوتاه ۴۰۰", async () => {
    const id = await uuidOf("choob");
    for (const ck of [arman, c1, ""]) expect([401, 403]).toContain((await call(app, "PATCH", `/api/admin/sellers/${id}/profile`, { cookie: ck, body: { name: "هک" } })).statusCode);
    for (const body of [{ commission_bp: 0 }, { status: "waiting" }, { name: "ا" }, {}, { shippingRial: "-1" }]) expect((await call(app, "PATCH", `/api/admin/sellers/${id}/profile`, { cookie: admin, body })).statusCode).toBe(400);
    const own = await uuidOf("own");
    expect((await call(app, "PATCH", `/api/admin/sellers/${own}/profile`, { cookie: admin, body: { status: "suspended" } })).statusCode).toBe(409);
    expect((await call(app, "PATCH", `/api/admin/sellers/${own}/profile`, { cookie: admin, body: { subscription: "active" } })).statusCode).toBe(409);
    expect((await call(app, "PATCH", `/api/admin/sellers/${own}/profile`, { cookie: admin, body: { name: "فروشگاه خانه‌آرا", city: "تهران" } })).statusCode).toBe(200);
    expect((await call(app, "PATCH", `/api/admin/sellers/00000000-0000-0000-0000-000000000000/profile`, { cookie: admin, body: { name: "نامعتبر" } })).statusCode).toBe(404);
  });
  it("فروشنده فقط نام/شهر/ارسال خودش را از API پروفایل تغییر می‌دهد، نه فروشندهٔ دیگر", async () => {
    const mine = await uuidOf("arman"), other = await uuidOf("choob");
    expect((await call(app, "PATCH", `/api/seller/${mine}/profile`, { cookie: arman, body: { shippingRial: "4600000" } })).statusCode).toBe(200);
    expect((await boot(arman)).sellers[0].shippingRial).toBe("4600000");
    expect((await call(app, "PATCH", `/api/seller/${other}/profile`, { cookie: arman, body: { name: "هک" } })).statusCode).toBeGreaterThanOrEqual(403);
    expect((await call(app, "PATCH", `/api/seller/${mine}/profile`, { cookie: arman, body: { status: "active" } })).statusCode).toBe(400);
    await call(app, "PATCH", `/api/seller/${mine}/profile`, { cookie: arman, body: { shippingRial: "4500000" } });
  });
});
