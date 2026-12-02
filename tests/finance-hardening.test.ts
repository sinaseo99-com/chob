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
    expect(await inPv(), "مرسولهٔ ثبت‌شده پیش از سیاست جدید، تعهد (snapshot) قبلی را نگه می‌دارد").toBe(true);
    { const pb = await mk("choob", { price: "30000000" }); await put(c1, pb.slug, pb.sku, 1);
      const o2 = (await call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: uid(), addressId: addr.c1 } })).json().order; await payOk(c1, o2.id, "full");
      const g2 = await groupOf(o2.id, "خانه چوب"); await markDelivered(g2.id, 3); expect(Number(g2.hold_days_snapshot)).toBe(7);
      expect((await call("GET", "/api/seller/settlements/preview", { cookie: choob })).json().groups.some((x: any) => x.id === g2.id), "سفارش جدید با مهلت ۷روزه هنوز نگه داشته می‌شود").toBe(false); }
    expect((await call("PUT", "/api/admin/settings/settlement_hold_days", { cookie: admin, body: { expectedVersion: 1, value: "1", confirm: true } })).json().error.code).toBe("version_conflict");
    expect((await call("PUT", "/api/admin/settings/settlement_hold_days", { cookie: admin, body: { expectedVersion: 2, value: "-3", confirm: true } })).statusCode).toBe(400);
    expect((await call("PUT", "/api/admin/settings/settlement_hold_days", { cookie: arman, body: { expectedVersion: 2, value: "0", confirm: true } })).statusCode).toBe(403);
    await call("PUT", "/api/admin/settings/settlement_hold_days", { cookie: admin, body: { expectedVersion: 2, value: "0", confirm: true } });
    expect(await inPv()).toBe(true);
  });
});

