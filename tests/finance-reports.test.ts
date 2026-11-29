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
  db = await freshDb("finreports"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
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

describe("گزارش مالی پنل: دفتر و خلاصه با محدودهٔ دسترسی", () => {
  it("دفتر کل: ادمین همه‌چیز را می‌بیند؛ فروشنده فقط ردیف‌های خودش (بدون حساب‌های پلتفرمی)؛ فروشندهٔ دیگر/مشتری/ناشناس رد", async () => {
    const { order } = await mixedOrder(); await payOk(c1, order.id, "full");
    const all = (await call("GET", "/api/finance/ledger", { cookie: admin })).json();
    expect(all.entries.length).toBeGreaterThan(0);
    const e = all.entries.find((x: any) => x.kind === "payment" && x.order === order.number); expect(e).toBeTruthy();
    expect(e.lines.map((l: any) => l.account).sort()).toEqual(expect.arrayContaining(["gateway_funds", "seller_payable", "platform_commission"]));
    expect(e.debit).toBe(e.credit); // سند متوازن
    const mine = (await call("GET", "/api/finance/ledger", { cookie: arman })).json();
    const me = mine.entries.find((x: any) => x.order === order.number); expect(me).toBeTruthy();
    const aid0 = await armanId(), cid0 = await choobId();
    expect(me.lines.length).toBeGreaterThan(0);
    expect(me.lines.every((l: any) => l.sellerId === aid0)).toBe(true); // فقط ردیف‌های خودش، هیچ حساب پلتفرمی/فروشندهٔ دیگر
    expect(me.lines.some((l: any) => l.account === "gateway_funds" || l.account === "platform_commission")).toBe(false);
    const other = (await call("GET", "/api/finance/ledger", { cookie: choob })).json();
    for (const en of other.entries) for (const l of en.lines) expect(l.sellerId).toBe(cid0); // فروشندهٔ دیگر هرگز ردیف آرام را نمی‌بیند
    const aid = await armanId();
    expect((await call("GET", `/api/finance/ledger?sellerId=${aid}`, { cookie: choob })).statusCode).toBe(404);
    expect((await call("GET", "/api/finance/ledger", { cookie: c1 })).statusCode).toBeGreaterThanOrEqual(400);
    expect((await call("GET", "/api/finance/ledger")).statusCode).toBe(401);
  });
  it("خلاصهٔ مالی: پلتفرم متوازن؛ فروشنده held/eligible/settleable/inFlight/paidOut جدا و فقط مال خودش", async () => {
    const p = (await call("GET", "/api/finance/summary", { cookie: admin })).json();
    expect(p.scope).toBe("platform"); expect(p.balanced).toBe(true);
    expect(BigInt(p.sellerPayable)).toBeGreaterThan(0n); expect(BigInt(p.platformCommission)).toBeGreaterThan(0n);
    const s = (await call("GET", "/api/finance/summary", { cookie: arman })).json();
    expect(s.scope).toBe("seller"); for (const k of ["held", "eligible", "settleable", "inFlight", "paidOut", "debt"]) expect(typeof s[k]).toBe("string");
    expect((await call("GET", `/api/finance/summary?sellerId=${await choobId()}`, { cookie: arman })).statusCode).toBe(404);
    expect((await call("GET", "/api/finance/summary", { cookie: c1 })).statusCode).toBeGreaterThanOrEqual(400);
  });
  it("وجه اعمال‌نشده: فقط ادمین می‌بیند", async () => {
    expect((await call("GET", "/api/admin/finance/unapplied", { cookie: admin })).statusCode).toBe(200);
    expect((await call("GET", "/api/admin/finance/unapplied", { cookie: arman })).statusCode).toBeGreaterThanOrEqual(400);
  });
  it("جزئیات تسویه: ادمین و فروشندهٔ صاحب می‌بینند؛ فروشندهٔ دیگر ۴۰۴؛ مشتری/ناشناس رد", async () => {
    const aid = await armanId(); const id = randomUUID();
    await db.pool.query("INSERT INTO fin_settlements(id, seller_id, amount_rial, idempotency_key, requested_by, status) VALUES ($1,$2,$3,$4,(SELECT id FROM iam_users LIMIT 1),'requested')", [id, aid, 1000, "k-" + uid().slice(0, 12)]);
    expect((await call("GET", `/api/settlements/${id}`, { cookie: admin })).statusCode).toBe(200);
    const mine = await call("GET", `/api/settlements/${id}`, { cookie: arman }); expect(mine.statusCode).toBe(200); expect(mine.json().settlement.sellerSlug).toBe("arman");
    expect((await call("GET", `/api/settlements/${id}`, { cookie: choob })).statusCode).toBe(404);
    expect((await call("GET", `/api/settlements/${id}`, { cookie: c1 })).statusCode).toBe(404);
    expect((await call("GET", `/api/settlements/${id}`)).statusCode).toBe(401);
    expect((await call("GET", `/api/settlements/not-a-uuid`, { cookie: admin })).statusCode).toBe(404);
  });
  it("گروه سفارش: due/sellerNet/expectedNet از سرور می‌آید و با مقادیر پرداخت سازگار است", async () => {
    const { order } = await mixedOrder(); await payOk(c1, order.id, "full");
    const list = (await call("GET", "/api/panel/orders", { cookie: admin })).json().orders.find((o: any) => o.id === order.id);
    for (const g of list.groups) {
      expect(g.due).toBe("0"); expect(BigInt(g.sellerNet)).toBe(BigInt(g.paid) - BigInt(g.commissionPaid) + BigInt(g.commissionRefunded) - BigInt(g.refunded));
      expect(BigInt(g.expectedNet)).toBe(BigInt(g.total) - BigInt(g.commission.rial));
    }
    // مشتری هرگز کمیسیون/سهم فروشنده را نمی‌بیند (نه در جزئیات و نه در فهرست)
    const mine = JSON.stringify([(await call("GET", `/api/orders/${order.id}`, { cookie: c1 })).json(), (await call("GET", "/api/orders", { cookie: c1 })).json()]);
    for (const k of ["commission", "sellerNet", "expectedNet"]) expect(mine).not.toContain(k);
  });
});
