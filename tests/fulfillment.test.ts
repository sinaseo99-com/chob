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
  db = await freshDb("fulfil"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
  app = buildServer(db.url, { env: { APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "500", OTP_MAX_PER_IP: "5000", AUTH_SECRET: "f".repeat(40), CRON_SECRET: "cron-test-secret" } });
  [admin, arman, choob, c1, c2] = [await login(M.admin), await login(M.armanOwner), await login(M.choobOwner), await login(M.customer1), await login(M.customer2)];
  for (const [k, ck] of [["c1", c1], ["c2", c2]] as const) {
    const r = await call("POST", "/api/me/addresses", { cookie: ck, body: { label: "خانه", recipient: "گیرنده " + k, mobile: "09121234567", city: "تهران", address: "تهران، خیابان آزمون، پلاک ۱", postalCode: "1234567891" } });
    expect(r.statusCode).toBe(201); addr[k] = r.json().item.id;
  }
});
afterAll(async () => { await app.close(); await db.drop(); });


const future = () => new Date(Date.now() + 3600_000 * 24).toISOString(), past = () => new Date(Date.now() - 3600_000).toISOString();
const coupon = (ck: string, o: Record<string, unknown>) => call("POST", "/api/panel/coupons", { cookie: ck, body: { title: "کوپن آزمون", kind: "percent", value: 1000, ...o } });
const placeWith = (ck: string, who: string, code?: string) => call("POST", "/api/orders", { cookie: ck, body: { idempotencyKey: uid(), addressId: addr[who], ...(code ? { couponCode: code } : {}) } });
const fill = async (ck: string, items: { slug: string; sku: string; qty: number }[]) => { const c = (await call("GET", "/api/cart", { cookie: ck })).json().cart; for (const g of c.groups) for (const i of g.items) await put(ck, i.product, i.sku, 0); for (const i of items) await put(ck, i.slug, i.sku, i.qty); };
let codeSeq = 0; const code = () => "T" + ++codeSeq + Math.random().toString(36).slice(2, 7).toUpperCase();
const armanId = async () => (await sql("SELECT id FROM sellers_sellers WHERE slug = 'arman'"))[0].id as string;

