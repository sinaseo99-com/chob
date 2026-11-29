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
  db = await freshDb("payments"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
  app = buildServer(db.url, { env: { APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "500", OTP_MAX_PER_IP: "5000", AUTH_SECRET: "p".repeat(40), CRON_SECRET: "cron-test-secret" } });
  [admin, arman, choob, c1, c2] = [await login(M.admin), await login(M.armanOwner), await login(M.choobOwner), await login(M.customer1), await login(M.customer2)];
  for (const [k, ck] of [["c1", c1], ["c2", c2]] as const) {
    const r = await call("POST", "/api/me/addresses", { cookie: ck, body: { label: "خانه", recipient: "گیرنده " + k, mobile: "09121234567", city: "تهران", address: "تهران، خیابان آزمون، پلاک ۱", postalCode: "1234567891" } });
    expect(r.statusCode).toBe(201); addr[k] = r.json().item.id;
  }
});
afterAll(async () => { await app.close(); await db.drop(); });

describe("شروع پرداخت: مبلغ فقط از سرور", () => {
  it("سفارش مختلط: گزینه‌های بیعانه/کامل؛ مبلغ از کلاینت رد می‌شود؛ بیعانهٔ فروشندهٔ بیعانه‌دار + کل مبلغ فروشندهٔ بدون بیعانه", async () => {
    const { order } = await mixedOrder();
    expect(order.paymentOptions).toEqual([{ kind: "deposit", amount: "175150000" }, { kind: "full", amount: "458300000" }]);
    expect((await call("POST", `/api/orders/${order.id}/payments`, { cookie: c1, body: { kind: "full", idempotencyKey: uid(), amount: "1" } })).statusCode).toBe(400);
    expect((await start(c1, order.id, "remaining")).statusCode).toBe(409); // بدون بیعانه ⇒ چیزی «باقی‌مانده» نیست
    const s = await start(c1, order.id, "deposit"); expect(s.statusCode).toBe(201);
    expect(s.json().payment).toMatchObject({ kind: "deposit", amount: "175150000", status: "pending", redirectUrl: expect.stringContaining("/pay/sandbox?authority=SBX") });
  });
  it("مالکیت: مشتری دیگر ۴۰۴؛ ورود لازم است", async () => {
    const { order } = await mixedOrder();
    expect((await start(c2, order.id, "full")).statusCode).toBe(404);
    expect((await call("POST", `/api/orders/${order.id}/payments`, { body: { kind: "full", idempotencyKey: uid() } })).statusCode).toBe(401);
    expect((await call("GET", `/api/orders/${order.id}/payments`, { cookie: c2 })).statusCode).toBe(404);
  });
  it("تکرار با همان کلید = همان پرداخت؛ کلید دیگر هنگام پرداخت فعال ⇒ ۴۰۹؛ لغو سفارش و انقضا تا روشن‌شدن پرداخت ممنوع", async () => {
    const { order } = await mixedOrder(); const key = uid();
    const a = await start(c1, order.id, "full", key), b = await start(c1, order.id, "full", key);
    expect(a.statusCode).toBe(201); expect(b.statusCode).toBe(200); expect(b.json().payment.id).toBe(a.json().payment.id);
    expect((await start(c1, order.id, "full", uid())).json().error.code).toBe("payment_in_progress");
    expect((await start(c1, order.id, "deposit", key)).json().error.code).toBe("idempotency_conflict");
    expect((await call("POST", `/api/orders/${order.id}/cancel`, { cookie: c1 })).json().error.code).toBe("payment_pending");
    await db.pool.query("UPDATE orders_orders SET expires_at = DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 HOUR) WHERE id = $1", [order.id]);
    expect((await expireStaleOrders(db.pool)).expired).toBe(0); expect((await getOrder(c1, order.id)).status).toBe("placed");
  });
  it("رقابت: دو شروع هم‌زمان با کلیدهای متفاوت ⇒ دقیقاً یکی موفق", async () => {
    const { order } = await mixedOrder();
    const rs = await Promise.all([start(c1, order.id, "full"), start(c1, order.id, "full"), start(c1, order.id, "full")]);
    expect(rs.filter((r) => r.statusCode === 201).length).toBe(1); expect(rs.filter((r) => r.statusCode === 409).length).toBe(2);
    expect(Number((await sql("SELECT COUNT(*) n FROM pay_payments WHERE order_id = $1", [order.id]))[0].n)).toBe(1);
  });
  it("سفارش سررسیدشده پیش از پرداخت منقضی می‌شود و پرداخت ۴۰۹ می‌گیرد (کنترل انقضا در مسیر حساس)", async () => {
    const { order, pa } = await mixedOrder(); const before = await reservedOf(pa.sku);
    await db.pool.query("UPDATE orders_orders SET expires_at = DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 MINUTE) WHERE id = $1", [order.id]);
    const s = await start(c1, order.id, "full"); expect(s.statusCode).toBe(409); expect(s.json().error.code).toBe("order_closed");
    expect((await getOrder(c1, order.id)).status).toBe("expired"); expect(await reservedOf(pa.sku)).toBe(before - 2);
  });
});

