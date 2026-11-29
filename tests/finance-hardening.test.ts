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
const payable = async (sid: string) => BigInt((await sql("SELECT COALESCE(SUM(credit)-SUM(debit),0) AS b FROM fin_lines WHERE account='seller_payable' AND seller_id=$1", [sid]))[0].b);

describe("مجوز اجرایی تسویه (فروشندهٔ قدیمی معاف از onboarding است، نه از مجوز/وضعیت)", () => {
  it("settlement_enabled خاموش ⇒ درخواست رد؛ روشن‌کردن لازم است؛ فروشندهٔ معلق رد؛ در میانهٔ راه خاموش‌شدن تأیید/پرداخت را می‌بندد", async () => {
    const { order } = await (async () => { const pa = await mk("arman"); await put(c1, pa.slug, pa.sku, 1); const r = await call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: uid(), addressId: addr.c1 } }); return { order: r.json().order }; })();
    await payOk(c1, order.id, "full"); const A = await groupOf(order.id, "مبلمان آرام"); await markDelivered(A.id);
    await setSeller("arman", "settlement_enabled = 0");
    const pv = (await call("GET", "/api/seller/settlements/preview", { cookie: arman })).json(); expect(pv.settlementAllowed).toBe(false); expect(pv.settleable).toBe("0"); expect(BigInt(pv.eligible)).toBeGreaterThan(0n);
    expect((await reqSettle(arman)).json().error.code).toBe("settlement_disabled");
    await setSeller("arman", "settlement_enabled = 1, status = 'suspended'");
    const pvS = (await call("GET", `/api/admin/sellers/${await armanId()}/settlements/preview`, { cookie: admin })).json(); expect(pvS.settlementAllowed).toBe(false); expect(pvS.blockers).toContain("seller_not_active");
    expect((await reqSettle(arman)).statusCode).toBeGreaterThanOrEqual(400); // فروشندهٔ معلق از مسیر فروشنده هم عبور نمی‌کند
    await setSeller("arman", "status = 'active'");
    const rq = await reqSettle(arman); expect(rq.statusCode, JSON.stringify(rq.json())).toBe(201);
    await setSeller("arman", "settlement_enabled = 0");
    expect((await call("POST", `/api/admin/settlements/${rq.json().settlement.id}/approve`, { cookie: admin })).json().error.code).toBe("settlement_disabled");
    await setSeller("arman", "settlement_enabled = 1");
    expect((await call("POST", `/api/admin/settlements/${rq.json().settlement.id}/approve`, { cookie: admin })).statusCode).toBe(200);
    await setSeller("arman", "settlement_enabled = 0");
    expect((await call("POST", `/api/admin/settlements/${rq.json().settlement.id}/pay`, { cookie: admin, body: { payoutRef: "SBX-X-1" } })).json().error.code).toBe("settlement_disabled");
    expect(await cnt("SELECT COUNT(*) n FROM fin_txns WHERE kind = \'payout\' AND ref_id = $1", [rq.json().settlement.id])).toBe(0);
    await setSeller("arman", "settlement_enabled = 1");
    // پاک‌سازی: پرداخت تا مانده برای تست‌های بعد نماند
    expect((await call("POST", `/api/admin/settlements/${rq.json().settlement.id}/pay`, { cookie: admin, body: { payoutRef: "SBX-X-2" } })).statusCode).toBe(200);
  });
  it("مجوز تسویه فقط با پیش‌نیاز روشن می‌شود و رد بانک آن را می‌بندد (کنترل پیش‌نیاز جدا از اجازهٔ اجرا)", async () => {
    const id = await armanId();
    const v = await call("POST", `/api/admin/sellers/${id}/verifications`, { cookie: admin, body: { kind: "bank", method: "manual", status: "rejected", reason: "حساب نامعتبر آزمون" } }); expect(v.statusCode, JSON.stringify(v.json())).toBe(200);
    expect((await sql("SELECT settlement_enabled e FROM sellers_sellers WHERE id = $1", [id]))[0].e).toBe(0);
    await setSeller("arman", "settlement_enabled = 1, status = 'active'");
  });
});

