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

describe("گزارش مشتریان: ناخالص پرداخت، بازپرداخت و خالص دریافتی از مبالغ واقعی", () => {
  const row = async (mobile = M.customer2) => { const id = (await sql("SELECT id FROM iam_users WHERE mobile = $1", [mobile]))[0].id; const l = (await call("GET", "/api/admin/customers", { cookie: admin })).json().customers.find((x: any) => x.id === id); return { id, l }; };
  const truth = async (id: string) => (await sql("SELECT COALESCE(SUM(paid_rial),0) p, COALESCE(SUM(refunded_rial),0) f FROM orders_orders WHERE user_id = $1", [id]))[0];
  it("سفارش پرداخت‌نشده، بیعانه، پرداخت کامل، بازپرداخت جزئی و کامل — هرکدام در گزارش و جزئیات مشتری درست و سازگار با دادهٔ واقعی", async () => {
    await setSeller("choob", "deposit_enabled = 1, deposit_bp = 3000");
    const { id } = await row(); const r0 = (await row()).l; expect(r0).not.toHaveProperty("paidTotalRial"); expect(r0.netReceivedRial).toBe(String(BigInt(r0.paidGrossRial) - BigInt(r0.refundedRial)));
    const mkOrder = async (price: string) => { const p = await mk("choob", { price }); await put(c2, p.slug, p.sku, 1); const r = await call("POST", "/api/orders", { cookie: c2, body: { idempotencyKey: uid(), addressId: addr.c2 } }); expect(r.statusCode, JSON.stringify(r.json())).toBe(201); return r.json().order; };
    const base = BigInt(r0.paidGrossRial), baseRef = BigInt(r0.refundedRial);
    const o1 = await mkOrder("100000000"); // پرداخت‌نشده: هیچ وجهی دریافت نشده، اما مبلغ سفارش جای وجه نمی‌نشیند
    let r = (await row()).l; expect(BigInt(r.paidGrossRial)).toBe(base); expect(r.orders).toBe(r0.orders + 1);
    await payOk(c2, o1.id, "deposit"); const od1 = await getOrder(c2, o1.id); // deposit_paid
    r = (await row()).l; expect(od1.paymentStatus).toBe("deposit_paid"); expect(BigInt(r.paidGrossRial) - base, "بیعانه شمرده می‌شود").toBe(BigInt(od1.paid)); expect(BigInt(od1.paid)).toBeLessThan(BigInt(od1.total));
    await payOk(c2, o1.id, "remaining"); r = (await row()).l; expect(BigInt(r.paidGrossRial) - base).toBe(BigInt(o1.total));
    const A = await groupOf(o1.id, "خانه چوب"); expect((await comp(o1.id, A.id, "1000000")).statusCode).toBe(201); // بازپرداخت جزئی
    r = (await row()).l; expect(BigInt(r.refundedRial) - baseRef).toBe(1000000n); expect(BigInt(r.netReceivedRial)).toBe(BigInt(r.paidGrossRial) - BigInt(r.refundedRial));
    const o2 = await mkOrder("50000000"); await payOk(c2, o2.id, "full"); const B = await groupOf(o2.id, "خانه چوب"); expect((await comp(o2.id, B.id)).statusCode).toBe(201); // بازپرداخت کامل
    r = (await row()).l; const t = await truth(id); expect(r.paidGrossRial).toBe(String(t.p)); expect(r.refundedRial).toBe(String(t.f)); expect(BigInt(r.netReceivedRial)).toBe(BigInt(t.p) - BigInt(t.f));
    const d = (await call("GET", `/api/admin/customers/${id}`, { cookie: admin })).json(); const d2 = d.orders.find((x: any) => x.id === o2.id);
    expect(d2).toMatchObject({ paidRial: String(BigInt(o2.total)), refundedRial: String(BigInt(o2.total)), netReceivedRial: "0" }); const d1 = d.orders.find((x: any) => x.id === o1.id); expect(d1.refundedRial).toBe("1000000"); expect(BigInt(d1.netReceivedRial)).toBe(BigInt(d1.paidRial) - 1000000n);
    await setSeller("choob", "deposit_enabled = 0, deposit_bp = NULL");
  });
});
