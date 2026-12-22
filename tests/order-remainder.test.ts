import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
import { expireStaleOrders } from "../src/orders/service.js";
import { reconcileOpenPayments } from "../src/payments/service.js";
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
  db = await freshDb("finhard"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
  app = buildServer(db.url, { env: { APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "500", OTP_MAX_PER_IP: "5000", AUTH_SECRET: "f".repeat(40), CRON_SECRET: "cron-test-secret" } });
  [admin, arman, choob, c1, c2] = [await login(M.admin), await login(M.armanOwner), await login(M.choobOwner), await login(M.customer1), await login(M.customer2)];
  for (const [k, ck] of [["c1", c1], ["c2", c2]] as const) {
    const r = await call("POST", "/api/me/addresses", { cookie: ck, body: { label: "خانه", recipient: "گیرنده " + k, mobile: "09121234567", city: "تهران", address: "تهران، خیابان آزمون، پلاک ۱", postalCode: "1234567891" } });
    expect(r.statusCode).toBe(201); addr[k] = r.json().item.id;
  }
});
afterAll(async () => { await app.close(); await db.drop(); });

const armanId = async () => (await sql("SELECT id FROM sellers_sellers WHERE slug = 'arman'"))[0].id as string;
const choobId = async () => (await sql("SELECT id FROM sellers_sellers WHERE slug = 'choob'"))[0].id as string;
const groupOf = async (orderId: string, seller: string) => (await sql("SELECT * FROM orders_groups WHERE order_id = $1 AND seller_name = $2", [orderId, seller]))[0];
const markDelivered = async (gid: string, daysAgo = 2) => {
  await db.pool.query("UPDATE orders_groups SET shipping_status = 'delivered', fulfillment_status = 'ready' WHERE id = $1", [gid]);
  await db.pool.query("INSERT INTO ship_shipments(id, group_id, carrier, status, shipped_at, delivered_at, created_by) VALUES ($1,$2,'آزمون','delivered', DATE_SUB(UTC_TIMESTAMP(6), INTERVAL " + daysAgo + " DAY), DATE_SUB(UTC_TIMESTAMP(6), INTERVAL " + daysAgo + " DAY), (SELECT id FROM iam_users LIMIT 1))", [randomUUID(), gid]);
};
const cnt = async (q: string, p: unknown[] = []) => Number((await sql(q, p))[0].n);
const reqSettle = (ck: string) => call("POST", "/api/seller/settlements", { cookie: ck, body: { idempotencyKey: uid() } });
const comp = (orderId: string, gid: string, amount?: string) => call("POST", `/api/admin/orders/${orderId}/refunds`, { cookie: admin, body: { groupId: gid, ...(amount ? { amount } : {}), reason: "بازپرداخت آزمون ماتریس", idempotencyKey: uid() } });
const setSeller = (slug: string, set: string) => db.pool.query(`UPDATE sellers_sellers SET ${set} WHERE slug = '${slug}'`);

describe("رگرسیون ماندهٔ سفارش چندمرسوله (دو مرسولهٔ ۱۰۰۰ ریالی با بیعانهٔ ۳۰۰)", () => {
  it("بازپرداخت و لغو مرسولهٔ اول: ماندهٔ قابل‌پرداخت فقط ۷۰۰ ریال مرسولهٔ دوم است؛ پس از پرداخت due صفر و گزینه‌ها خالی", async () => {
    const ship0 = Object.fromEntries((await sql("SELECT slug, shipping_rial s FROM sellers_sellers WHERE slug IN ('arman','choob')")).map((r: any) => [r.slug, String(r.s)]));
    await setSeller("arman", "deposit_enabled = 1, deposit_bp = 3000, shipping_rial = 0"); await setSeller("choob", "deposit_enabled = 1, deposit_bp = 3000, shipping_rial = 0"); // ارسال صفر تا اعداد دقیقاً ۱۰۰۰/۳۰۰ بمانند
    const pa = await mk("arman", { price: "1000" }), pc = await mk("choob", { price: "1000" }); await put(c2, pa.slug, pa.sku, 1); await put(c2, pc.slug, pc.sku, 1);
    const o = (await call("POST", "/api/orders", { cookie: c2, body: { idempotencyKey: uid(), addressId: addr.c2 } })).json().order;
    const A = await groupOf(o.id, "مبلمان آرام"), C = await groupOf(o.id, "خانه چوب");
    expect(String(A.total_rial), "مرسولهٔ اول باید ۱۰۰۰ ریال باشد (ارسال صفر)").toBe("1000"); expect(String(C.total_rial)).toBe("1000");
    await payOk(c2, o.id, "deposit");
    let od = await getOrder(c2, o.id); expect(od.paid).toBe("600"); expect(od.due, "قبل از هر بازپرداخت ۱۴۰۰ ریال مانده است").toBe("1400");
    expect((await comp(o.id, A.id)).statusCode).toBe(201); // بازپرداخت کامل ۳۰۰ ریال بیعانهٔ مرسولهٔ اول + لغو
    od = await getOrder(c2, o.id);
    expect(od.total, "مبلغ اولیهٔ تاریخی بازنویسی نمی‌شود").toBe("2000"); expect(od.paid).toBe("600"); expect(od.refunded).toBe("300"); expect(od.netPaid).toBe("300");
    expect(od.due, "ماندهٔ مرسولهٔ لغوشده بدهی نیست").toBe("700");
    expect(od.paymentOptions).toEqual([{ kind: "remaining", amount: "700" }]);
    const gA = od.groups.find((g: any) => g.id === A.id), gC = od.groups.find((g: any) => g.id === C.id);
    expect(gA.due).toBe("0"); expect(gA.paid).toBe("300"); expect(gA.refunded).toBe("300"); expect(gC.due).toBe("700");
    await payOk(c2, o.id, "remaining");
    od = await getOrder(c2, o.id);
    expect(od.due).toBe("0"); expect(od.paymentOptions).toEqual([]); expect(od.paymentStatus).toBe("paid"); expect(od.paid).toBe("1300"); expect(od.refunded).toBe("300"); expect(od.netPaid).toBe("1000"); expect(od.total).toBe("2000");
    expect(od.groups.find((g: any) => g.id === C.id).due).toBe("0"); expect(od.groups.find((g: any) => g.id === A.id).due).toBe("0");
    const ap = await call("GET", "/api/admin/orders/overdue", { cookie: admin }); expect([200, 404]).toContain(ap.statusCode);
    await setSeller("arman", `deposit_enabled = 0, deposit_bp = NULL, shipping_rial = ${ship0.arman}`); await setSeller("choob", `deposit_enabled = 0, deposit_bp = NULL, shipping_rial = ${ship0.choob}`);
  });
});