describe("بازبینی مبلغ و صلاحیت هنگام تأیید/پرداخت", () => {
  it("بازپرداخت پس از درخواست: تأیید ۴۰۹ settlement_stale، به needs_review، آزادشدن مرسوله؛ طلب سفارش نامرتبط جای آن را نمی‌گیرد", async () => {
    const o1 = (await (async () => { const pa = await mk("arman", { price: "200000000" }), pb = await mk("arman", { price: "300000000" }); await put(c1, pa.slug, pa.sku, 1); await put(c1, pb.slug, pb.sku, 1); const r = await call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: uid(), addressId: addr.c1 } }); return r.json().order; })());
    await payOk(c1, o1.id, "full"); const G = await groupOf(o1.id, "مبلمان آرام"); await markDelivered(G.id);
    // سفارش نامرتبط: پرداخت‌شده ولی هنوز تحویل نشده ⇒ طلب دفتری دارد اما قابل‌تسویه نیست
    const o2 = (await (async () => { const pa = await mk("arman", { price: "900000000" }); await put(c2, pa.slug, pa.sku, 1); const r = await call("POST", "/api/orders", { cookie: c2, body: { idempotencyKey: uid(), addressId: addr.c2 } }); return r.json().order; })());
    await payOk(c2, o2.id, "full");
    const id = await armanId(); const before = await payable(id);
    const rq = await reqSettle(arman); expect(rq.statusCode, JSON.stringify(rq.json())).toBe(201); const st = rq.json().settlement;
    expect(st.bankVerificationId === null || typeof st.bankVerificationId === "string").toBe(true);
    expect(BigInt(st.amount)).toBeLessThan(before); // طلب نامرتبط وجود دارد
    expect((await comp(o1.id, G.id)).statusCode).toBe(201); // خالص این مرسوله صفر می‌شود
    const ap = await call("POST", `/api/admin/settlements/${st.id}/approve`, { cookie: admin }); expect(ap.statusCode).toBe(409); expect(ap.json().error.code).toBe("settlement_stale");
    expect((await sql("SELECT status, stale_reason FROM fin_settlements WHERE id = $1", [st.id]))[0]).toMatchObject({ status: "needs_review" });
    expect(await cnt("SELECT COUNT(*) n FROM fin_settlement_items WHERE settlement_id = $1 AND active = 1", [st.id])).toBe(0);
    expect((await call("POST", `/api/admin/settlements/${st.id}/pay`, { cookie: admin, body: { payoutRef: "SBX-STALE" } })).json().error.code).toBe("bad_state");
    expect(await cnt("SELECT COUNT(*) n FROM fin_txns WHERE kind = \'payout\' AND ref_id = $1", [st.id])).toBe(0);
    expect((await call("POST", `/api/admin/settlements/${st.id}/reject`, { cookie: admin, body: { reason: "بازبینی پس از تغییر مبلغ" } })).json().settlement.status).toBe("rejected");
  });
  it("بازپرداخت پس از تأیید و پیش از پرداخت: پرداخت مسدود؛ بازپرداخت پس از پرداخت: بدهی فروشنده و سند تاریخی دست‌نخورده", async () => {
    const mkOrder = async (ck: string, who: string, price: string) => { const pa = await mk("choob", { price }); await put(ck, pa.slug, pa.sku, 1); const r = await call("POST", "/api/orders", { cookie: ck, body: { idempotencyKey: uid(), addressId: addr[who] } }); const o = r.json().order; await payOk(ck, o.id, "full"); const g = await groupOf(o.id, "خانه چوب"); await markDelivered(g.id); return { o, g }; };
    const a = await mkOrder(c1, "c1", "120000000");
    const rq = await reqSettle(choob); expect(rq.statusCode, JSON.stringify(rq.json())).toBe(201);
    expect((await call("POST", `/api/admin/settlements/${rq.json().settlement.id}/approve`, { cookie: admin })).statusCode).toBe(200);
    expect((await comp(a.o.id, a.g.id, "50000000")).statusCode).toBe(201); // خالص جاری تغییر کرد
    const pay = await call("POST", `/api/admin/settlements/${rq.json().settlement.id}/pay`, { cookie: admin, body: { payoutRef: "SBX-RACE-1" } }); expect(pay.json().error.code).toBe("settlement_stale");
    // سفارش دوم: پرداخت کامل تسویه، سپس بازپرداخت ⇒ بدهی
    const b = await mkOrder(c2, "c2", "80000000");
    const r2 = await reqSettle(choob); expect(r2.statusCode).toBe(201);
    await call("POST", `/api/admin/settlements/${r2.json().settlement.id}/approve`, { cookie: admin });
    expect((await call("POST", `/api/admin/settlements/${r2.json().settlement.id}/pay`, { cookie: admin, body: { payoutRef: "SBX-RACE-2" } })).statusCode).toBe(200);
    const txnsBefore = await cnt("SELECT COUNT(*) n FROM fin_txns");
    expect((await comp(b.o.id, b.g.id)).statusCode).toBe(201);
    const pv = (await call("GET", "/api/seller/settlements/preview", { cookie: choob })).json();
    expect(BigInt(pv.debt)).toBeGreaterThan(0n); expect(pv.settleable).toBe("0");
    expect(await cnt("SELECT COUNT(*) n FROM fin_txns")).toBe(txnsBefore + 1); // فقط یک سند جدید؛ سند قبلی بازنویسی نشد
    expect((await tb()).balanced).toBe(true);
  });
  it("دو پرداخت هم‌زمان یک تسویه ⇒ یک سند payout", async () => {
    await setSeller("arman", "settlement_enabled = 1, status = 'active'");
    const pa = await mk("arman", { price: "40000000" }); await put(c2, pa.slug, pa.sku, 1);
    const o = (await call("POST", "/api/orders", { cookie: c2, body: { idempotencyKey: uid(), addressId: addr.c2 } })).json().order; await payOk(c2, o.id, "full");
    await markDelivered((await groupOf(o.id, "مبلمان آرام")).id);
    const rq = await reqSettle(arman); expect(rq.statusCode, JSON.stringify(rq.json())).toBe(201); const sid = rq.json().settlement.id;
    await call("POST", `/api/admin/settlements/${sid}/approve`, { cookie: admin });
    const rs = await Promise.all([1, 2, 3].map((i) => call("POST", `/api/admin/settlements/${sid}/pay`, { cookie: admin, body: { payoutRef: "SBX-D-" + i } })));
    expect(rs.filter((r) => r.statusCode === 200).length).toBe(1);
    expect(Number((await sql("SELECT COUNT(*) n FROM fin_txns WHERE kind = 'payout' AND ref_id = $1", [sid]))[0].n)).toBe(1);
  });
  it("رقابت بازپرداخت و پرداخت تسویه: هیچ‌گاه بیش از استحقاق پرداخت نمی‌شود", async () => {
    for (let round = 0; round < Number(process.env.RACE_ROUNDS ?? 6); round++) {
      const pa = await mk("arman", { price: "60000000" }); await put(c1, pa.slug, pa.sku, 1);
      const o = (await call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: uid(), addressId: addr.c1 } })).json().order; await payOk(c1, o.id, "full");
      const g = await groupOf(o.id, "مبلمان آرام"); await markDelivered(g.id);
      const rq = await reqSettle(arman); if (rq.statusCode !== 201) continue; const sid = rq.json().settlement.id;
      await call("POST", `/api/admin/settlements/${sid}/approve`, { cookie: admin });
      const doPay = () => call("POST", `/api/admin/settlements/${sid}/pay`, { cookie: admin, body: { payoutRef: "SBX-C-" + round } });
      const [rf, py] = round % 2 ? (await Promise.all([doPay(), comp(o.id, g.id)])).reverse() as [any, any] : await Promise.all([comp(o.id, g.id), doPay()]);
      expect(rf.statusCode).toBe(201);
      const st = (await sql("SELECT status FROM fin_settlements WHERE id = $1", [sid]))[0].status;
      if (st === "paid") { // پرداخت زودتر قفل را گرفته: دقیقاً یک سند payout با همان مبلغ؛ بازپرداخت پس از آن بدهی ثبت می‌کند
        expect(await cnt("SELECT COUNT(*) n FROM fin_txns WHERE kind = 'payout' AND ref_id = $1", [sid])).toBe(1);
        expect(BigInt((await sql("SELECT COALESCE(SUM(debit),0) d FROM fin_lines WHERE txn_id = (SELECT id FROM fin_txns WHERE kind = 'payout' AND ref_id = $1)", [sid]))[0].d)).toBe(BigInt((await sql("SELECT amount_rial a FROM fin_settlements WHERE id = $1", [sid]))[0].a));
      } else { expect(py.json().error.code).toBe("settlement_stale"); expect(st).toBe("needs_review"); expect(await cnt("SELECT COUNT(*) n FROM fin_txns WHERE kind = \'payout\' AND ref_id = $1", [sid])).toBe(0); }
      // پاک‌سازی بدهی برای دور بعد: اعتبار دستی نمی‌دهیم؛ فقط دور بعد با درخواست جدید ادامه می‌یابد
    }
    expect((await tb()).balanced).toBe(true);
  });
  it("مرجوعی باز، مغایرت رفع‌نشده و مهلت نگهداشت مرسوله را از تسویه کنار می‌گذارند", async () => {
    await setSeller("choob", "settlement_enabled = 1, status = 'active'");
    const pa = await mk("choob", { price: "30000000" }); await put(c1, pa.slug, pa.sku, 2);
    const o = (await call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: uid(), addressId: addr.c1 } })).json().order; await payOk(c1, o.id, "full");
    const g = await groupOf(o.id, "خانه چوب"); await markDelivered(g.id, 3);
    const inPv = async () => (await call("GET", "/api/seller/settlements/preview", { cookie: choob })).json().groups.some((x: any) => x.id === g.id);
    expect(await inPv()).toBe(true);
    const rt = await call("POST", `/api/orders/${o.id}/returns`, { cookie: c1, body: { groupId: g.id, idempotencyKey: uid(), reason: "مغایرت با توضیح", items: [{ sku: pa.sku, qty: 1 }] } }); expect(rt.statusCode).toBe(201);
    expect(await inPv()).toBe(false);
    await call("POST", `/api/panel/returns/${rt.json().return.id}/reject`, { cookie: choob, body: { note: "کالای سالم است" } });
    expect(await inPv()).toBe(true);
    const nt = await call("POST", `/api/panel/orders/${o.id}/notes`, { cookie: admin, body: { groupId: g.id, kind: "discrepancy", body: "کسری تعداد هنگام تحویل" } }); expect(nt.statusCode, JSON.stringify(nt.json())).toBe(201);
    expect(await inPv()).toBe(false);
    expect((await call("POST", `/api/admin/discrepancies/${nt.json().id}/resolve`, { cookie: choob, body: { resolution: "رسیدگی شد" } })).statusCode).toBe(403);
    expect((await call("POST", `/api/admin/discrepancies/${nt.json().id}/resolve`, { cookie: admin, body: { resolution: "کسری جبران شد" } })).statusCode).toBe(200);
    expect(await inPv()).toBe(true);
    // مهلت نگهداشت: تنظیم proposed اثر ندارد؛ confirmed اثر دارد (۷ روز > ۳ روز از تحویل)
    const put1 = await call("PUT", "/api/admin/settings/settlement_hold_days", { cookie: admin, body: { expectedVersion: 0, value: "7" } }); expect(put1.statusCode).toBe(200);
    expect(await inPv()).toBe(true);
    const put2 = await call("PUT", "/api/admin/settings/settlement_hold_days", { cookie: admin, body: { expectedVersion: 1, value: "7", confirm: true } }); expect(put2.statusCode).toBe(200);
    expect(await inPv()).toBe(false);
    expect((await call("PUT", "/api/admin/settings/settlement_hold_days", { cookie: admin, body: { expectedVersion: 1, value: "1", confirm: true } })).json().error.code).toBe("version_conflict");
    expect((await call("PUT", "/api/admin/settings/settlement_hold_days", { cookie: admin, body: { expectedVersion: 2, value: "-3", confirm: true } })).statusCode).toBe(400);
    expect((await call("PUT", "/api/admin/settings/settlement_hold_days", { cookie: arman, body: { expectedVersion: 2, value: "0", confirm: true } })).statusCode).toBe(403);
    await call("PUT", "/api/admin/settings/settlement_hold_days", { cookie: admin, body: { expectedVersion: 2, value: "0", confirm: true } });
    expect(await inPv()).toBe(true);
  });
});

