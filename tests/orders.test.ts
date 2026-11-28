import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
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
const n = async (sql: string, p: unknown[] = []) => Number((await db.pool.query<{ n: bigint }>(sql, p)).rows[0]!.n);
const uid = () => randomUUID().replace(/-/g, "");
let seq = 0;
const mk = async (seller: string, o: Record<string, unknown> = {}) => {
  const slug = "ord-" + ++seq + "-" + Math.random().toString(36).slice(2, 6);
  const r = await call("POST", "/api/panel/products", { cookie: admin, body: { title: "محصول سفارش " + seq, category: "sofa", status: "published", price: "100000000", sku: slug.toUpperCase(), onHand: 5, slug, seller, width: 100, height: 70, depth: 50, material: "چوب راش", color: "گردویی", ...o } });
  expect(r.statusCode, JSON.stringify(r.json())).toBe(201); return { slug, sku: r.json().product.sku as string, product: r.json().product };
};
const put = (ck: string, product: string, sku: string, qty: number) => call("PUT", "/api/cart/items", { cookie: ck, body: { product, sku, qty } });
const place = (ck: string, addressId: string, key = uid()) => call("POST", "/api/orders", { cookie: ck, body: { idempotencyKey: key, addressId } });
const reserved = async (sku: string) => Number((await db.pool.query<{ r: number }>("SELECT i.reserved AS r FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [sku])).rows[0]!.r);
const clearCart = async (ck: string) => { const c = (await call("GET", "/api/cart", { cookie: ck })).json().cart; for (const g of c.groups) for (const i of g.items) await put(ck, i.product, i.sku, 0); };

beforeAll(async () => {
  db = await freshDb("orders"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
  app = buildServer(db.url, { env: { APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "500", OTP_MAX_PER_IP: "5000", AUTH_SECRET: "o".repeat(40) } });
  [admin, arman, choob, c1, c2] = [await login(M.admin), await login(M.armanOwner), await login(M.choobOwner), await login(M.customer1), await login(M.customer2)];
  for (const [k, ck] of [["c1", c1], ["c2", c2]] as const) {
    const r = await call("POST", "/api/me/addresses", { cookie: ck, body: { label: "خانه", recipient: "گیرنده " + k, mobile: "09121234567", city: "تهران", address: "تهران، خیابان آزمایشی، پلاک ۱", postalCode: "1234567890" } });
    expect(r.statusCode).toBe(201); addr[k] = r.json().item.id;
  }
});
afterAll(async () => { await app.close(); await db.drop(); });

describe("سبد: انتخاب تنوع و قیمت سروری", () => {
  it("ورود لازم است؛ ورودی اضافه (مثل قیمت از کلاینت) رد می‌شود", async () => {
    expect((await call("GET", "/api/cart")).statusCode).toBe(401);
    expect((await call("POST", "/api/orders", { body: {} })).statusCode).toBe(401);
    const p = await mk("arman");
    expect((await call("PUT", "/api/cart/items", { cookie: c1, body: { product: p.slug, sku: p.sku, qty: 1, price: "1" } })).statusCode).toBe(400);
    expect((await put(c1, p.slug, p.sku, 100)).statusCode).toBe(400);
    expect((await put(c1, p.slug, p.sku, -1)).statusCode).toBe(400);
  });
  it("تنوع واقعی: قیمت تنوع از سرور، تنوع بدون قیمت = قیمت پایه؛ تنوع اشتباه/محصول نامرتبط ۴۰۴", async () => {
    const big = "BIG-" + (seq + 1);
    const p = await mk("arman", { variants: [{ name: "بزرگ", sku: big, onHand: 3, price: "130000000" }] });
    let c = (await put(c1, p.slug, p.sku, 1)).json().cart; expect(c.groups[0].items[0]).toMatchObject({ unitPrice: "100000000", variant: expect.any(String), qty: 1 });
    c = (await put(c1, p.slug, big, 2)).json().cart;
    const items = c.groups[0].items; expect(items.find((i: any) => i.sku === big)).toMatchObject({ unitPrice: "130000000", qty: 2, lineTotal: "260000000" });
    expect(c.subtotal).toBe("360000000"); expect(c.groups[0].shipping).toBe("4500000"); expect(c.total).toBe("364500000");
    expect((await put(c1, p.slug, "NOPE", 1)).statusCode).toBe(404);
    const other = await mk("arman");
    expect((await put(c1, p.slug, other.sku, 1)).statusCode).toBe(404); // SKU محصول دیگر با slug این محصول
    await clearCart(c1);
  });
  it("پیش‌نویس/آرشیو/موجودی ناکافی: افزودن رد می‌شود", async () => {
    const d = await mk("arman", { status: "draft", price: "0", sku: undefined });
    expect((await put(c1, d.slug, d.sku, 1)).statusCode).toBe(404);
    const p = await mk("choob", { onHand: 2 });
    const r = await put(c1, p.slug, p.sku, 3); expect(r.statusCode).toBe(409); expect(r.json().error.code).toBe("insufficient_stock"); expect(r.json().error.available).toBe(2);
    expect((await put(c1, p.slug, p.sku, 2)).statusCode).toBe(200);
    await clearCart(c1);
  });
  it("سبد هر مشتری جداست و تعیین مقدار صفر ردیف را حذف می‌کند", async () => {
    const p = await mk("choob");
    await put(c1, p.slug, p.sku, 2);
    expect((await call("GET", "/api/cart", { cookie: c2 })).json().cart.itemCount).toBe(0);
    expect((await put(c1, p.slug, p.sku, 0)).json().cart.itemCount).toBe(0);
  });
});

describe("ثبت سفارش: مرسوله‌ها، snapshot و رزرو", () => {
  let orderId = "", pa: Awaited<ReturnType<typeof mk>>, pc: Awaited<ReturnType<typeof mk>>, po: Awaited<ReturnType<typeof mk>>;
  it("سه فروشنده ⇒ سه مرسولهٔ جدا با حمل جدا؛ کمیسیون/بیعانه از شرایط همان فروشنده؛ موجودی رزرو می‌شود", async () => {
    pa = await mk("arman", { price: "200000000" }); pc = await mk("choob", { price: "50000000" }); po = await mk("own", { price: "10000000" });
    await put(c1, pa.slug, pa.sku, 2); await put(c1, pc.slug, pc.sku, 1); await put(c1, po.slug, po.sku, 3);
    const cart = (await call("GET", "/api/cart", { cookie: c1 })).json().cart; expect(cart.groups.length).toBe(3); expect(cart.payable).toBe(true);
    const r = await place(c1, addr.c1!); expect(r.statusCode, JSON.stringify(r.json())).toBe(201); const o = r.json().order; orderId = o.id;
    expect(o.number).toMatch(/^KH-\d+$/); expect(o.status).toBe("placed"); expect(o.paymentStatus).toBe("unpaid");
    expect(o.groups.length).toBe(3);
    const g = (slug: string) => o.groups.find((x: any) => x.seller.name === slug);
    const ga = g("مبلمان آرام"), gc = g("خانه چوب"), go = g("فروشگاه خانه‌آرا");
    // آرام: ۲×۲۰۰م + حمل ۴٫۵م؛ کمیسیون ۸٪ از کالا (بدون حمل)؛ بیعانه ۳۰٪ پیش‌فرض از (کالا+حمل)
    expect(ga).toMatchObject({ subtotal: "400000000", shipping: "4500000", total: "404500000" });
    expect(ga.deposit).toMatchObject({ enabled: true, bp: 3000, rial: "121350000" });
    expect(gc).toMatchObject({ subtotal: "50000000", shipping: "3800000", total: "53800000" }); expect(gc.deposit).toMatchObject({ enabled: false, rial: "0" });
    expect(go).toMatchObject({ subtotal: "30000000", shipping: "3500000" });
    expect(o.subtotal).toBe("480000000"); expect(o.shipping).toBe("11800000"); expect(o.total).toBe("491800000"); expect(o.deposit).toBe("121350000");
    // کمیسیون به مشتری نشان داده نمی‌شود، در دیتابیس snapshot شده است
    expect(JSON.stringify(o)).not.toContain("commission");
    const rows = (await db.pool.query<any>("SELECT g.seller_name, g.commission_bp, g.commission_source, g.commission_rial FROM orders_groups g WHERE g.order_id = $1", [orderId])).rows;
    const by = (nm: string) => rows.find((x) => x.seller_name === nm);
    expect(by("مبلمان آرام")).toMatchObject({ commission_bp: 800, commission_source: "custom", commission_rial: 32000000n });
    expect(by("خانه چوب")).toMatchObject({ commission_bp: 0, commission_source: "custom_zero", commission_rial: 0n });
    expect(by("فروشگاه خانه‌آرا")).toMatchObject({ commission_bp: 0, commission_source: "platform_exempt", commission_rial: 0n });
    expect(await reserved(pa.sku)).toBe(2); expect(await reserved(pc.sku)).toBe(1); expect(await reserved(po.sku)).toBe(3);
    expect((await call("GET", "/api/cart", { cookie: c1 })).json().cart.itemCount).toBe(0); // سبد تبدیل شد
    expect(await n("SELECT COUNT(*) AS n FROM inventory_movements WHERE kind = 'reserve' AND ref = $1", [o.number])).toBe(3);
  });
  it("snapshot: تغییر بعدی قیمت محصول و شرایط فروشنده سفارش ثبت‌شده را عوض نمی‌کند", async () => {
    const before = (await call("GET", `/api/orders/${orderId}`, { cookie: c1 })).json().order;
    await call("PATCH", `/api/panel/products/${pa.slug}`, { cookie: admin, body: { ...(await call("GET", `/api/panel/products/${pa.slug}`, { cookie: admin })).json().product, price: "999000000", version: (await call("GET", `/api/panel/products/${pa.slug}`, { cookie: admin })).json().product.version, status: "published" } });
    const aId = (await db.pool.query<{ id: string }>("SELECT id FROM sellers_sellers WHERE slug = 'arman'")).rows[0]!.id;
    expect((await call("PATCH", `/api/admin/sellers/${aId}/terms`, { cookie: admin, body: { commission: { mode: "custom", bp: 2500 }, deposit: { enabled: false } } })).statusCode).toBe(200);
    const after = (await call("GET", `/api/orders/${orderId}`, { cookie: c1 })).json().order;
    expect(after).toEqual(before);
    expect((await db.pool.query<any>("SELECT commission_bp FROM orders_groups WHERE order_id = $1 AND seller_name = 'مبلمان آرام'", [orderId])).rows[0].commission_bp).toBe(800);
    await call("PATCH", `/api/admin/sellers/${aId}/terms`, { cookie: admin, body: { commission: { mode: "custom", bp: 800 }, deposit: { enabled: true, mode: "default" } } });
  });
  it("پایگاه داده خودش از دست‌کاری مبالغ و ردیف‌های سفارش جلوگیری می‌کند", async () => {
    await expect(db.pool.query("UPDATE orders_items SET unit_price_rial = 1, line_total_rial = qty WHERE order_id = $1", [orderId])).rejects.toThrow();
    await expect(db.pool.query("DELETE FROM orders_items WHERE order_id = $1", [orderId])).rejects.toThrow();
    await expect(db.pool.query("UPDATE orders_groups SET commission_bp = 0, commission_rial = 0 WHERE order_id = $1", [orderId])).rejects.toThrow();
    await expect(db.pool.query("UPDATE orders_orders SET total_rial = 1, subtotal_rial = 1 WHERE id = $1", [orderId])).rejects.toThrow();
  });
  it("وضعیت‌ها جدا: پرداخت/تأمین/ارسال هر کدام فیلد مستقل", async () => {
    const o = (await call("GET", `/api/orders/${orderId}`, { cookie: c1 })).json().order;
    expect(o.paymentStatus).toBe("unpaid"); expect(o.groups.every((g: any) => g.paymentStatus === "unpaid" && g.fulfillmentStatus === "new" && g.shippingStatus === "not_shipped")).toBe(true);
  });
  it("مالکیت: سفارش مشتری دیگر ۴۰۴ (خواندن و لغو)؛ فروشنده فقط مرسوله خودش؛ مدیر همه؛ مشتری عادی به پنل ۴۰۳", async () => {
    expect((await call("GET", `/api/orders/${orderId}`, { cookie: c2 })).statusCode).toBe(404);
    expect((await call("POST", `/api/orders/${orderId}/cancel`, { cookie: c2 })).statusCode).toBe(404);
    expect((await call("GET", `/api/orders/${orderId}`, { cookie: arman })).statusCode).toBe(404); // فروشنده مشتری این سفارش نیست
    expect((await call("GET", "/api/orders", { cookie: c2 })).json().orders.length).toBe(0);
    const pa1 = (await call("GET", "/api/panel/orders", { cookie: arman })).json().orders.find((o: any) => o.id === orderId);
    expect(pa1.groups.length).toBe(1); expect(pa1.groups[0].seller.name).toBe("مبلمان آرام"); expect(pa1.groups[0].commission.bp).toBe(800);
    expect(pa1).not.toHaveProperty("total"); expect(JSON.stringify(pa1)).not.toContain("خانه چوب");
    const pc1 = (await call("GET", "/api/panel/orders", { cookie: choob })).json().orders.find((o: any) => o.id === orderId);
    expect(pc1.groups.map((g: any) => g.seller.name)).toEqual(["خانه چوب"]);
    expect((await call("GET", "/api/panel/orders", { cookie: admin })).json().orders.find((o: any) => o.id === orderId).groups.length).toBe(3);
    expect((await call("GET", "/api/panel/orders", { cookie: c1 })).statusCode).toBe(403);
    expect((await call("GET", "/api/orders/not-a-uuid", { cookie: c1 })).statusCode).toBe(404);
  });
  it("لغو: رزروها آزاد می‌شود؛ تکرار لغو بی‌اثر؛ وضعیت مرسوله‌ها cancelled", async () => {
    const r = await call("POST", `/api/orders/${orderId}/cancel`, { cookie: c1 }); expect(r.statusCode).toBe(200); expect(r.json().order.status).toBe("cancelled");
    expect(await reserved(pa.sku)).toBe(0); expect(await reserved(pc.sku)).toBe(0); expect(await reserved(po.sku)).toBe(0);
    expect((await call("POST", `/api/orders/${orderId}/cancel`, { cookie: c1 })).statusCode).toBe(200);
    expect(await reserved(pa.sku)).toBe(0);
    expect((await call("GET", `/api/orders/${orderId}`, { cookie: c1 })).json().order.groups.every((g: any) => g.fulfillmentStatus === "cancelled")).toBe(true);
  });
  it("پرداخت‌شده از مسیر مشتری لغو نمی‌شود", async () => {
    const p = await mk("choob"); await put(c1, p.slug, p.sku, 1); const o = (await place(c1, addr.c1!)).json().order;
    await db.pool.query("UPDATE orders_orders SET payment_status = 'paid' WHERE id = $1", [o.id]);
    expect((await call("POST", `/api/orders/${o.id}/cancel`, { cookie: c1 })).statusCode).toBe(409);
    expect(await reserved(p.sku)).toBe(1);
  });
});

describe("جلوگیری از سفارش تکراری و رقابت", () => {
  it("همان کلید ⇒ همان سفارش (۲۰۰، بدون رزرو دوباره)؛ کلید دیگر روی سبد خالی ⇒ ۴۰۹", async () => {
    const p = await mk("choob"); await put(c2, p.slug, p.sku, 2);
    const key = uid(); const a = await place(c2, addr.c2!, key); expect(a.statusCode).toBe(201);
    const b = await place(c2, addr.c2!, key); expect(b.statusCode).toBe(200); expect(b.json().replayed).toBe(true); expect(b.json().order.id).toBe(a.json().order.id);
    expect(await reserved(p.sku)).toBe(2);
    const c = await place(c2, addr.c2!, uid()); expect(c.statusCode).toBe(409); expect(c.json().error.code).toBe("cart_empty");
    expect(await n("SELECT COUNT(*) AS n FROM orders_orders WHERE user_id = (SELECT id FROM iam_users WHERE mobile = $1) AND id = $2", [M.customer2, a.json().order.id])).toBe(1);
  });
  it("دوبار کلیک هم‌زمان (۸ درخواست هم‌کلید و ۸ درخواست با کلید متفاوت): دقیقاً یک سفارش و یک رزرو", async () => {
    const p = await mk("choob", { onHand: 20 });
    await put(c1, p.slug, p.sku, 3);
    const same = uid(); const rs = await Promise.all(Array.from({ length: 8 }, () => place(c1, addr.c1!, same)));
    expect(rs.every((r) => [200, 201].includes(r.statusCode)), JSON.stringify(rs.map((r) => r.statusCode))).toBe(true);
    expect(new Set(rs.map((r) => r.json().order.id)).size).toBe(1); expect(rs.filter((r) => r.statusCode === 201).length).toBe(1);
    expect(await reserved(p.sku)).toBe(3);
    await put(c1, p.slug, p.sku, 2);
    const rd = await Promise.all(Array.from({ length: 8 }, () => place(c1, addr.c1!, uid())));
    expect(rd.filter((r) => r.statusCode === 201).length).toBe(1); expect(rd.filter((r) => r.statusCode === 409).length).toBe(7);
    expect(await reserved(p.sku)).toBe(5);
  });
  it("آخرین واحد موجودی: دو مشتری هم‌زمان ⇒ یکی موفق، دیگری ۴۰۹ و هیچ رزرو ناقصی نمی‌ماند (اتمی چندردیفی)", async () => {
    const x = await mk("choob", { onHand: 2 }), y = await mk("choob", { onHand: 10 });
    await put(c1, y.slug, y.sku, 1); await put(c1, x.slug, x.sku, 2);
    await put(c2, y.slug, y.sku, 1); await put(c2, x.slug, x.sku, 2);
    const [a, b] = await Promise.all([place(c1, addr.c1!), place(c2, addr.c2!)]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
    const loser = a.statusCode === 409 ? a : b; expect(loser.json().error.code).toBe("insufficient_stock");
    expect(await reserved(x.sku)).toBe(2); expect(await reserved(y.sku)).toBe(1); // y فقط برای برنده رزرو شده؛ رزرو بازنده برگشت
    const loserCk = a.statusCode === 409 ? c1 : c2;
    expect((await call("GET", "/api/cart", { cookie: loserCk })).json().cart.itemCount).toBe(3); // سبد بازنده دست‌نخورده می‌ماند
    await clearCart(loserCk);
  });
  it("کالای آرشیوشده پس از افزودن به سبد: ثبت سفارش ۴۰۹ و هیچ رزروی ثبت نمی‌شود", async () => {
    const p = await mk("choob"); await put(c2, p.slug, p.sku, 1);
    const cur = (await call("GET", `/api/panel/products/${p.slug}`, { cookie: admin })).json().product;
    await call("POST", `/api/panel/products/${p.slug}/status`, { cookie: admin, body: { status: "archived", version: cur.version } });
    const r = await place(c2, addr.c2!); expect(r.statusCode).toBe(409); expect(r.json().error.code).toBe("unavailable"); expect(await reserved(p.sku)).toBe(0);
    expect((await call("GET", "/api/cart", { cookie: c2 })).json().cart.payable).toBe(false);
    await clearCart(c2);
  });
  it("نشانی دیگران یا ناموجود ⇒ ۴۰۰؛ کلید کوتاه ⇒ ۴۰۰؛ سبد خالی ⇒ ۴۰۹", async () => {
    const p = await mk("choob"); await put(c1, p.slug, p.sku, 1);
    expect((await place(c1, addr.c2!)).statusCode).toBe(400);
    expect((await place(c1, randomUUID())).statusCode).toBe(400);
    expect((await call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: "x", addressId: addr.c1 } })).statusCode).toBe(400);
    expect((await call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: uid(), addressId: addr.c1, total: "1" } })).statusCode).toBe(400); // مبلغ از کلاینت پذیرفته نمی‌شود
    await clearCart(c1);
    expect((await place(c1, addr.c1!)).statusCode).toBe(409);
  });
});