const refundReq = (orderId: string, body: Record<string, unknown>) => call("POST", `/api/admin/orders/${orderId}/refunds`, { cookie: admin, body: { reason: "بازپرداخت آزمون رگرسیون", idempotencyKey: uid(), ...body } });
/** سفارش تک‌فروشنده (آرام) با ارسال صفر، بیعانهٔ ۳۰٪ و اقلام مشخص */
async function oneSeller(price: string, qty: number) {
  await setSeller("arman", "deposit_enabled = 1, deposit_bp = 3000, shipping_rial = 0");
  const p = await mk("arman", { price }); await put(c2, p.slug, p.sku, qty);
  const o = (await call("POST", "/api/orders", { cookie: c2, body: { idempotencyKey: uid(), addressId: addr.c2 } })).json().order;
  return { o, p, g: await groupOf(o.id, "مبلمان آرام") };
}

describe("بازپرداخت جزئی، لغو بخشی از اقلام و تعهد باقی‌مانده (انواع تعدیل مستقل)", () => {
  it("۱۰۰۰ ریال سفارش، ۳۰۰ بیعانه، ۱ ریال بازپرداخت جبرانی: مرسولهٔ فعال می‌ماند، مانده ۷۰۰ و ادامهٔ پرداخت ممکن", async () => {
    const { o, g } = await oneSeller("1000", 1); expect(String(g.total_rial)).toBe("1000");
    await payOk(c2, o.id, "deposit");
    expect((await refundReq(o.id, { groupId: g.id, amount: "1" })).statusCode).toBe(201);
    let od = await getOrder(c2, o.id); const og = od.groups[0];
    expect(og.refunded).toBe("1"); expect(og.paid).toBe("300"); expect(og.adjusted).toBe("0"); expect(og.commitment).toBe("1000"); expect(og.due).toBe("700");
    expect(od.due).toBe("700"); expect(od.paymentOptions).toEqual([{ kind: "remaining", amount: "700" }]); expect(od.paymentStatus).toBe("deposit_paid"); expect(od.total).toBe("1000");
    expect(String((await groupOf(o.id, "مبلمان آرام")).fulfillment_status)).not.toBe("cancelled");
    await payOk(c2, o.id, "remaining");
    od = await getOrder(c2, o.id); expect(od.due).toBe("0"); expect(od.paymentStatus).toBe("paid"); expect(od.paid).toBe("1000"); expect(od.refunded).toBe("1"); expect(od.netPaid).toBe("999");
  });
  it("لغو کامل همچنان ماندهٔ صفر دارد و تکرار با همان کلید سند و اثر موجودی دوباره نمی‌سازد", async () => {
    const { o, p, g } = await oneSeller("1000", 2); await payOk(c2, o.id, "deposit");
    const before = await reservedOf(p.sku);
    const key = uid(); const r1 = await refundReq(o.id, { groupId: g.id, idempotencyKey: key }); expect(r1.statusCode, JSON.stringify(r1.json())).toBe(201);
    const od = await getOrder(c2, o.id); expect(od.due).toBe("0"); expect(od.paymentOptions).toEqual([]); expect(od.groups[0].due).toBe("0"); expect(od.total).toBe("2000"); expect(od.groups[0].adjusted).toBe("2000");
    const after = await reservedOf(p.sku); expect(after).toBe(before - 2);
    const entries = await cnt("SELECT COUNT(*) n FROM fin_txns WHERE kind = 'refund'");
    const r2 = await refundReq(o.id, { groupId: g.id, idempotencyKey: key }); expect(r2.statusCode).toBe(200); expect(r2.json().replayed).toBe(true);
    expect(await cnt("SELECT COUNT(*) n FROM pay_refunds WHERE order_id = $1", [o.id])).toBe(1);
    expect(await cnt("SELECT COUNT(*) n FROM fin_txns WHERE kind = 'refund'")).toBe(entries); expect(await reservedOf(p.sku)).toBe(after);
  });
  it("لغو بخشی از اقلام: موجودی و تعهد همان بخش اصلاح می‌شود (بیعانه‌شده، با بازپرداخت کمتر از تعدیل)", async () => {
    const { o, p, g } = await oneSeller("500", 2); expect(String(g.total_rial)).toBe("1000");
    await payOk(c2, o.id, "deposit"); // ۳۰۰
    const before = await reservedOf(p.sku);
    const r = await refundReq(o.id, { groupId: g.id, items: [{ sku: p.sku, qty: 1 }], amount: "100" }); expect(r.statusCode, JSON.stringify(r.json())).toBe(201);
    expect(await reservedOf(p.sku)).toBe(before - 1);
    const od = await getOrder(c2, o.id); const og = od.groups[0];
    expect(og.adjusted).toBe("500"); expect(og.commitment).toBe("500"); expect(og.refunded).toBe("100"); expect(od.total).toBe("1000");
    expect(og.due, "تعهد ۵۰۰ − (پرداخت ۳۰۰ − بازگشت ۱۰۰)").toBe("300"); expect(od.paymentOptions).toEqual([{ kind: "remaining", amount: "300" }]);
    expect(String((await groupOf(o.id, "مبلمان آرام")).fulfillment_status)).not.toBe("cancelled");
    const dup = await refundReq(o.id, { groupId: g.id, items: [{ sku: p.sku, qty: 2 }], amount: "1" }); expect(dup.statusCode, "بیش از تعداد باقی‌مانده").toBe(409);
    await payOk(c2, o.id, "remaining"); const fin = await getOrder(c2, o.id); expect(fin.due).toBe("0"); expect(fin.paymentStatus).toBe("paid"); expect(fin.paid).toBe("600"); expect(fin.netPaid).toBe("500");
  });
  it("لغو بخشی از اقلام پس از پرداخت کامل: بازپرداخت معادل، مانده صفر و وضعیت paid", async () => {
    const { o, p, g } = await oneSeller("500", 2); await payOk(c2, o.id, "full");
    expect((await refundReq(o.id, { groupId: g.id, items: [{ sku: p.sku, qty: 1 }], amount: "500" })).statusCode).toBe(201);
    const od = await getOrder(c2, o.id); expect(od.due).toBe("0"); expect(od.paymentStatus).toBe("paid"); expect(od.groups[0].commitment).toBe("500"); expect(od.netPaid).toBe("500"); expect(od.paymentOptions).toEqual([]);
  });
  it("بازپرداخت یک فروشنده مرسولهٔ فروشندهٔ دیگر را مختل نمی‌کند", async () => {
    await setSeller("arman", "deposit_enabled = 1, deposit_bp = 3000, shipping_rial = 0"); await setSeller("choob", "deposit_enabled = 1, deposit_bp = 3000, shipping_rial = 0");
    const pa = await mk("arman", { price: "1000" }), pc = await mk("choob", { price: "1000" }); await put(c2, pa.slug, pa.sku, 1); await put(c2, pc.slug, pc.sku, 1);
    const o = (await call("POST", "/api/orders", { cookie: c2, body: { idempotencyKey: uid(), addressId: addr.c2 } })).json().order;
    const A = await groupOf(o.id, "مبلمان آرام"); await payOk(c2, o.id, "deposit");
    expect((await refundReq(o.id, { groupId: A.id, amount: "1" })).statusCode).toBe(201);
    const od = await getOrder(c2, o.id); expect(od.groups.find((x: any) => x.id === A.id).due).toBe("700"); expect(od.due).toBe("1400"); expect(od.paymentOptions).toEqual([{ kind: "remaining", amount: "1400" }]);
    await payOk(c2, o.id, "remaining"); expect((await getOrder(c2, o.id)).due).toBe("0");
    await setSeller("arman", "deposit_enabled = 0, deposit_bp = NULL"); await setSeller("choob", "deposit_enabled = 0, deposit_bp = NULL");
  });
});