describe("تنظیمات نسخه‌دار: پیشنهاد، جاری و زمان‌بندی‌شده مستقل‌اند", () => {
  const PUT = (body: object) => call("PUT", "/api/admin/settings/settlement_hold_days", { cookie: admin, body });
  const view = async () => (await call("GET", "/api/admin/settings", { cookie: admin })).json().settings.find((x: any) => x.key === "settlement_hold_days");
  const head = async () => Number((await sql("SELECT version v FROM app_settings WHERE skey = 'settlement_hold_days'"))[0].v);
  it("پیشنهاد ۳ روز مقدار جاری ۷ را نمی‌پوشاند؛ تأییدِ آینده تا موعد اثر ندارد؛ offset درست به UTC می‌رود؛ snapshot تسویه تغییر نمی‌کند", async () => {
    let r = await PUT({ expectedVersion: await head(), value: "7", confirm: true }); expect(r.statusCode, JSON.stringify(r.json())).toBe(200);
    expect(r.json().currentValue).toBe("7");
    // پیشنهاد
    r = await PUT({ expectedVersion: await head(), value: "3" }); expect(r.statusCode).toBe(200); expect(r.json().currentValue).toBe("7");
    let v = await view(); expect(v.current.value).toBe("7"); expect(v.proposed.value).toBe("3"); expect(v.value).toBe("7"); expect(v.status).toBe("confirmed");
    // سفارش تحویل‌شده و درخواست تسویه با snapshot مهلت ۷ روز
    const pa = await mk("arman", { price: "200000000" }); await put(c1, pa.slug, pa.sku, 1);
    const o = (await call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: uid(), addressId: addr.c1 } })).json().order; await payOk(c1, o.id, "full");
    const G = await groupOf(o.id, "مبلمان آرام"); await markDelivered(G.id, 10);
    const rq = await reqSettle(arman); expect(rq.statusCode, JSON.stringify(rq.json())).toBe(201); const st = rq.json().settlement; expect(st.holdDaysSnapshot).toBe(7);
    const grpBefore = (await sql("SELECT total_rial t, paid_rial p FROM orders_groups WHERE id = $1", [G.id]))[0];
    // تأیید برای آینده (با offset +03:30): مقدار جاری ۷ می‌ماند و زمان به UTC تبدیل می‌شود
    const when = new Date(Date.now() + 2 * 86400_000); const pad = (n: number) => String(n).padStart(2, "0");
    const local = new Date(when.getTime() + 3.5 * 3600_000); const iso = `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}+03:30`;
    r = await PUT({ expectedVersion: await head(), value: "3", confirm: true, effectiveFrom: iso }); expect(r.statusCode, JSON.stringify(r.json())).toBe(200);
    expect(r.json().currentValue).toBe("7"); expect(new Date(r.json().effectiveFrom).getTime()).toBe(Math.floor(when.getTime() / 1000) * 1000);
    v = await view(); expect(v.current.value).toBe("7"); expect(v.scheduled).toHaveLength(1); expect(v.scheduled[0].value).toBe("3"); expect(v.scheduled[0].effectiveFrom).toBe(new Date(Math.floor(when.getTime() / 1000) * 1000).toISOString());
    // تبدیل ثابت و معلوم: ۱۲:۰۰+۰۳:۳۰ = ۰۸:۳۰Z
    r = await PUT({ expectedVersion: await head(), value: "5", confirm: true, effectiveFrom: "2031-01-01T12:00:00+03:30" }); expect(r.statusCode).toBe(200);
    expect(new Date((await sql("SELECT effective_from e FROM app_setting_versions WHERE skey = 'settlement_hold_days' AND svalue = '5'"))[0].e).toISOString()).toBe("2031-01-01T08:30:00.000Z");
    // رسیدن موعد نسخهٔ زمان‌بندی‌شده: مقدار جاری ۳ می‌شود
    // (زمان را جلو می‌بریم: نسخهٔ ۷ را به ۵ روز قبل و موعد نسخهٔ ۳ را به یک دقیقه قبل می‌بریم)
    await db.pool.query("UPDATE app_setting_versions SET effective_from = DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 5 DAY) WHERE skey = 'settlement_hold_days' AND svalue IN ('7','0') AND status = 'confirmed'");
    await db.pool.query("UPDATE app_setting_versions SET effective_from = DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 MINUTE) WHERE skey = 'settlement_hold_days' AND svalue = '3' AND status = 'confirmed'");
    v = await view(); expect(v.current.value).toBe("3"); expect(v.scheduled.map((x: any) => x.value)).toEqual(["5"]);
    // سیاست جدید snapshot قبلی تسویه و ارقام سفارش را بازنویسی نمی‌کند
    const stNow = (await sql("SELECT hold_days_snapshot h, amount_rial a FROM fin_settlements WHERE id = $1", [st.id]))[0]; expect(Number(stNow.h)).toBe(7); expect(String(stNow.a)).toBe(st.amount);
    expect((await sql("SELECT total_rial t, paid_rial p FROM orders_groups WHERE id = $1", [G.id]))[0]).toEqual(grpBefore);
    // نسخه‌ها هیچ‌گاه حذف نمی‌شوند
    expect(Number((await sql("SELECT COUNT(*) n FROM app_setting_versions WHERE skey = 'settlement_hold_days'"))[0].n)).toBeGreaterThanOrEqual(6);
    // پاک‌سازی: مقدار جاری را به ۰ برگردان تا آزمون‌های بعدی تغییر نکنند
    await db.pool.query("DELETE FROM app_setting_versions WHERE skey = 'settlement_hold_days' AND (effective_from > UTC_TIMESTAMP(6) OR status = 'proposed')");
    r = await PUT({ expectedVersion: await head(), value: "0", confirm: true }); expect(r.statusCode).toBe(200);
  });
});