describe("سفارش چندفروشنده و idempotency", () => {
  it("بازپرداخت کامل یک مرسوله پرداخت ماندهٔ مرسولهٔ معتبر فروشندهٔ دیگر را نمی‌بندد", async () => {
    await setSeller("choob", "deposit_enabled = 1, deposit_bp = 3000");
    const pa = await mk("arman", { price: "200000000" }), pc = await mk("choob", { price: "100000000" }); await put(c2, pa.slug, pa.sku, 1); await put(c2, pc.slug, pc.sku, 1);
    const o = (await call("POST", "/api/orders", { cookie: c2, body: { idempotencyKey: uid(), addressId: addr.c2 } })).json().order; await payOk(c2, o.id, "deposit");
    const A = await groupOf(o.id, "مبلمان آرام"), C = await groupOf(o.id, "خانه چوب");
    expect((await comp(o.id, A.id)).statusCode).toBe(201); // مرسولهٔ آرام کامل بازپرداخت شد (و لغو)
    const od = await getOrder(c2, o.id); expect(od.status).toBe("placed");
    const opt = od.paymentOptions.find((x: any) => x.kind === "remaining"); expect(opt, JSON.stringify(od.paymentOptions)).toBeTruthy();
    expect(BigInt(opt.amount)).toBe(BigInt(C.total_rial) - BigInt((await sql("SELECT paid_rial p FROM orders_groups WHERE id = $1", [C.id]))[0].p));
    await payOk(c2, o.id, "remaining");
    const C2 = (await sql("SELECT * FROM orders_groups WHERE id = $1", [C.id]))[0]; expect(C2.payment_status).toBe("paid"); expect(String(C2.paid_rial)).toBe(String(C.total_rial));
    const A2 = (await sql("SELECT * FROM orders_groups WHERE id = $1", [A.id]))[0]; expect(String(A2.paid_rial)).toBe(String(A2.refunded_rial)); // مرسولهٔ بازپرداخت‌شده چیزی دریافت نکرد
    await setSeller("choob", "deposit_enabled = 0, deposit_bp = NULL");
  });
  it("کلید یکسان با payload متفاوت: تعارض صریح (پرداخت/بازپرداخت/مرجوعی)", async () => {
    const pa = await mk("arman", { price: "70000000" }); await put(c1, pa.slug, pa.sku, 2);
    const o = (await call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: uid(), addressId: addr.c1 } })).json().order;
    const k = uid(); expect((await start(c1, o.id, "deposit", k)).statusCode).toBe(201);
    expect((await start(c1, o.id, "full", k)).json().error.code).toBe("idempotency_conflict");
    expect((await start(c1, o.id, "deposit", k)).json().replayed).toBe(true);
  });
});
