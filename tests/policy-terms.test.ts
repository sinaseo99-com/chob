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

const setS = async (key: string, value: string) => {
  const head = (await sql("SELECT version v FROM app_settings WHERE skey = $1", [key]))[0];
  const r = await call("PUT", `/api/admin/settings/${key}`, { cookie: admin, body: { expectedVersion: head ? Number(head.v) : 0, value, confirm: true } }); expect(r.statusCode, JSON.stringify(r.json())).toBe(200); return r;
};
const resetKey = async (key: string) => { await db.pool.query("DELETE FROM app_setting_versions WHERE skey = $1", [key]); await db.pool.query("DELETE FROM app_settings WHERE skey = $1", [key]); };
const dayDiff = (a: unknown, b: Date) => Math.round((new Date(a as string).getTime() - b.getTime()) / 86400_000);

describe("دو سیاست زمانی مستقل", () => {
  it("مهلت پرداخت مانده: ثبت با سیاست ۷روزه ← تغییر تنظیم عمومی به ۱ روز ← اولین پرداخت بیعانه؛ همان سفارش ۷ روز می‌گیرد و سفارش بعدی ۱ روز", async () => {
    await setSeller("choob", "deposit_enabled = 1, deposit_bp = 3000");
    await setS("deposit_remaining_due_days", "7"); await setS("deposit_remaining_grace_days", "4"); await setS("deposit_overdue_action", "manual_review");
    const place = async (ck: string, who: string) => { const p = await mk("choob", { price: "100000000" }); await put(ck, p.slug, p.sku, 1); const r = await call("POST", "/api/orders", { cookie: ck, body: { idempotencyKey: uid(), addressId: addr[who] } }); expect(r.statusCode, JSON.stringify(r.json())).toBe(201); return r.json().order.id as string; };
    const oldId = await place(c2, "c2"); // ثبت با سیاست ۷روزه (هنوز بیعانه نپرداخته)
    const cap = (await sql("SELECT terms_captured_at t, terms_remaining_due_days d, terms_remaining_grace_days g, terms_remaining_action a, terms_remaining_ref r, remaining_policy p FROM orders_orders WHERE id = $1", [oldId]))[0];
    expect(cap.t).not.toBeNull(); expect(Number(cap.d)).toBe(7); expect(Number(cap.g)).toBe(4); expect(cap.a).toBe("manual_review"); expect(cap.r).toMatch(/^due@v\d+;grace@v\d+;action@v\d+$/); expect(cap.p, "تا پرداخت بیعانه مهلتی شروع نشده").toBeNull();
    await setS("deposit_remaining_due_days", "1"); await setS("deposit_remaining_grace_days", "0"); await setS("deposit_overdue_action", "notify_only"); // تغییر سیاست عمومی بعد از ثبت
    const newId = await place(c2, "c2"); // سفارش جدید با سیاست جدید
    await payOk(c2, oldId, "deposit"); const t0 = new Date(); await payOk(c2, newId, "deposit");
    const old = (await getOrder(c2, oldId)).remaining, nw = (await getOrder(c2, newId)).remaining;
    expect(dayDiff(old.dueAt, t0), "سررسید از زمان دریافت بیعانه با شرایط پذیرفتهٔ همان سفارش (۷ روز)").toBe(7); expect(dayDiff(old.graceUntil, new Date(old.dueAt))).toBe(4); expect(old.action).toBe("manual_review");
    expect(dayDiff(nw.dueAt, t0)).toBe(1); expect(dayDiff(nw.graceUntil, new Date(nw.dueAt))).toBe(0); expect(nw.action).toBe("notify_only");
    // ردیف سفارش قدیمی همچنان شرایط پذیرفته‌شده را نگه می‌دارد
    expect(Number((await sql("SELECT terms_remaining_due_days d FROM orders_orders WHERE id = $1", [oldId]))[0].d)).toBe(7);
    // نسخهٔ قدیمی: بدون snapshot شرایط (پیش از مهاجرت) به تنظیم مؤثر لحظهٔ پرداخت برمی‌گردد
    const legacy = await place(c2, "c2"); await db.pool.query("UPDATE orders_orders SET terms_captured_at = NULL, terms_remaining_due_days = NULL, terms_remaining_grace_days = NULL, terms_remaining_action = NULL, terms_remaining_ref = NULL WHERE id = $1", [legacy]);
    await setS("deposit_remaining_due_days", "2"); const t1 = new Date(); await payOk(c2, legacy, "deposit"); expect(dayDiff((await getOrder(c2, legacy)).remaining.dueAt, t1)).toBe(2);
    for (const k of ["deposit_remaining_due_days", "deposit_remaining_grace_days", "deposit_overdue_action"]) await resetKey(k); await setSeller("choob", "deposit_enabled = 0, deposit_bp = NULL");
  });
  it("مهلت نگهداشت تسویه: هر مرسوله با snapshot و نسخهٔ تنظیم؛ تغییر بعدی تنظیم، تعهد قبلی را بی‌صدا عوض نمی‌کند؛ ردیف تسویه مهلت اعمال‌شده را نگه می‌دارد", async () => {
    await setSeller("arman", "settlement_enabled = 1, status = 'active'");
    await setS("settlement_hold_days", "7");
    const place = async () => { const pa = await mk("arman", { price: "200000000" }); await put(c1, pa.slug, pa.sku, 1); const o = (await call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: uid(), addressId: addr.c1 } })).json().order; await payOk(c1, o.id, "full"); return await groupOf(o.id, "مبلمان آرام"); };
    const g7 = await place(); expect(Number(g7.hold_days_snapshot)).toBe(7); expect(g7.hold_terms_ref).toMatch(/^hold@v\d+$/);
    await setS("settlement_hold_days", "1"); const g1 = await place(); expect(Number(g1.hold_days_snapshot)).toBe(1); expect(g1.hold_terms_ref).not.toBe(g7.hold_terms_ref);
    await markDelivered(g7.id, 3); await markDelivered(g1.id, 3); // هر دو ۳ روز پیش تحویل شده‌اند
    let pv = (await call("GET", "/api/seller/settlements/preview", { cookie: arman })).json(); const ids = pv.groups.map((x: any) => x.id);
    expect(ids, "مرسولهٔ ۱روزه آماده است").toContain(g1.id); expect(ids, "مرسولهٔ ۷روزه با وجود تنظیم جدید ۱ روز هنوز نگه داشته می‌شود").not.toContain(g7.id);
    expect(pv.groups.find((x: any) => x.id === g1.id)).toMatchObject({ holdDays: 1 });
    await setS("settlement_hold_days", "30"); pv = (await call("GET", "/api/seller/settlements/preview", { cookie: arman })).json(); expect(pv.groups.map((x: any) => x.id), "سیاست ۳۰روزهٔ جدید تعهد مرسولهٔ ۱روزه را عوض نمی‌کند").toContain(g1.id);
    await db.pool.query("UPDATE ship_shipments SET delivered_at = DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 8 DAY) WHERE group_id = $1", [g7.id]); pv = (await call("GET", "/api/seller/settlements/preview", { cookie: arman })).json(); expect(pv.groups.find((x: any) => x.id === g7.id)).toMatchObject({ holdDays: 7 });
    const rq = await reqSettle(arman); expect(rq.statusCode, JSON.stringify(rq.json())).toBe(201);
    const items = await sql("SELECT group_id, hold_days_applied h, hold_terms_ref r FROM fin_settlement_items WHERE settlement_id = $1", [rq.json().settlement.id]);
    expect(items.find((i: any) => i.group_id === g7.id)).toMatchObject({ h: 7, r: g7.hold_terms_ref }); expect(items.find((i: any) => i.group_id === g1.id)).toMatchObject({ h: 1, r: g1.hold_terms_ref });
    const det = (await call("GET", `/api/settlements/${rq.json().settlement.id}`, { cookie: admin })).json(); expect(det.items.find((i: any) => i.groupId === g7.id)).toMatchObject({ holdDays: 7 });
    await resetKey("settlement_hold_days");
  });
});