describe("تنظیمات متصل به رفتار واقعی: مهلت مانده، تمدید، تأخیر، نصب، اشتراک", () => {
  const setS = async (key: string, value: string, confirm = true, effectiveFrom?: string) => {
    const head = (await sql("SELECT version v FROM app_settings WHERE skey = $1", [key]))[0]; const r = await call("PUT", `/api/admin/settings/${key}`, { cookie: admin, body: { expectedVersion: head ? Number(head.v) : 0, value, confirm, ...(effectiveFrom ? { effectiveFrom } : {}) } });
    return r;
  };
  const dep = async (ck: string, who: string) => { const p = await mk("choob", { price: "100000000" }); await put(ck, p.slug, p.sku, 1); const o = (await call("POST", "/api/orders", { cookie: ck, body: { idempotencyKey: uid(), addressId: addr[who] } })).json().order; await payOk(ck, o.id, "deposit"); return o.id as string; };
  it("مهلت پرداخت مانده از تنظیم تأییدشده snapshot می‌شود؛ پیشنهاد و تغییر بعدی اثری روی سفارش قبلی ندارند", async () => {
    await setSeller("choob", "deposit_enabled = 1, deposit_bp = 3000");
    const none = await dep(c2, "c2"); expect((await getOrder(c2, none)).remaining).toBeNull(); // بدون تنظیم: مهلتی اختراع نمی‌شود
    expect((await setS("deposit_remaining_due_days", "10", false)).statusCode).toBe(200);
    const o1 = await dep(c2, "c2"); expect((await getOrder(c2, o1)).remaining).toBeNull(); // «پیشنهاد» اثر ندارد
    expect((await setS("deposit_remaining_due_days", "10", true)).statusCode).toBe(200);
    expect((await setS("deposit_remaining_grace_days", "5", false)).statusCode).toBe(200); expect((await setS("deposit_remaining_grace_days", "5", true)).statusCode).toBe(200);
    const o2 = await dep(c2, "c2"); const r2 = (await getOrder(c2, o2)).remaining; expect(r2.state).toBe("pending"); expect(r2.action).toBe("manual_review"); expect(r2.depositForfeited).toBe(false);
    expect(Math.round((new Date(r2.dueAt).getTime() - Date.now()) / 86400_000)).toBe(10); expect(Math.round((new Date(r2.graceUntil).getTime() - new Date(r2.dueAt).getTime()) / 86400_000)).toBe(5);
    expect((await setS("deposit_remaining_due_days", "3", true)).statusCode).toBe(200); // سیاست جدید
    expect((await getOrder(c2, o2)).remaining.dueAt).toBe(r2.dueAt); // سفارش قبلی دست‌نخورده
    const o3 = await dep(c2, "c2"); expect(Math.round((new Date((await getOrder(c2, o3)).remaining.dueAt).getTime() - Date.now()) / 86400_000)).toBe(3);
  });
  it("تأخیر: pending → grace → overdue با job؛ بیعانه ضبط و سفارش لغو نمی‌شود؛ پرداخت مانده همچنان ممکن؛ تمدید فقط مدیر و با دلیل", async () => {
    const { processOverdueRemaining } = await import("../src/orders/remaining.js");
    const id = await dep(c2, "c2"); const before = await getOrder(c2, id); const day = 86400_000; const due = new Date(before.remaining.dueAt).getTime();
    expect(await processOverdueRemaining(db.pool, { now: new Date(due - day) })).toMatchObject({ grace: 0, overdue: 0 });
    const g1 = await processOverdueRemaining(db.pool, { now: new Date(due + day) }); expect(g1.grace).toBeGreaterThanOrEqual(1);
    expect((await sql("SELECT remaining_state s FROM orders_orders WHERE id = $1", [id]))[0].s).toBe("grace"); // وضعیت ذخیره‌شدهٔ job (ساعت شبیه‌سازی‌شده)
    await processOverdueRemaining(db.pool, { now: new Date(new Date(before.remaining.graceUntil).getTime() + day) });
    const od = await getOrder(c2, id); expect((await sql("SELECT remaining_state s FROM orders_orders WHERE id = $1", [id]))[0].s).toBe("overdue"); expect(od.status).toBe("placed"); expect(od.paid).toBe(before.paid); expect(od.paymentOptions.some((x: any) => x.kind === "remaining")).toBe(true);
    expect(await cnt("SELECT COUNT(*) n FROM fin_txns WHERE kind = 'forfeit' OR kind = 'deposit_forfeit'")).toBe(0);
    const list = (await call("GET", "/api/admin/orders/remaining-overdue", { cookie: admin })).json().orders; expect(list.find((x: any) => x.id === id)).toMatchObject({ state: "overdue", needsReview: true });
    expect((await call("GET", "/api/admin/orders/remaining-overdue", { cookie: c2 })).statusCode).toBe(403);
    expect((await call("POST", `/api/admin/orders/${id}/extend-remaining`, { cookie: c2, body: { days: 3, reason: "درخواست مشتری" } })).statusCode).toBe(403);
    expect((await call("POST", `/api/admin/orders/${id}/extend-remaining`, { cookie: admin, body: { days: 3, reason: "x" } })).statusCode).toBe(400);
    const ex = await call("POST", `/api/admin/orders/${id}/extend-remaining`, { cookie: admin, body: { days: 3, reason: "هماهنگی با مشتری برای پرداخت" } }); expect(ex.statusCode, JSON.stringify(ex.json())).toBe(200);
    const after = await getOrder(c2, id); expect(after.remaining.state).toBe("pending"); expect(after.remaining.extendedDays).toBe(3);
    await payOk(c2, id, "remaining"); const done = await getOrder(c2, id); expect(done.paymentStatus).toBe("paid"); expect(done.remaining).toBeNull();
  });
  it("حالت notify_only: فقط رویداد ثبت می‌شود و صف بازبینی نمی‌سازد", async () => {
    const { processOverdueRemaining } = await import("../src/orders/remaining.js");
    expect((await setS("deposit_overdue_action", "notify_only", true)).statusCode).toBe(200);
    const id = await dep(c2, "c2"); const r = (await getOrder(c2, id)).remaining; expect(r.action).toBe("notify_only");
    await processOverdueRemaining(db.pool, { now: new Date(new Date(r.graceUntil).getTime() + 86400_000) });
    const e = (await call("GET", "/api/admin/orders/remaining-overdue", { cookie: admin })).json().orders.find((x: any) => x.id === id); expect(e.needsReview).toBe(false);
    expect(Number((await sql("SELECT COUNT(*) n FROM ops_audit_log WHERE action = 'order.remaining_overdue' AND entity_id = $1", [id]))[0].n)).toBe(1);
    expect((await setS("deposit_overdue_action", "manual_review", true)).statusCode).toBe(200);
  });
  it("نصب: ارائه‌نشده رد؛ بدون شرایط آماده نیست؛ استعلامی/قیمت ثابت با snapshot سفارش و تسویه؛ تغییر بعدی سفارش را عوض نمی‌کند", async () => {
    const place = async (installation: boolean) => { const p = await mk("arman", { price: "100000000" }); await put(c1, p.slug, p.sku, 1); return call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: uid(), addressId: addr.c1, installation } }); };
    let r = await place(true); expect(r.statusCode).toBe(409); expect(r.json().error.code).toBe("installation_not_offered");
    expect((await setS("installation_policy", "inquiry_required", true)).statusCode).toBe(200);
    expect((await call("GET", "/api/installation-policy")).json().installation.policy).toBe("not_offered"); // شرایط ندارد
    r = await place(true); expect(r.json().error.code).toBe("installation_not_ready");
    expect((await setS("installation_terms", "نصب با هماهنگی فروشنده و در محل مشتری انجام می‌شود.", true)).statusCode).toBe(200);
    const pol = (await call("GET", "/api/installation-policy")).json().installation; expect(pol).toMatchObject({ policy: "inquiry_required", priceRial: null, collectedByPlatform: false }); expect(pol.terms).toContain("نصب با هماهنگی");
    r = await place(true); expect(r.statusCode, JSON.stringify(r.json())).toBe(201); const o = r.json().order; expect(o.installation).toMatchObject({ policy: "inquiry_required", priceRial: null, chargedInOrder: false });
    expect((await setS("installation_terms", "شرایط جدید نصب و هماهنگی نهایی طبق قرارداد.", true)).statusCode).toBe(200);
    expect((await getOrder(c1, o.id)).installation.terms).toContain("نصب با هماهنگی"); // snapshot قبلی ثابت
    expect(BigInt(o.total)).toBe(BigInt(o.subtotal) + BigInt(o.shipping) - BigInt(o.discount)); // مبلغ سفارش با نصب تغییر نکرده
    // تسویه: snapshot نصب
    await payOk(c1, o.id, "full"); const G = await groupOf(o.id, "مبلمان آرام"); await markDelivered(G.id, 10);
    const rq = await reqSettle(arman); expect(rq.statusCode, JSON.stringify(rq.json())).toBe(201); expect(rq.json().settlement.installationSnapshot).toMatchObject({ collectedByPlatform: false }); expect(rq.json().settlement.installationSnapshot.orders.inquiry_required).toBeGreaterThanOrEqual(1);
    // قیمت ثابت: بدون قیمت آماده نیست؛ با قیمت snapshot می‌شود
    expect((await setS("installation_policy", "fixed_price", true)).statusCode).toBe(200);
    expect((await call("GET", "/api/installation-policy")).json().installation.policy).toBe("not_offered");
    expect((await setS("installation_price_rial", "20000000", false)).statusCode).toBe(200); // پیشنهاد: اثر ندارد
    expect((await call("GET", "/api/installation-policy")).json().installation.policy).toBe("not_offered");
    expect((await setS("installation_price_rial", "20000000", true)).statusCode).toBe(200);
    r = await place(true); expect(r.statusCode).toBe(201); expect(r.json().order.installation).toMatchObject({ policy: "fixed_price", priceRial: "20000000" });
  });
  it("اشتراک: فعال‌سازی به‌ظاهر موفق ممنوع تا زیرساخت ساخته شود؛ پیشنهاد اثر ندارد؛ مالی بدون تأیید فعال نمی‌شود", async () => {
    const on = await setS("subscription_sales_enabled", "on", true); expect(on.statusCode).toBe(409); expect(on.json().error.code).toBe("infrastructure_missing");
    const view = async (k: string) => (await call("GET", "/api/admin/settings", { cookie: admin })).json().settings.find((x: any) => x.key === k);
    expect((await view("subscription_sales_enabled")).current).toBeNull(); expect((await view("subscription_sales_enabled")).blocked.reason).toBe("infrastructure_missing");
    expect((await setS("subscription_sales_enabled", "on", false)).statusCode).toBe(200); expect((await view("subscription_sales_enabled")).current).toBeNull();
    const { subscriptionSalesEnabled } = await import("../src/settings/service.js"); expect(await subscriptionSalesEnabled(db.pool)).toBe(false);
    expect((await setS("deposit_remaining_due_days", "9", false)).statusCode).toBe(200); expect((await view("deposit_remaining_due_days")).current.value).toBe("3"); expect((await view("deposit_remaining_due_days")).proposed.value).toBe("9"); expect((await view("deposit_remaining_due_days")).financial).toBe(true);
  });
});