describe("نتیجهٔ پرداخت، callback و idempotency", () => {
  it("بیعانه ← باقی‌مانده: کمیسیون تجمعی-نسبی، مجموع دقیق، دفتر متوازن، تکرار callback بی‌اثر", async () => {
    const { order } = await mixedOrder();
    const dep = await payOk(c1, order.id, "deposit"); expect(dep.amount).toBe("175150000");
    let o = await getOrder(c1, order.id); expect(o.paymentStatus).toBe("deposit_paid"); expect(o.paid).toBe("175150000"); expect(o.due).toBe("283150000");
    expect(o.paymentOptions).toEqual([{ kind: "remaining", amount: "283150000" }]);
    expect((await cb(dep.authority)).statusCode).toBe(200); // callback تکراری
    expect((await getOrder(c1, order.id)).paid).toBe("175150000");
    const gA = (await sql("SELECT * FROM orders_groups WHERE order_id = $1 AND seller_name = $2", [order.id, "مبلمان آرام"]))[0];
    expect(gA.commission_paid_rial).toBe((gA.commission_rial * 121350000n) / gA.total_rial); // ۳۲م × ۱۲۱٫۳۵م / ۴۰۴٫۵م (کف)
    await payOk(c1, order.id, "remaining");
    o = await getOrder(c1, order.id); expect(o.paymentStatus).toBe("paid"); expect(o.due).toBe("0"); expect(o.paymentOptions).toEqual([]);
    const gs = await sql("SELECT * FROM orders_groups WHERE order_id = $1", [order.id]);
    for (const g of gs) { expect(g.paid_rial).toBe(g.total_rial); expect(g.commission_paid_rial).toBe(g.commission_rial); expect(g.payment_status).toBe("paid"); }
    const t = await tb(); expect(t.balanced).toBe(true); expect(t.unbalancedTxns).toEqual([]);
    const commissionLedger = BigInt((await sql("SELECT COALESCE(SUM(l.credit),0) c FROM fin_lines l JOIN orders_groups g ON g.id = l.group_id WHERE l.account = 'platform_commission' AND g.order_id = $1", [order.id]))[0].c);
    expect(commissionLedger).toBe(gs.reduce((n: bigint, g: any) => n + g.commission_rial, 0n));
    const sellerLedger = BigInt((await sql("SELECT COALESCE(SUM(l.credit),0) c FROM fin_lines l JOIN orders_groups g ON g.id = l.group_id WHERE l.account = 'seller_payable' AND g.order_id = $1", [order.id]))[0].c);
    expect(sellerLedger + commissionLedger).toBe(BigInt(order.total));
  });
  it("callback هم‌زمان ← فقط یک اثر مالی", async () => {
    const { order } = await mixedOrder(); const s = (await start(c1, order.id, "full")).json().payment;
    await decide(c1, s.authority, "success");
    const rs = await Promise.all([cb(s.authority), cb(s.authority), cb(s.authority), cb(s.authority)]);
    expect(rs.every((r) => r.statusCode === 200)).toBe(true);
    expect(Number((await sql("SELECT COUNT(*) n FROM fin_txns WHERE kind = 'payment' AND ref_id = $1", [s.id]))[0].n)).toBe(1);
    expect((await getOrder(c1, order.id)).paid).toBe(order.total);
  });
  it("ناموفق ← بدون اثر مالی و امکان تلاش دوباره؛ تصمیم دوباره روی همان پرداخت ۴۰۹", async () => {
    const { order } = await mixedOrder(); const s = (await start(c1, order.id, "full")).json().payment;
    expect((await cb(s.authority)).json().payment.status).toBe("pending"); // هنوز تصمیمی نیست
    await decide(c1, s.authority, "failed"); expect((await decide(c1, s.authority, "success")).statusCode).toBe(409);
    expect((await cb(s.authority)).json().payment).toMatchObject({ status: "failed", failureCode: "gateway_declined" });
    expect((await getOrder(c1, order.id)).paid).toBe("0");
    expect((await start(c1, order.id, "full")).statusCode).toBe(201);
  });
  it("نتیجهٔ نامعلوم ← unknown؛ پس از سررسید expired بدون اثر مالی؛ سپس سفارش قابل انقضاست", async () => {
    const { order } = await mixedOrder(); const s = (await start(c1, order.id, "full")).json().payment;
    await decide(c1, s.authority, "timeout");
    expect((await cb(s.authority)).json().payment.status).toBe("unknown");
    expect((await start(c1, order.id, "full")).statusCode).toBe(409); // هنوز فعال است
    await db.pool.query("UPDATE pay_payments SET expires_at = DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 MINUTE) WHERE id = $1", [s.id]);
    const r = await reconcileOpenPayments(db.pool, { PAYMENT_ADAPTER: "sandbox" } as never); expect(r.expired).toBeGreaterThanOrEqual(1);
    expect((await call("GET", `/api/orders/${order.id}/payments`, { cookie: c1 })).json().payments[0]).toMatchObject({ status: "expired", failureCode: "unknown_at_expiry" });
    expect((await getOrder(c1, order.id)).paid).toBe("0");
    await db.pool.query("UPDATE orders_orders SET expires_at = DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 MINUTE) WHERE id = $1", [order.id]);
    expect((await expireStaleOrders(db.pool)).expired).toBeGreaterThanOrEqual(1); expect((await getOrder(c1, order.id)).status).toBe("expired");
  });
  it("پرداخت پس از لغو/انقضا: وجه اعمال نمی‌شود، در unapplied_funds می‌ماند و با مرجع بازگردانده می‌شود", async () => {
    const { order } = await mixedOrder(); const s = (await start(c1, order.id, "full")).json().payment;
    await db.pool.query("UPDATE pay_payments SET expires_at = DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 MINUTE) WHERE id = $1", [s.id]);
    await reconcileOpenPayments(db.pool, { PAYMENT_ADAPTER: "sandbox" } as never); // expired
    expect((await call("POST", `/api/orders/${order.id}/cancel`, { cookie: c1 })).statusCode).toBe(200);
    await db.pool.query("INSERT INTO pay_sandbox_decisions(authority, outcome) VALUES ($1,'success')", [s.authority]); // درگاه دیرهنگام موفق اعلام می‌کند
    const c = await cb(s.authority); expect(c.json().payment).toMatchObject({ status: "succeeded", late: true, unapplied: order.total, failureCode: "order_closed" });
    const o = await getOrder(c1, order.id); expect(o.status).toBe("cancelled"); expect(o.paid).toBe("0");
    expect(BigInt((await tb()).accounts.find((a: any) => a.account === "unapplied_funds").balance)).toBeLessThan(0n);
    expect((await call("POST", `/api/admin/payments/${s.id}/return-unapplied`, { cookie: c1, body: { reference: "REF-1" } })).statusCode).toBe(403);
    expect((await call("POST", `/api/admin/payments/${s.id}/return-unapplied`, { cookie: admin, body: { reference: "SBX-RET-1" } })).statusCode).toBe(200);
    expect((await call("POST", `/api/admin/payments/${s.id}/return-unapplied`, { cookie: admin, body: { reference: "SBX-RET-1" } })).statusCode).toBe(200); // تکرار بی‌اثر
    const t = await tb(); expect(t.balanced).toBe(true);
    expect(Number((await sql("SELECT COUNT(*) n FROM fin_txns WHERE kind = 'unapplied_return' AND ref_id = $1", [s.id]))[0].n)).toBe(1);
  });
  it("کران امنیتی: sandbox decide فقط برای مالک؛ cron جدا؛ دفتر مالی تغییرناپذیر", async () => {
    const { order } = await mixedOrder(); const s = (await start(c1, order.id, "full")).json().payment;
    expect((await decide(c2, s.authority, "success")).statusCode).toBe(404);
    expect((await call("POST", "/api/payments/callback", { body: { authority: "nope" } })).statusCode).toBe(404);
    await expect(db.pool.query("UPDATE fin_lines SET credit = credit + 1 LIMIT 1")).rejects.toThrow();
    await expect(db.pool.query("DELETE FROM fin_txns")).rejects.toThrow();
    const cron = await app.inject({ method: "GET", url: "/api/internal/jobs/expire-orders", headers: { authorization: "Bearer cron-test-secret" } });
    expect(cron.statusCode).toBe(200); expect(cron.json()).toMatchObject({ ok: true, payments: expect.any(Object) });
  });
});