describe("کوپن سروری", () => {
  it("ساخت: فروشنده فقط برای فروشگاه خودش (از سهم خودش)؛ کد تکراری ۴۰۹؛ ورودی نامعتبر ۴۰۰", async () => {
    const c = code();
    const a = await coupon(arman, { code: c.toLowerCase(), scope: "platform", fundedBy: "platform" }); expect(a.statusCode, JSON.stringify(a.json())).toBe(201);
    expect(a.json().coupon).toMatchObject({ code: c, scope: "seller", fundedBy: "seller", sellerId: await armanId() }); // ادعای platform نادیده و به محدودهٔ فروشنده کاهش یافت
    expect((await coupon(arman, { code: c })).json().error.code).toBe("coupon_code_taken");
    expect((await coupon(choob, { code: code(), sellerId: await armanId() })).statusCode).toBe(404);
    expect((await coupon(admin, { code: code(), scope: "platform", value: 10001 })).statusCode).toBe(400);
    expect((await coupon(admin, { code: "x", scope: "platform" })).statusCode).toBe(400);
    expect((await coupon(c1, { code: code() })).statusCode).toBe(403);
    expect((await call("GET", "/api/panel/coupons", { cookie: choob })).json().coupons.every((x: any) => x.sellerId !== (undefined as unknown))).toBe(true);
  });
  it("کوپن پلتفرم‌محور: تخفیف از کمیسیون کم می‌شود و سهم فروشنده ثابت می‌ماند؛ پیش‌نمایش = سفارش؛ مبلغ‌ها سازگار و دفتر متوازن", async () => {
    const cd = code(); expect((await coupon(admin, { code: cd, scope: "platform", fundedBy: "platform", value: 500 })).statusCode).toBe(201); // ۵٪ از کالا
    const pa = await mk("arman", { price: "200000000" }), pc = await mk("choob", { price: "50000000" });
    await fill(c1, [{ ...pa, qty: 2 }, { ...pc, qty: 1 }]);
    const pv = (await call("POST", "/api/cart/coupon-preview", { cookie: c1, body: { code: cd.toLowerCase() } })).json().preview; expect(pv.code).toBe(cd);
    const r = await placeWith(c1, "c1", cd); expect(r.statusCode, JSON.stringify(r.json())).toBe(201); const o = r.json().order;
    expect(o.couponCode).toBe(cd); expect(o.discount).toBe(pv.discount); expect(o.total).toBe(pv.total);
    expect(BigInt(o.total)).toBe(BigInt(o.subtotal) + BigInt(o.shipping) - BigInt(o.discount)); expect(BigInt(o.discount)).toBe(22500000n); // ۵٪ از ۴۵۰م
    const gs = await sql("SELECT * FROM orders_groups WHERE order_id = $1 ORDER BY number", [o.id]);
    expect(gs.reduce((n: bigint, g: any) => n + g.discount_rial, 0n)).toBe(22500000n);
    const A = gs.find((g: any) => g.seller_name === "مبلمان آرام"); // کمیسیون ۸٪ از ۴۰۰م = ۳۲م؛ تخفیف ۴۰۰م×۵٪ = ۲۰م ⇒ کمیسیون مؤثر ۱۲م
    expect(A.commission_rial).toBe(32000000n - A.discount_rial); expect(A.total_rial).toBe(404500000n - A.discount_rial); // کمیسیون مؤثر = ناخالص − تخفیف
    await payOk(c1, o.id, "full");
    const sellerCredit = BigInt((await sql("SELECT SUM(credit) c FROM fin_lines WHERE account = 'seller_payable' AND group_id = $1", [A.id]))[0].c);
    expect(sellerCredit).toBe(404500000n - 32000000n); // سهم فروشنده دقیقاً همان بدون کوپن
    expect((await tb()).balanced).toBe(true);
  });
  it("کوپن فروشنده‌محور: تخفیف از پایهٔ کمیسیون کم می‌شود؛ فقط مرسولهٔ همان فروشنده", async () => {
    const cd = code(); expect((await coupon(arman, { code: cd, kind: "fixed", value: "10000000" })).statusCode).toBe(201);
    const pa = await mk("arman", { price: "100000000" }), pc = await mk("choob", { price: "100000000" });
    await fill(c1, [{ ...pa, qty: 1 }, { ...pc, qty: 1 }]);
    const r = await placeWith(c1, "c1", cd); expect(r.statusCode, JSON.stringify(r.json())).toBe(201); const o = r.json().order;
    const gs = await sql("SELECT * FROM orders_groups WHERE order_id = $1", [o.id]);
    const A = gs.find((g: any) => g.seller_name === "مبلمان آرام"), C = gs.find((g: any) => g.seller_name === "خانه چوب");
    expect(A).toMatchObject({ discount_rial: 10000000n, discount_funded_by: "seller" }); expect(A.commission_rial).toBe(((100000000n - 10000000n) * 800n) / 10000n); expect(C.discount_rial).toBe(0n);
    expect(o.discount).toBe("10000000");
  });
  it("قواعد: فروشندهٔ دیگر/منقضی/هنوز شروع‌نشده/حداقل خرید/کد غلط/سقف مبلغ", async () => {
    const pa = await mk("arman", { price: "100000000" }), pc = await mk("choob", { price: "100000000" });
    await fill(c1, [{ ...pc, qty: 1 }]);
    const mkc = async (o: Record<string, unknown>) => { const cd = code(); expect((await coupon(admin, { code: cd, scope: "seller", sellerId: await armanId(), fundedBy: "seller", ...o })).statusCode).toBe(201); return cd; };
    const prev = async (cd: string) => (await call("POST", "/api/cart/coupon-preview", { cookie: c1, body: { code: cd } })).json();
    expect((await prev(await mkc({}))).error.code).toBe("coupon_not_applicable");
    await fill(c1, [{ ...pa, qty: 1 }]);
    expect((await prev(await mkc({ startsAt: future() }))).error.code).toBe("coupon_not_started");
    expect((await prev(await mkc({ startsAt: new Date(Date.now() - 7200_000).toISOString(), endsAt: past() }))).error.code).toBe("coupon_expired");
    expect((await prev(await mkc({ minSubtotal: "999999999999" }))).error.code).toBe("coupon_min_subtotal");
    expect((await prev("NOPE-NOPE")).error.code).toBe("coupon_invalid");
    const capped = await prev(await mkc({ value: 5000, maxDiscount: "1000000" })); expect(capped.preview.discount).toBe("1000000");
    const off = await mkc({}); const cid = (await sql("SELECT id FROM promo_coupons WHERE code = $1", [off]))[0].id;
    expect((await call("POST", `/api/panel/coupons/${cid}/active`, { cookie: choob, body: { active: false } })).statusCode).toBe(404); // فروشندهٔ دیگر
    expect((await call("POST", `/api/panel/coupons/${cid}/active`, { cookie: arman, body: { active: false } })).statusCode).toBe(200);
    expect((await prev(off)).error.code).toBe("coupon_invalid");
    expect((await call("POST", "/api/orders", { cookie: c1, body: { idempotencyKey: uid(), addressId: addr.c1, couponCode: off, price: "1" } })).statusCode).toBe(400); // فیلد اضافه
  });
  it("هم‌زمانی: سقف کل = ۱؛ دو مشتری هم‌زمان ⇒ دقیقاً یک تخفیف؛ لغو سفارش، استفاده را برمی‌گرداند؛ سقف هر کاربر", async () => {
    const cd = code(); expect((await coupon(admin, { code: cd, scope: "platform", fundedBy: "platform", usageLimit: 1, perUserLimit: 5 })).statusCode).toBe(201);
    const pa = await mk("arman", { price: "100000000", onHand: 10 });
    await fill(c1, [{ ...pa, qty: 1 }]); await fill(c2, [{ ...pa, qty: 1 }]);
    const rs = await Promise.all([placeWith(c1, "c1", cd), placeWith(c2, "c2", cd)]);
    expect(rs.map((r) => r.statusCode).sort()).toEqual([201, 409]); expect(rs.find((r) => r.statusCode === 409)!.json().error.code).toBe("coupon_exhausted");
    const win = rs.find((r) => r.statusCode === 201)!.json().order; const winner = rs[0]!.statusCode === 201 ? c1 : c2;
    expect((await sql("SELECT used_count FROM promo_coupons WHERE code = $1", [cd]))[0].used_count).toBe(1);
    expect((await call("POST", `/api/orders/${win.id}/cancel`, { cookie: winner })).statusCode).toBe(200);
    expect((await sql("SELECT used_count FROM promo_coupons WHERE code = $1", [cd]))[0].used_count).toBe(0); // برگشت
    expect((await call("POST", `/api/orders/${win.id}/cancel`, { cookie: winner })).statusCode).toBe(200); expect((await sql("SELECT used_count FROM promo_coupons WHERE code = $1", [cd]))[0].used_count).toBe(0); // لغو تکراری دوباره کم نمی‌کند
    const per = code(); expect((await coupon(admin, { code: per, scope: "platform", fundedBy: "platform", perUserLimit: 1 })).statusCode).toBe(201);
    await fill(c1, [{ ...pa, qty: 1 }]); expect((await placeWith(c1, "c1", per)).statusCode).toBe(201);
    await fill(c1, [{ ...pa, qty: 1 }]); expect((await placeWith(c1, "c1", per)).json().error.code).toBe("coupon_user_limit");
  });
  it("انقضای سفارش، استفادهٔ کوپن را برمی‌گرداند", async () => {
    const cd = code(); expect((await coupon(admin, { code: cd, scope: "platform", fundedBy: "platform", usageLimit: 3 })).statusCode).toBe(201);
    const pa = await mk("arman", { price: "100000000" }); await fill(c2, [{ ...pa, qty: 1 }]);
    const o = (await placeWith(c2, "c2", cd)).json().order;
    await db.pool.query("UPDATE orders_orders SET expires_at = DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 MINUTE) WHERE id = $1", [o.id]);
    expect((await expireStaleOrders(db.pool)).expired).toBeGreaterThanOrEqual(1);
    expect((await sql("SELECT used_count FROM promo_coupons WHERE code = $1", [cd]))[0].used_count).toBe(0);
  });
});