describe("گزارش فروش مدیر از دادهٔ واقعی", () => {
  it("اعداد با دیتابیس برابرند؛ بازهٔ نامعتبر رد؛ فقط مدیر", async () => {
    expect((await call("GET", "/api/admin/reports/sales", { cookie: arman })).statusCode).toBe(403);
    expect((await call("GET", "/api/admin/reports/sales?from=2030-01-02&to=2030-01-01", { cookie: admin })).statusCode).toBe(400);
    expect((await call("GET", "/api/admin/reports/sales?from=2020-01-01&to=2025-01-01", { cookie: admin })).json().error.code).toBe("range_too_long");
    const t = new Date(); const ymd = (d: Date) => d.toISOString().slice(0, 10); const to = ymd(new Date(t.getTime() + 86400_000)), from = ymd(new Date(t.getTime() - 5 * 86400_000));
    const r = await call("GET", `/api/admin/reports/sales?from=${from}&to=${to}`, { cookie: admin }); expect(r.statusCode, JSON.stringify(r.json())).toBe(200); const j = r.json();
    const q = (await sql("SELECT COALESCE(SUM(paid_rial),0) p, COALESCE(SUM(refunded_rial),0) f, COUNT(*) n FROM orders_orders"))[0];
    expect(j.money.paid).toBe(String(q.p)); expect(j.money.refunded).toBe(String(q.f)); expect(j.orders.total).toBe(Number(q.n)); expect(BigInt(j.money.net)).toBe(BigInt(q.p) - BigInt(q.f));
    const cm = (await sql("SELECT COALESCE(SUM(commission_paid_rial - commission_refunded_rial),0) c FROM orders_groups"))[0].c; expect(j.money.platformCommission).toBe(String(cm));
    expect(j.sellers.length).toBeGreaterThan(0); expect(j.daily.reduce((n: number, d: any) => n + d.orders, 0)).toBe(Number(q.n)); expect(j.topProducts.length).toBeGreaterThan(0);
    expect(BigInt(j.sellers.reduce((n: bigint, x: any) => n + BigInt(x.paid), 0n))).toBeLessThanOrEqual(BigInt(q.p));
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