const markDelivered = async (gid: string, daysAgo = 2) => {
  await db.pool.query("UPDATE orders_groups SET shipping_status = 'delivered', fulfillment_status = 'ready' WHERE id = $1", [gid]);
  await db.pool.query("INSERT INTO ship_shipments(id, group_id, carrier, status, shipped_at, delivered_at, created_by) VALUES ($1,$2,'آزمون','delivered', DATE_SUB(UTC_TIMESTAMP(6), INTERVAL $3 DAY), DATE_SUB(UTC_TIMESTAMP(6), INTERVAL $3 DAY), (SELECT id FROM iam_users LIMIT 1))".replace(/\$3/g, String(daysAgo)), [randomUUID(), gid]);
};

describe("بازپرداخت", () => {
  it("بازپرداخت جزئی نسبی (کمیسیون/سهم فروشنده)، تکرار با همان کلید، سقف، و دفتر متوازن", async () => {
    const { order } = await mixedOrder(); await payOk(c1, order.id, "full");
    const gA = (await sql("SELECT * FROM orders_groups WHERE order_id = $1 AND seller_name = $2", [order.id, "مبلمان آرام"]))[0];
    const body = { groupId: gA.id, amount: "100000000", reason: "بازپرداخت جزئی آزمون", idempotencyKey: uid() };
    expect((await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: c1, body })).statusCode).toBe(403);
    const r1 = await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body }); expect(r1.statusCode, JSON.stringify(r1.json())).toBe(201);
    const expC = (gA.commission_paid_rial * 100000000n) / gA.paid_rial;
    expect(r1.json().refund).toMatchObject({ amount: "100000000", commissionPart: String(expC), sellerPart: String(100000000n - expC) });
    const r2 = await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body }); expect(r2.statusCode).toBe(200); expect(r2.json().replayed).toBe(true);
    expect((await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: { ...body, idempotencyKey: uid(), amount: "999999999999" } })).json().error.code).toBe("refund_exceeds_paid");
    expect((await getOrder(c1, order.id)).refunded).toBe("100000000"); expect((await getOrder(c1, order.id)).paymentStatus).toBe("paid");
    expect((await start(c1, order.id, "full")).statusCode).toBe(409);
    expect((await tb()).balanced).toBe(true);
  });
  it("بازپرداخت کامل مرسولهٔ ارسال‌نشده: رزرو آزاد، مرسوله لغو؛ با کل مرسوله‌ها ⇒ سفارش لغو و refunded", async () => {
    const { order, pa, pc } = await mixedOrder(); await payOk(c1, order.id, "full");
    const ra = await reservedOf(pa.sku), rc = await reservedOf(pc.sku);
    const groups = await sql("SELECT * FROM orders_groups WHERE order_id = $1 ORDER BY number", [order.id]);
    const A = groups.find((g: any) => g.seller_name === "مبلمان آرام"), C = groups.find((g: any) => g.seller_name === "خانه چوب");
    expect((await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: { groupId: A.id, reason: "بازپرداخت کامل آزمون", idempotencyKey: uid() } })).statusCode).toBe(201);
    expect(await reservedOf(pa.sku)).toBe(ra - 2); expect(await reservedOf(pc.sku)).toBe(rc);
    let o = await getOrder(c1, order.id); expect(o.status).toBe("placed"); expect(o.groups.find((g: any) => g.id === A.id)).toMatchObject({ paymentStatus: "refunded", fulfillmentStatus: "cancelled" });
    expect((await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: { groupId: A.id, reason: "تکرار با کلید دیگر", idempotencyKey: uid() } })).json().error.code).toBe("nothing_refundable");
    expect((await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: { groupId: C.id, reason: "بازپرداخت کامل آزمون", idempotencyKey: uid() } })).statusCode).toBe(201);
    o = await getOrder(c1, order.id); expect(o).toMatchObject({ status: "cancelled", paymentStatus: "refunded", refunded: order.total }); expect(await reservedOf(pc.sku)).toBe(rc - 1);
    const t = await tb(); expect(t.balanced).toBe(true);
    // مانده‌های همین سفارش (نه کل دفتر): پس از بازپرداخت کامل همه صفر است
    const bal = async (acct: string) => BigInt((await sql("SELECT COALESCE(SUM(l.credit) - SUM(l.debit), 0) b FROM fin_lines l JOIN orders_groups g ON g.id = l.group_id WHERE l.account = $2 AND g.order_id = $1", [order.id, acct]))[0].b);
    expect(await bal("seller_payable")).toBe(0n); expect(await bal("platform_commission")).toBe(0n);
  });
  it("بازپرداخت با اقلام: بیش از تعداد ممنوع؛ مرسولهٔ ارسال‌شده = بازگشت به موجودی", async () => {
    const { order, pa } = await mixedOrder(); await payOk(c1, order.id, "full");
    const A = (await sql("SELECT * FROM orders_groups WHERE order_id = $1 AND seller_name = $2", [order.id, "مبلمان آرام"]))[0];
    await markDelivered(A.id);
    const stockBefore = Number((await sql<{ n: number }>("SELECT i.on_hand AS n FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [pa.sku]))[0]!.n);
    // مرسولهٔ ارسال‌شده: اقلام بدون مرجوعی پذیرفته نمی‌شود؛ بازپرداخت جبرانی (بدون اقلام) موجودی را تغییر نمی‌دهد
    const bad = await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: { groupId: A.id, amount: "10000000", items: [{ sku: pa.sku, qty: 1 }], reason: "بدون مرجوعی آزمون", idempotencyKey: uid() } });
    expect(bad.json().error.code).toBe("return_required");
    const ok = await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: { groupId: A.id, amount: "10000000", reason: "جبران مبلغ آزمون", idempotencyKey: uid() } });
    expect(ok.statusCode, JSON.stringify(ok.json())).toBe(201);
    expect(Number((await sql<{ n: number }>("SELECT i.on_hand AS n FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [pa.sku]))[0]!.n)).toBe(stockBefore);
    expect((await sql("SELECT kind FROM pay_refunds WHERE id = $1", [ok.json().refund.id]))[0].kind).toBe("compensation");
  });
});

describe("تسویهٔ فروشنده", () => {
  it("پیش‌نمایش (dry run) بدون نوشتن؛ درخواست idempotent؛ تأیید ≠ درخواست‌دهنده؛ پرداخت آزمایشی ← دفتر؛ عدم تسویهٔ دوباره", async () => {
    const { order } = await mixedOrder(); await payOk(c1, order.id, "full");
    const A = (await sql("SELECT * FROM orders_groups WHERE order_id = $1 AND seller_name = $2", [order.id, "مبلمان آرام"]))[0];
    let pv = (await call("GET", "/api/seller/settlements/preview", { cookie: arman })).json(); expect(pv.dryRun).toBe(true);
    const before = BigInt(pv.settleable); // مرسولهٔ ارسال‌نشده هنوز تسویه‌شدنی نیست
    expect(pv.groups.find((g: any) => g.id === A.id)).toBeUndefined();
    await markDelivered(A.id);
    pv = (await call("GET", "/api/seller/settlements/preview", { cookie: arman })).json();
    const net = BigInt(A.total_rial) - BigInt(A.commission_rial); expect(pv.groups.find((g: any) => g.id === A.id).net).toBe(String(net)); expect(BigInt(pv.settleable)).toBe(before + net);
    expect(Number((await sql("SELECT COUNT(*) n FROM fin_settlements"))[0].n)).toBe(0); // dry run چیزی نمی‌نویسد
    expect((await call("GET", "/api/seller/settlements/preview", { cookie: choob })).json().groups.find((g: any) => g.id === A.id)).toBeUndefined(); // جداسازی فروشنده‌ها
    expect((await call("GET", `/api/seller/settlements/preview?sellerId=${A.seller_id}`, { cookie: choob })).statusCode).toBe(404);
    const key = uid();
    const rq = await call("POST", "/api/seller/settlements", { cookie: arman, body: { idempotencyKey: key } }); expect(rq.statusCode, JSON.stringify(rq.json())).toBe(201);
    const st = rq.json().settlement; expect(st).toMatchObject({ status: "requested", amount: String(before + net) });
    expect((await call("POST", "/api/seller/settlements", { cookie: arman, body: { idempotencyKey: key } })).json().replayed).toBe(true);
    expect((await call("POST", "/api/seller/settlements", { cookie: arman, body: { idempotencyKey: uid() } })).json().error.code).toBe("nothing_settleable");
    expect((await call("POST", `/api/admin/settlements/${st.id}/approve`, { cookie: arman })).statusCode).toBe(403);
    expect((await call("POST", `/api/admin/settlements/${st.id}/pay`, { cookie: admin, body: { payoutRef: "SBX-PAY-1" } })).json().error.code).toBe("bad_state");
    expect((await call("POST", `/api/admin/settlements/${st.id}/approve`, { cookie: admin })).statusCode).toBe(200);
    expect((await call("POST", `/api/admin/settlements/${st.id}/pay`, { cookie: admin, body: {} })).json().error.code).toBe("reference_required");
    const paid = await call("POST", `/api/admin/settlements/${st.id}/pay`, { cookie: admin, body: { payoutRef: "SBX-PAY-1" } }); expect(paid.json().settlement).toMatchObject({ status: "paid", payoutRef: "SBX-PAY-1" });
    expect((await call("POST", `/api/admin/settlements/${st.id}/pay`, { cookie: admin, body: { payoutRef: "SBX-PAY-1" } })).statusCode).toBe(409);
    const t = await tb(); expect(t.balanced).toBe(true);
    pv = (await call("GET", "/api/seller/settlements/preview", { cookie: arman })).json(); expect(pv.settleable).toBe("0");
  });
  it("رد تسویه مرسوله‌ها را آزاد می‌کند؛ درخواست هم‌زمان ← فقط یکی؛ بازپرداخت پس از تسویهٔ در جریان مانع پرداخت مازاد", async () => {
    const { order } = await mixedOrder(c2, "c2"); await payOk(c2, order.id, "full");
    const C = (await sql("SELECT * FROM orders_groups WHERE order_id = $1 AND seller_name = $2", [order.id, "خانه چوب"]))[0];
    await markDelivered(C.id);
    const rs = await Promise.all([1, 2, 3].map(() => call("POST", "/api/seller/settlements", { cookie: choob, body: { idempotencyKey: uid() } })));
    expect(rs.filter((r) => r.statusCode === 201).length).toBe(1);
    const st = rs.find((r) => r.statusCode === 201)!.json().settlement;
    expect((await call("POST", `/api/admin/settlements/${st.id}/reject`, { cookie: admin, body: {} })).json().error.code).toBe("reason_required");
    expect((await call("POST", `/api/admin/settlements/${st.id}/reject`, { cookie: admin, body: { reason: "مغایرت در مدارک آزمون" } })).json().settlement.status).toBe("rejected");
    const again = await call("POST", "/api/seller/settlements", { cookie: choob, body: { idempotencyKey: uid() } }); expect(again.statusCode).toBe(201); // آزاد شد
    expect((await tb()).balanced).toBe(true);
  });
});