describe("آماده‌سازی و ارسال", () => {
  it("ارسال فقط پس از پرداخت کامل و آماده‌سازی؛ مصرف رزرو؛ تاریخچه فقط‌افزودنی؛ جداسازی فروشنده", async () => {
    const { order, pa } = await mixedOrder(); const A = (await sql("SELECT * FROM orders_groups WHERE order_id = $1 AND seller_name = $2", [order.id, "مبلمان آرام"]))[0];
    const act = (ck: string, path: string, body: unknown = {}) => call("POST", `/api/panel/groups/${A.id}/${path}`, { cookie: ck, body });
    expect((await act(arman, "fulfillment", { status: "processing" })).json().error.code).toBe("payment_required"); // پرداخت‌نشده
    expect((await act(arman, "ship", { carrier: "پست" })).json().error.code).toBe("payment_required");
    await payOk(c1, order.id, "deposit");
    expect((await act(choob, "fulfillment", { status: "processing" })).statusCode).toBe(404); // فروشندهٔ دیگر
    expect((await act(c1, "ship", { carrier: "پست" })).statusCode).toBe(404); // مشتری
    expect((await act(arman, "fulfillment", { status: "processing" })).statusCode).toBe(200);
    expect((await act(arman, "ship", { carrier: "باربری آزمون" })).json().error.code).toBe("payment_required"); // فقط بیعانه
    await payOk(c1, order.id, "remaining");
    const before = (await sql("SELECT i.on_hand, i.reserved FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [pa.sku]))[0];
    expect((await act(arman, "ship", { carrier: "x" })).statusCode).toBe(400);
    const sh = await act(arman, "ship", { carrier: "باربری آزمون", trackingCode: "TRK-12345", note: "بسته‌بندی شد" }); expect(sh.statusCode, JSON.stringify(sh.json())).toBe(201);
    expect(sh.json().shipment).toMatchObject({ carrier: "باربری آزمون", trackingCode: "TRK-12345", status: "shipped" });
    const after = (await sql("SELECT i.on_hand, i.reserved FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [pa.sku]))[0];
    expect(after.on_hand).toBe(before.on_hand - 2); expect(after.reserved).toBe(before.reserved - 2); // رزرو مصرف شد
    expect((await act(arman, "ship", { carrier: "دوباره" })).json().error.code).toBe("already_shipped");
    expect((await act(arman, "tracking", { note: "رسید به مرکز استان", trackingCode: "TRK-99999" })).json().shipment.events.map((e: any) => e.kind)).toEqual(["shipped", "update"]);
    const cust = (await getOrder(c1, order.id)).groups.find((g: any) => g.id === A.id); expect(cust.shipment).toMatchObject({ trackingCode: "TRK-99999", status: "shipped" }); expect(cust.shippingStatus).toBe("shipped");
    expect((await act(arman, "deliver", {})).json().shipment.status).toBe("delivered");
    expect((await act(arman, "tracking", { note: "بعد از تحویل" })).json().error.code).toBe("already_delivered");
    expect((await getOrder(c1, order.id)).groups.find((g: any) => g.id === A.id).shippingStatus).toBe("delivered");
    await expect(db.pool.query("UPDATE ship_events SET note = 'x' LIMIT 1")).rejects.toThrow();
    // گروه دیگر (خانه چوب) مستقل است؛ ارسالش به آرام ربطی ندارد
    expect((await getOrder(c1, order.id)).groups.find((g: any) => g.id !== A.id).shippingStatus).toBe("not_shipped");
  });
  it("بازپرداخت جزئی مرسولهٔ آماده‌شده ← ارسال فقط مقدار باقی‌مانده را مصرف می‌کند؛ مرسولهٔ لغوشده ارسال نمی‌شود", async () => {
    const { order, pa } = await mixedOrder(); await payOk(c1, order.id, "full");
    const A = (await sql("SELECT * FROM orders_groups WHERE order_id = $1 AND seller_name = $2", [order.id, "مبلمان آرام"]))[0];
    expect((await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: { groupId: A.id, amount: "5000000", items: [{ sku: pa.sku, qty: 1 }], reason: "یک عدد حذف شد آزمون", idempotencyKey: uid() } })).statusCode).toBe(201);
    await call("POST", `/api/panel/groups/${A.id}/fulfillment`, { cookie: arman, body: { status: "ready" } });
    const before = (await sql("SELECT i.on_hand, i.reserved FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [pa.sku]))[0];
    expect((await call("POST", `/api/panel/groups/${A.id}/ship`, { cookie: arman, body: { carrier: "باربری" } })).statusCode).toBe(201);
    const after = (await sql("SELECT i.on_hand, i.reserved FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [pa.sku]))[0];
    expect(after.on_hand).toBe(before.on_hand - 1); expect(after.reserved).toBe(before.reserved - 1);
    const C = (await sql("SELECT * FROM orders_groups WHERE order_id = $1 AND seller_name = $2", [order.id, "خانه چوب"]))[0];
    expect((await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: { groupId: C.id, reason: "بازپرداخت کامل آزمون", idempotencyKey: uid() } })).statusCode).toBe(201);
    expect((await call("POST", `/api/panel/groups/${C.id}/ship`, { cookie: choob, body: { carrier: "باربری" } })).json().error.code).toBe("group_closed"); // کاملاً بازپرداخت و لغو شده
  });
});

describe("یادداشت، مغایرت و مرجوعی", () => {
  it("یادداشت‌ها فقط‌افزودنی؛ فروشنده فقط مرسولهٔ خودش؛ سطح سفارش فقط مدیر؛ دید محدود", async () => {
    const { order } = await mixedOrder(); const gs = await sql("SELECT * FROM orders_groups WHERE order_id = $1", [order.id]);
    const A = gs.find((g: any) => g.seller_name === "مبلمان آرام"), C = gs.find((g: any) => g.seller_name === "خانه چوب");
    const note = (ck: string, body: unknown) => call("POST", `/api/panel/orders/${order.id}/notes`, { cookie: ck, body });
    expect((await note(arman, { groupId: A.id, kind: "note", body: "تماس با مشتری انجام شد" })).statusCode).toBe(201);
    expect((await note(arman, { groupId: C.id, kind: "note", body: "مرسولهٔ دیگران" })).statusCode).toBe(404);
    expect((await note(arman, { kind: "note", body: "سطح سفارش" })).statusCode).toBe(403);
    expect((await note(admin, { kind: "discrepancy", body: "مغایرت در آدرس ثبت‌شده" })).statusCode).toBe(201);
    expect((await note(c1, { groupId: A.id, kind: "note", body: "مشتری نباید" })).statusCode).toBe(404);
    expect((await call("GET", `/api/panel/orders/${order.id}/notes`, { cookie: arman })).json().notes.map((n: any) => n.body)).toEqual(["تماس با مشتری انجام شد"]);
    expect((await call("GET", `/api/panel/orders/${order.id}/notes`, { cookie: admin })).json().notes.length).toBe(2);
    expect((await call("GET", `/api/panel/orders/${order.id}/notes`, { cookie: choob })).json().notes).toEqual([]);
    expect((await call("GET", `/api/panel/orders/${order.id}/notes`, { cookie: c1 })).statusCode).toBe(403);
    await expect(db.pool.query("DELETE FROM ord_notes")).rejects.toThrow();
  });
  it("مرجوعی: فقط پس از تحویل؛ سقف تعداد؛ idempotent؛ فروشنده تأیید/رد؛ دریافت؛ بستن با مدیر؛ ایزولاسیون", async () => {
    const { order, pa } = await mixedOrder(); await payOk(c1, order.id, "full");
    const A = (await sql("SELECT * FROM orders_groups WHERE order_id = $1 AND seller_name = $2", [order.id, "مبلمان آرام"]))[0];
    const body = { groupId: A.id, idempotencyKey: uid(), reason: "کالا با توضیح تطابق ندارد", items: [{ sku: pa.sku, qty: 1 }] };
    expect((await call("POST", `/api/orders/${order.id}/returns`, { cookie: c1, body })).json().error.code).toBe("not_delivered");
    await call("POST", `/api/panel/groups/${A.id}/fulfillment`, { cookie: arman, body: { status: "ready" } });
    await call("POST", `/api/panel/groups/${A.id}/ship`, { cookie: arman, body: { carrier: "باربری" } }); await call("POST", `/api/panel/groups/${A.id}/deliver`, { cookie: arman, body: {} });
    expect((await call("POST", `/api/orders/${order.id}/returns`, { cookie: c2, body })).statusCode).toBe(404);
    expect((await call("POST", `/api/orders/${order.id}/returns`, { cookie: c1, body: { ...body, idempotencyKey: uid(), items: [{ sku: pa.sku, qty: 3 }] } })).json().error.code).toBe("return_qty_exceeds");
    const r1 = await call("POST", `/api/orders/${order.id}/returns`, { cookie: c1, body }); expect(r1.statusCode, JSON.stringify(r1.json())).toBe(201);
    expect((await call("POST", `/api/orders/${order.id}/returns`, { cookie: c1, body })).json().replayed).toBe(true);
    const id = r1.json().return.id; expect(r1.json().return).toMatchObject({ status: "requested", items: [{ sku: pa.sku, qty: 1 }] });
    expect((await call("POST", `/api/orders/${order.id}/returns`, { cookie: c1, body: { ...body, idempotencyKey: uid(), items: [{ sku: pa.sku, qty: 2 }] } })).json().error.code).toBe("return_qty_exceeds"); // ۱ + ۲ > ۲
    expect((await call("POST", `/api/panel/returns/${id}/approve`, { cookie: choob })).statusCode).toBe(404);
    expect((await call("POST", `/api/panel/returns/${id}/approve`, { cookie: c1 })).statusCode).toBe(404);
    expect((await call("POST", `/api/panel/returns/${id}/receive`, { cookie: arman })).json().error.code).toBe("bad_state");
    expect((await call("POST", `/api/panel/returns/${id}/approve`, { cookie: arman })).json().return.status).toBe("approved");
    const stk = async () => Number((await sql<{ n: number }>("SELECT i.on_hand AS n FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [pa.sku]))[0]!.n);
    const stock0 = await stk();
    // بازپرداخت مالی به‌تنهایی اثبات دریافت کالا نیست: موجودی تغییر نمی‌کند، و بدون مرجوعی اقلام پذیرفته نمی‌شود
    expect((await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: { groupId: A.id, amount: "100000000", items: [{ sku: pa.sku, qty: 1 }], reason: "بدون مرجوعی", idempotencyKey: uid() } })).json().error.code).toBe("return_required");
    const rk = uid(); const rb = { groupId: A.id, amount: "100000000", items: [{ sku: pa.sku, qty: 1 }], reason: "برگشت مرجوعی آزمون", idempotencyKey: rk, returnId: id };
    expect((await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: rb })).statusCode).toBe(201);
    expect(await stk()).toBe(stock0);
    expect((await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: { ...rb, amount: "5000" } })).json().error.code).toBe("idempotency_conflict"); // همان کلید با payload متفاوت
    expect((await call("POST", `/api/admin/orders/${order.id}/refunds`, { cookie: admin, body: rb })).json().replayed).toBe(true);
    expect((await call("POST", `/api/panel/returns/${id}/receive`, { cookie: arman })).json().error.code).toBe("inspection_required");
    expect((await call("POST", `/api/panel/returns/${id}/receive`, { cookie: arman, body: { lines: [{ sku: pa.sku, received: 2, resellable: 1 }] } })).json().error.code).toBe("received_exceeds");
    expect((await call("POST", `/api/panel/returns/${id}/receive`, { cookie: arman, body: { lines: [{ sku: pa.sku, received: 1, resellable: 0 }] } })).json().return.status).toBe("received");
    expect(await stk()).toBe(stock0); // دریافت معیوب موجودی قابل‌فروش را زیاد نمی‌کند
    expect((await call("POST", `/api/panel/returns/${id}/receive`, { cookie: arman, body: { lines: [{ sku: pa.sku, received: 1, resellable: 1 }] } })).json().error.code).toBe("bad_state"); // تکرار: بدون اثر
    expect((await call("GET", `/api/panel/groups/${A.id}/quantities`, { cookie: arman })).json().items[0]).toMatchObject({ ordered: 2, returnRequested: 1, received: 1, resellable: 0, damaged: 1 });
    expect((await call("POST", `/api/panel/returns/${id}/close`, { cookie: arman })).statusCode).toBe(403);
    expect((await call("POST", `/api/panel/returns/${id}/close`, { cookie: admin })).json().error.code).toBe("resolution_required");
    expect((await call("POST", `/api/panel/returns/${id}/close`, { cookie: admin, body: { resolution: "no_refund", note: "ناسازگار" } })).json().error.code).toBe("resolution_mismatch");
    expect((await call("POST", `/api/panel/returns/${id}/close`, { cookie: admin, body: { resolution: "refund" } })).json().return.status).toBe("closed");
    const r2 = await call("POST", `/api/orders/${order.id}/returns`, { cookie: c1, body: { ...body, idempotencyKey: uid() } }); expect(r2.statusCode).toBe(201);
    expect((await call("POST", `/api/panel/returns/${r2.json().return.id}/reject`, { cookie: arman, body: {} })).json().error.code).toBe("reason_required");
    expect((await call("POST", `/api/panel/returns/${r2.json().return.id}/reject`, { cookie: arman, body: { note: "کالا مصرف‌شده است" } })).json().return.status).toBe("rejected");
    expect((await call("GET", "/api/returns", { cookie: c1 })).json().returns.length).toBe(2); expect((await call("GET", "/api/returns", { cookie: c2 })).json().returns.length).toBe(0);
    expect((await call("GET", "/api/panel/returns", { cookie: choob })).json().returns.length).toBe(0);
  });
});
