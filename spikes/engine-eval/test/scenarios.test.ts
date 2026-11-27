import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { freshDb } from "../../../tests/helpers.js";
import { tx } from "../../../src/db/pool.js";
import { splitStatements } from "../../../src/db/migrate.js";
import {
  DomainError, FakeGateway, applyRenewal, shipOrder, balances, bundleAvailable, createPayment, expireReservations,
  handlePaymentEvent, placeOrder, refundItem,
} from "../src/engine.js";

const SCHEMA = readFileSync(join(import.meta.dirname, "../schema.sql"), "utf8");
let db: Awaited<ReturnType<typeof freshDb>>;
const gw = new FakeGateway();
const P = () => db.pool;

beforeAll(async () => { db = await freshDb("spike"); });
afterAll(async () => { await db.drop(); });
async function resetDb() {
  for (const st of splitStatements(SCHEMA)) await P().query(st);
  await P().query(`INSERT INTO spike_platform(commission_default_bp, deposit_bp) VALUES (1000, 3000)`);
  await P().query(`INSERT INTO spike_sellers(id, name, deposit_enabled, commission_override_bp) VALUES (1,'A',false,NULL),(2,'B',true,NULL),(3,'C',false,0)`);
}
beforeEach(resetDb);

const stock = (seller: number, sku: string, n: number) => P().query(`INSERT INTO spike_stock(seller_id, sku, sellable) VALUES ($1,$2,$3)`, [seller, sku, n]);
const getStock = async (seller: number, sku: string) => (await P().query(`SELECT sellable, reserved FROM spike_stock WHERE seller_id=$1 AND sku=$2`, [seller, sku])).rows[0] as { sellable: number; reserved: number };
const one = async (sql: string, args: unknown[] = []) => (await P().query(sql, args)).rows[0];
let seq = 0;
async function payFully(orderId: string, kind: "initial" | "balance" = "initial") {
  const p = await createPayment(P(), orderId, kind);
  gw.set(p.providerRef, "paid", p.amount);
  const out = await handlePaymentEvent(P(), gw, { provider: "sandbox", eventId: `ev-${++seq}`, providerRef: p.providerRef });
  return { ...p, out };
}

describe("S1: سبد دو فروشنده (ORD-01/02، PAY-11)", () => {
  it("زیرسفارش‌ها، مبالغ و جمع مادر سازگارند و دفتر متوازن است", async () => {
    await stock(1, "sofa", 5); await stock(2, "table", 5);
    const { orderId } = await placeOrder(P(), { idemKey: "k1", customerId: "c1",
      lines: [{ sellerId: 1, sku: "sofa", qty: 2, unitPrice: 40_000_000n }, { sellerId: 2, sku: "table", qty: 1, unitPrice: 25_000_000n }],
      shipping: { 1: 1_000_000n, 2: 500_000n } });
    const subs = (await P().query(`SELECT seller_id, total, commission_rate_bp, commission_source FROM spike_sub_orders WHERE order_id=$1 ORDER BY seller_id`, [orderId])).rows;
    expect(subs.map((s) => s.total)).toEqual([81_000_000n, 25_500_000n]);
    expect((await one(`SELECT total FROM spike_orders WHERE id=$1`, [orderId])).total).toBe(106_500_000n);
    const r = await payFully(orderId);
    expect(r.amount).toBe(106_500_000n);
    expect(r.out).toBe("applied");
    const b = await balances(P());
    expect(b.get("seller_payable:1")).toBe(-(72_000_000n + 1_000_000n)); // 80M − کمیسیون ۱۰٪ (۸M) + حمل
    expect(b.get("seller_payable:2")).toBe(-(22_500_000n + 500_000n));
    expect(b.get("commission_revenue")).toBe(-(8_000_000n + 2_500_000n));
    expect(b.get("gateway_clearing")).toBe(106_500_000n);
    expect([...b.values()].reduce((a, c) => a + c, 0n)).toBe(0n);
    // وضعیت پرداخت از وضعیت تأمین جداست
    expect((await one(`SELECT status FROM spike_orders WHERE id=$1`, [orderId])).status).toBe("confirmed");
  });
  it("ناسازگاری جمع مادر با فرزندان هنگام commit رد می‌شود", async () => {
    await stock(1, "sofa", 5);
    const { orderId } = await placeOrder(P(), { idemKey: "k2", customerId: "c", lines: [{ sellerId: 1, sku: "sofa", qty: 1, unitPrice: 10_000_000n }] });
    await expect(tx(P(), (c) => c.query(`UPDATE spike_orders SET total = total + 1 WHERE id=$1`, [orderId]))).rejects.toThrow(/ORDER_TOTAL_MISMATCH/);
  });
});

describe("S2: رقابت بر سر آخرین موجودی (INV-04، ORD-10)", () => {
  it("۲۵ خریدار هم‌زمان، یک واحد: دقیقاً یک موفق، بقیه OUT_OF_STOCK", async () => {
    await stock(1, "last", 1);
    const rs = await Promise.allSettled(Array.from({ length: 25 }, (_, i) =>
      placeOrder(P(), { idemKey: `race-${i}`, customerId: `c${i}`, lines: [{ sellerId: 1, sku: "last", qty: 1, unitPrice: 1_000_000n }] })));
    const ok = rs.filter((r) => r.status === "fulfilled");
    const bad = rs.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok.length).toBe(1);
    expect(bad.every((r) => r.reason instanceof DomainError && r.reason.code === "OUT_OF_STOCK")).toBe(true);
    expect(await getStock(1, "last")).toEqual({ sellable: 1, reserved: 1 });
    expect(Number((await one(`SELECT COUNT(*) n FROM spike_reservations`)).n)).toBe(1);
    expect(Number((await one(`SELECT COUNT(*) n FROM spike_orders`)).n)).toBe(1); // سفارش ناموفق برگشت خورده است
  });
  it("۶۰ خریدار، ۵ واحد: دقیقاً ۵ موفق؛ ترتیب معکوس اقلام بن‌بست نمی‌سازد", async () => {
    await stock(1, "x", 5); await stock(1, "y", 5);
    const rs = await Promise.allSettled(Array.from({ length: 60 }, (_, i) => placeOrder(P(), { idemKey: `m-${i}`, customerId: "c",
      lines: i % 2 ? [{ sellerId: 1, sku: "x", qty: 1, unitPrice: 1n }, { sellerId: 1, sku: "y", qty: 1, unitPrice: 1n }]
                   : [{ sellerId: 1, sku: "y", qty: 1, unitPrice: 1n }, { sellerId: 1, sku: "x", qty: 1, unitPrice: 1n }] })));
    expect(rs.filter((r) => r.status === "fulfilled").length).toBe(5);
    const other = rs.filter((r): r is PromiseRejectedResult => r.status === "rejected" && !(r.reason instanceof DomainError && r.reason.code === "OUT_OF_STOCK"));
    expect(other).toEqual([]);
    expect(await getStock(1, "x")).toEqual({ sellable: 5, reserved: 5 });
    expect(await getStock(1, "y")).toEqual({ sellable: 5, reserved: 5 });
  });
  it("کلید تکرار: ۱۰ درخواست هم‌زمان با یک کلید، یک سفارش و یک رزرو", async () => {
    await stock(1, "s", 3);
    const rs = await Promise.all(Array.from({ length: 10 }, () => placeOrder(P(), { idemKey: "same", customerId: "c", lines: [{ sellerId: 1, sku: "s", qty: 1, unitPrice: 5n }] })));
    expect(new Set(rs.map((r) => r.orderId)).size).toBe(1);
    expect(rs.filter((r) => r.created).length).toBe(1);
    expect(await getStock(1, "s")).toEqual({ sellable: 3, reserved: 1 });
  });
  it("پایگاه داده حتی با کد اشتباه اجازهٔ فروش بیش از موجودی نمی‌دهد", async () => {
    await stock(1, "z", 1);
    await expect(P().query(`UPDATE spike_stock SET reserved = 2 WHERE sku='z'`)).rejects.toThrow(/never_oversold/);
  });
});

describe("S3: پرداخت تکراری، نامعتبر و دیررس (PAY-03..07)", () => {
  async function newOrder(key: string, qty = 1) {
    return (await placeOrder(P(), { idemKey: key, customerId: "c", lines: [{ sellerId: 1, sku: "last", qty, unitPrice: 10_000_000n }] })).orderId;
  }
  it("وب‌هوک موفقِ تکراری (۸ بار هم‌زمان): یک پرداخت و یک مجموعه ثبت مالی", async () => {
    await stock(1, "last", 3);
    const orderId = await newOrder("w1");
    const p = await createPayment(P(), orderId, "initial");
    gw.set(p.providerRef, "paid", p.amount);
    const outs = await Promise.all(Array.from({ length: 8 }, (_, i) => handlePaymentEvent(P(), gw, { provider: "sandbox", eventId: i < 4 ? "same-event" : `e${i}`, providerRef: p.providerRef })));
    expect(outs.filter((o) => o === "applied").length).toBe(1);
    expect(outs.filter((o) => o === "duplicate").length).toBe(7);
    expect(Number((await one(`SELECT COUNT(*) n FROM spike_ledger_journals`)).n)).toBe(2); // دریافت + شناسایی
    expect((await one(`SELECT paid FROM spike_sub_orders WHERE order_id=$1`, [orderId])).paid).toBe(10_000_000n);
    expect((await balances(P())).get("gateway_clearing")).toBe(10_000_000n);
    expect(await getStock(1, "last")).toEqual({ sellable: 3, reserved: 1 }); // کسر دوباره نشد
  });
  it("پارامتر موفقیت مرورگر بی‌اثر است؛ فقط استعلام معتبر درگاه ملاک است", async () => {
    await stock(1, "last", 3);
    const orderId = await newOrder("w2");
    const p = await createPayment(P(), orderId, "initial");
    gw.set(p.providerRef, "failed", 0n); // درگاه می‌گوید ناموفق؛ کلاینت ادعای موفقیت دارد
    expect(await handlePaymentEvent(P(), gw, { provider: "sandbox", eventId: "claimed-success", providerRef: p.providerRef })).toBe("not_paid");
    expect((await one(`SELECT status FROM spike_orders WHERE id=$1`, [orderId])).status).toBe("awaiting_payment");
    expect(Number((await one(`SELECT COUNT(*) n FROM spike_ledger_journals`)).n)).toBe(0);
  });
  it("مبلغ تأییدشدهٔ درگاه متفاوت باشد: موفق ثبت نمی‌شود و پروندهٔ مغایرت باز می‌شود", async () => {
    await stock(1, "last", 3);
    const orderId = await newOrder("w3");
    const p = await createPayment(P(), orderId, "initial");
    gw.set(p.providerRef, "paid", p.amount - 1n);
    expect(await handlePaymentEvent(P(), gw, { provider: "sandbox", eventId: "m1", providerRef: p.providerRef })).toBe("amount_mismatch");
    expect((await one(`SELECT kind FROM spike_recon_cases`)).kind).toBe("amount_mismatch");
    expect((await one(`SELECT status FROM spike_payments`)).status).toBe("mismatch");
  });
  it("نتیجهٔ نامشخص و سپس بازیابی پس از قطع مرورگر (PAY-05/06)", async () => {
    await stock(1, "last", 3);
    const orderId = await newOrder("w4");
    const p = await createPayment(P(), orderId, "initial");
    expect(await handlePaymentEvent(P(), gw, { provider: "sandbox", eventId: "u1", providerRef: p.providerRef })).toBe("not_paid"); // درگاه هنوز unknown
    expect((await one(`SELECT status FROM spike_payments`)).status).toBe("unknown");
    await expect(createPayment(P(), orderId, "initial")).rejects.toThrow(); // پرداخت موازی دوم برای همان سفارش ممنوع
    gw.set(p.providerRef, "paid", p.amount); // بعداً درگاه تأیید می‌کند؛ کاربر مرورگر را بسته بود
    expect(await handlePaymentEvent(P(), gw, { provider: "sandbox", eventId: "recovery-job-1", providerRef: p.providerRef })).toBe("applied");
    expect((await one(`SELECT status FROM spike_orders WHERE id=$1`, [orderId])).status).toBe("confirmed");
  });
  it("پرداخت دیررس با موجودی باقی: تخصیص مجدد معتبر", async () => {
    await stock(1, "last", 1);
    const orderId = await newOrder("l1");
    const p = await createPayment(P(), orderId, "initial");
    await P().query(`UPDATE spike_reservations SET expires_at = NOW(6) - INTERVAL 1 MINUTE`);
    expect(await expireReservations(P())).toBe(1);
    expect(await getStock(1, "last")).toEqual({ sellable: 1, reserved: 0 });
    gw.set(p.providerRef, "paid", p.amount);
    expect(await handlePaymentEvent(P(), gw, { provider: "sandbox", eventId: "late1", providerRef: p.providerRef })).toBe("late_reallocated");
    expect(await getStock(1, "last")).toEqual({ sellable: 1, reserved: 1 });
    expect((await one(`SELECT status FROM spike_orders WHERE id=$1`, [orderId])).status).toBe("confirmed");
  });
  it("پرداخت دیررس بدون موجودی: پروندهٔ رفع مغایرت؛ موجودی منفی/بیش‌ازحد نمی‌شود؛ وجه در دفتر ثبت است", async () => {
    await stock(1, "last", 1);
    const o1 = await newOrder("l2");
    const p = await createPayment(P(), o1, "initial");
    await P().query(`UPDATE spike_reservations SET expires_at = NOW(6) - INTERVAL 1 MINUTE`);
    await expireReservations(P());
    await newOrder("other-buyer"); // خریدار دیگر آخرین واحد را می‌گیرد
    gw.set(p.providerRef, "paid", p.amount);
    expect(await handlePaymentEvent(P(), gw, { provider: "sandbox", eventId: "late2", providerRef: p.providerRef })).toBe("late_needs_reconciliation");
    expect(await getStock(1, "last")).toEqual({ sellable: 1, reserved: 1 }); // فقط خریدار دیگر
    expect((await one(`SELECT status FROM spike_orders WHERE id=$1`, [o1])).status).toBe("needs_reconciliation");
    expect((await one(`SELECT kind FROM spike_recon_cases`)).kind).toBe("late_payment_no_stock");
    expect((await balances(P())).get("gateway_clearing")).toBe(10_000_000n);
  });
  it("رقابت انقضا و وب‌هوک (۱۰ دور): همیشه دقیقاً یک رزرو نهایی و پرداخت موفق", async () => {
    for (let i = 0; i < 10; i++) {
      await resetDb();
      await stock(1, "last", 1);
      const orderId = await newOrder(`race-exp-${i}`);
      const p = await createPayment(P(), orderId, "initial");
      await P().query(`UPDATE spike_reservations SET expires_at = NOW(6) - INTERVAL 1 MINUTE`);
      gw.set(p.providerRef, "paid", p.amount);
      await Promise.all([expireReservations(P()), handlePaymentEvent(P(), gw, { provider: "sandbox", eventId: `r${i}`, providerRef: p.providerRef })]);
      await handlePaymentEvent(P(), gw, { provider: "sandbox", eventId: `r${i}-b`, providerRef: p.providerRef }); // بازیابی
      expect(await getStock(1, "last")).toEqual({ sellable: 1, reserved: 1 });
      expect((await one(`SELECT status FROM spike_orders WHERE id=$1`, [orderId])).status).toBe("confirmed");
      expect((await one(`SELECT status FROM spike_payments`)).status).toBe("succeeded");
    }
  });
});

describe("S4: مرجوعی جزئی از یک ست (INV-06، RMA، PAY-09)", () => {
  beforeEach(async () => {
    await stock(1, "bed", 5); await stock(1, "dresser", 5); await stock(1, "nightstand", 10);
    await P().query(`INSERT INTO spike_bundle_components VALUES (1,'set','bed',1,6000000),(1,'set','nightstand',2,1500000),(1,'set','dresser',1,3000000)`);
  });
  const sell = (extra: object = {}) => placeOrder(P(), { idemKey: `b${++seq}`, customerId: "c", lines: [{ sellerId: 1, sku: "set", qty: 1, unitPrice: 10_000_000n, sellerDiscount: 500_000n }], platformSubsidy: 200_000n, ...extra });

  it("تخصیص مبلغ ست بین اجزا و ظرفیت مشتق ست", async () => {
    expect(await bundleAvailable(P(), 1, "set")).toBe(5);
    const { orderId } = await sell();
    expect(await bundleAvailable(P(), 1, "set")).toBe(4);
    const items = (await P().query(`SELECT sku, qty, gross, seller_discount, subsidy, base, commission, cash_paid FROM spike_order_items ORDER BY sku`)).rows;
    expect(items.map((i) => [i.sku, i.base, i.commission, i.subsidy, i.cash_paid])).toEqual([
      ["bed", 4_750_000n, 475_000n, 100_000n, 4_650_000n],
      ["dresser", 2_375_000n, 237_500n, 50_000n, 2_325_000n],
      ["nightstand", 2_375_000n, 237_500n, 50_000n, 2_325_000n]]);
    // فروش جزء مشترک (پاتختی تکی) ظرفیت ست را کم می‌کند
    await placeOrder(P(), { idemKey: "ns", customerId: "c", lines: [{ sellerId: 1, sku: "nightstand", qty: 7, unitPrice: 1n }] });
    expect(await bundleAvailable(P(), 1, "set")).toBe(0); // (10−2−7)/2 = 0
    void orderId;
  });
  it("برگشت یک جزء: استرداد، کمیسیون، موجودی و طلب فروشنده فقط به‌اندازهٔ همان جزء", async () => {
    const { orderId } = await sell();
    await payFully(orderId); await shipOrder(P(), orderId);
    const dresser = (await one(`SELECT id FROM spike_order_items WHERE sku='dresser'`)).id as string;
    const r = await refundItem(P(), dresser, 1, true);
    expect(r).toEqual({ comm: 237_500n, net: 2_137_500n, sub: 50_000n, cash: 2_325_000n });
    const b = await balances(P());
    expect(b.get("seller_payable:1")).toBe(-(9_500_000n - 950_000n - (2_137_500n)) ); // خالص ۸٬۵۵۰٬۰۰۰ − ۲٬۱۳۷٬۵۰۰
    expect(b.get("commission_revenue")).toBe(-(950_000n - 237_500n));
    expect(b.get("platform_discount_expense")).toBe(200_000n - 50_000n);
    expect(b.get("gateway_clearing")).toBe(9_300_000n - 2_325_000n);
    expect([...b.values()].reduce((a, c) => a + c, 0n)).toBe(0n);
    expect(await getStock(1, "dresser")).toEqual({ sellable: 5, reserved: 0 }); // ارسال کسر کرد (۴)، برگشتِ تأییدشدهٔ QC یکی اضافه کرد (۵)
    expect((await one(`SELECT refunded FROM spike_payments`)).refunded).toBe(2_325_000n);
    await expect(refundItem(P(), dresser, 1, true)).rejects.toThrow(/RETURN_QTY_EXCEEDS/);
  });
  it("مرجوعی پیش از ارسال رد می‌شود و ارسال دوباره ممکن نیست", async () => {
    const { orderId } = await sell(); await payFully(orderId);
    const bed = (await one(`SELECT id FROM spike_order_items WHERE sku='bed'`)).id as string;
    await expect(refundItem(P(), bed, 1, true)).rejects.toMatchObject({ code: "NOT_SHIPPED" });
    await shipOrder(P(), orderId);
    await expect(shipOrder(P(), orderId)).rejects.toMatchObject({ code: "NOT_SHIPPABLE" });
  });
  it("برگشت ناموفق در کنترل کیفیت به موجودی سالم برنمی‌گردد (INV-10)", async () => {
    const { orderId } = await sell(); await payFully(orderId); await shipOrder(P(), orderId);
    const bed = (await one(`SELECT id FROM spike_order_items WHERE sku='bed'`)).id as string;
    await refundItem(P(), bed, 1, false);
    expect(await getStock(1, "bed")).toEqual({ sellable: 4, reserved: 0 }); // رد‌شده در QC: به موجودی سالم برنگشت
  });
  it("برگشت دو مرحله‌ای یک جزء چندتایی: جمع دقیقاً برابر کل جزء؛ سقف استرداد با CHECK", async () => {
    const { orderId } = await sell(); await payFully(orderId); await shipOrder(P(), orderId);
    const ns = (await one(`SELECT id, cash_paid FROM spike_order_items WHERE sku='nightstand'`)) as { id: string; cash_paid: bigint };
    const a = await refundItem(P(), ns.id, 1, true), c = await refundItem(P(), ns.id, 1, true);
    expect(a.cash + c.cash).toBe(ns.cash_paid);
    await expect(P().query(`UPDATE spike_payments SET refunded = amount + 1`)).rejects.toThrow(/refund_cap/);
  });
  it("مبلغ‌های فرد: جمع اقلام همیشه برابر مبلغ و دفتر متوازن (FIN-03)", async () => {
    const { orderId } = await placeOrder(P(), { idemKey: "odd", customerId: "c", lines: [{ sellerId: 1, sku: "set", qty: 1, unitPrice: 9_999_999n, sellerDiscount: 333_333n }], platformSubsidy: 201n });
    const s = (await one(`SELECT SUM(cash_paid) cash, SUM(subsidy) sub_sum, SUM(base) base FROM spike_order_items`));
    expect(s.sub_sum).toBe(201n);
    expect(s.base).toBe(9_999_999n - 333_333n);
    expect(s.cash).toBe(s.base - 201n);
    await payFully(orderId); await shipOrder(P(), orderId);
    for (const it of (await P().query(`SELECT id, qty FROM spike_order_items`)).rows) await refundItem(P(), it.id, it.qty, true);
    const b = await balances(P());
    for (const acct of ["seller_payable:1", "commission_revenue", "platform_discount_expense", "gateway_clearing"]) expect(b.get(acct) ?? 0n).toBe(0n); // بازگشت کامل = بازگشت دقیق
  });
});

describe("S5: تسویه پس از تخفیف فروشنده و یارانه پلتفرم (مثال سند §۱۱٫۳)", () => {
  it("۱۰۰ − ۵ تخفیف فروشنده؛ ۲ یارانه پلتفرم؛ کمیسیون ۱۰٪ از ۹۵", async () => {
    await stock(1, "p", 1);
    const { orderId } = await placeOrder(P(), { idemKey: "doc", customerId: "c", lines: [{ sellerId: 1, sku: "p", qty: 1, unitPrice: 100_000_000n, sellerDiscount: 5_000_000n }], platformSubsidy: 2_000_000n });
    const r = await payFully(orderId);
    expect(r.amount).toBe(93_000_000n);
    const b = await balances(P());
    expect(-(b.get("seller_payable:1") ?? 0n)).toBe(85_500_000n);
    expect(-(b.get("commission_revenue") ?? 0n)).toBe(9_500_000n);
    expect(b.get("platform_discount_expense")).toBe(2_000_000n);
    expect(b.get("gateway_clearing")).toBe(93_000_000n);
    // سهم فروشنده + درآمد پلتفرم پس از یارانه = وجه دریافتی
    expect(85_500_000n + (9_500_000n - 2_000_000n)).toBe(93_000_000n);
    expect([...b.values()].reduce((a, c) => a + c, 0n)).toBe(0n);
  });
});

describe("بیعانه، نرخ اختصاصی و اشتراک (PAY-08/11، SEL-11، FIN-01/11، SUB-02/03)", () => {
  it("بیعانه برای فروشندهٔ غیرفعال در سرور و پایگاه داده رد می‌شود", async () => {
    await stock(1, "d", 3);
    await expect(placeOrder(P(), { idemKey: "dep0", customerId: "c", lines: [{ sellerId: 1, sku: "d", qty: 1, unitPrice: 1000n }], paymentMode: { 1: "deposit" } })).rejects.toMatchObject({ code: "DEPOSIT_NOT_ALLOWED" });
    expect(Number((await one(`SELECT COUNT(*) n FROM spike_orders`)).n)).toBe(0);
    const oid = randomUUID();
    await P().query(`INSERT INTO spike_orders(id,idem_key,customer_id,status) VALUES ($1,'raw','c','x')`, [oid]);
    await expect(P().query(`INSERT INTO spike_sub_orders(id,order_id,seller_id,payment_mode,items_cash,total,pay_now,balance,commission_rate_bp,commission_source,platform_version) VALUES ($1,$2,1,'deposit',10,10,3,7,1000,'platform_default',1)`, [randomUUID(), oid])).rejects.toThrow(/DEPOSIT_NOT_ALLOWED/);
  });
  it("سبد ترکیبی: پرداخت کامل فروشندهٔ ۱ + بیعانهٔ فروشندهٔ ۲؛ مانده جدا؛ تغییر تنظیم، سفارش قبلی را عوض نمی‌کند", async () => {
    await stock(1, "full", 3); await stock(2, "dep", 3);
    const { orderId } = await placeOrder(P(), { idemKey: "mix", customerId: "c",
      lines: [{ sellerId: 1, sku: "full", qty: 1, unitPrice: 10_000_000n }, { sellerId: 2, sku: "dep", qty: 1, unitPrice: 20_000_000n }], paymentMode: { 1: "full", 2: "deposit" } });
    const s2 = await one(`SELECT pay_now, balance, payment_mode FROM spike_sub_orders WHERE seller_id=2`);
    expect([s2.pay_now, s2.balance]).toEqual([6_000_000n, 14_000_000n]);
    const first = await payFully(orderId);
    expect(first.amount).toBe(16_000_000n); // ۱۰M کامل + ۶M بیعانه
    expect((await one(`SELECT recognized FROM spike_sub_orders WHERE seller_id=1`)).recognized).toBe(true);
    expect((await one(`SELECT recognized FROM spike_sub_orders WHERE seller_id=2`)).recognized).toBe(false);
    await P().query(`UPDATE spike_sellers SET deposit_enabled=false WHERE id=2`); // فروشنده بعداً غیرفعال می‌کند
    const bal = await payFully(orderId, "balance");
    expect(bal.amount).toBe(14_000_000n);
    expect((await one(`SELECT recognized, paid, total FROM spike_sub_orders WHERE seller_id=2`)).recognized).toBe(true);
    const b = await balances(P());
    expect(-(b.get("seller_payable:2") ?? 0n)).toBe(18_000_000n);
    expect([...b.values()].reduce((a, c) => a + c, 0n)).toBe(0n);
  });
  it("نرخ اختصاصی بر پیش‌فرض مقدم است؛ صفر با نبود نرخ فرق دارد؛ تغییر بعدی سفارش قدیمی را عوض نمی‌کند", async () => {
    await stock(1, "a", 9); await stock(3, "c", 9);
    const line = (s: number, sku: string) => ({ sellerId: s, sku, qty: 1, unitPrice: 1_000_000n });
    const o1 = await placeOrder(P(), { idemKey: "r1", customerId: "c", lines: [line(1, "a"), line(3, "c")] });
    await P().query(`UPDATE spike_platform SET commission_default_bp = 2000, version = 2`);
    const o2 = await placeOrder(P(), { idemKey: "r2", customerId: "c", lines: [line(1, "a"), line(3, "c")] });
    const rows = (await P().query(`SELECT order_id, seller_id, commission_rate_bp r, commission_source s, platform_version v FROM spike_sub_orders ORDER BY order_id, seller_id`)).rows;
    const pick = (oid: string, sid: number) => rows.find((x) => x.order_id === oid && x.seller_id === sid);
    expect([pick(o1.orderId, 1).r, pick(o1.orderId, 1).s, pick(o1.orderId, 1).v]).toEqual([1000, "platform_default", 1]);
    expect([pick(o2.orderId, 1).r, pick(o2.orderId, 1).s, pick(o2.orderId, 1).v]).toEqual([2000, "platform_default", 2]);
    for (const o of [o1, o2]) expect([pick(o.orderId, 3).r, pick(o.orderId, 3).s]).toEqual([0, "seller_override"]); // صفرِ صریح، نه «بدون نرخ»
    expect((await one(`SELECT SUM(commission) c FROM spike_order_items WHERE sub_order_id IN (SELECT id FROM spike_sub_orders WHERE order_id=$1)`, [o1.orderId])).c).toBe(100_000n);
  });
  it("تمدید اشتراک فقط یک‌بار اعمال می‌شود و کمیسیون را حذف نمی‌کند", async () => {
    const inv = randomUUID();
    await P().query(`INSERT INTO spike_subscription_invoices(id, seller_id, amount, period_days) VALUES ($1, 1, 500000, 30)`, [inv]);
    const rs = await Promise.all(Array.from({ length: 6 }, () => applyRenewal(P(), inv)));
    expect(rs.filter(Boolean).length).toBe(1);
    expect(Number((await one(`SELECT DATEDIFF(sub_valid_until, UTC_DATE()) d FROM spike_sellers WHERE id=1`)).d)).toBe(30);
    await stock(1, "a", 2);
    await placeOrder(P(), { idemKey: "sub", customerId: "c", lines: [{ sellerId: 1, sku: "a", qty: 1, unitPrice: 1_000_000n }] });
    expect((await one(`SELECT commission_rate_bp r FROM spike_sub_orders`)).r).toBe(1000); // اشتراک، کمیسیون را صفر نکرد
  });
});

describe("دفتر مالی (FIN-04)", () => {
  const open = async (c: import("../../../src/db/pool.js").Client, key: string) => {
    const id = randomUUID(); await c.query(`INSERT INTO spike_ledger_journals(id, jkey, kind) VALUES ($1,$2,'t')`, [id, key]); return id;
  };
  it("سند نامتوازن هنگام پست رد می‌شود؛ ثبت‌ها قابل ویرایش/حذف نیستند؛ به سند پست‌شده خط اضافه نمی‌شود", async () => {
    await expect(tx(P(), async (c) => {
      const j = await open(c, "bad");
      await c.query(`INSERT INTO spike_ledger_lines(journal_id, account, debit) VALUES ($1,'a',100)`, [j]);
      await c.query(`INSERT INTO spike_ledger_lines(journal_id, account, credit) VALUES ($1,'b',99)`, [j]);
      await c.query(`UPDATE spike_ledger_journals SET status='posted' WHERE id=$1`, [j]);
    })).rejects.toThrow(/JOURNAL_UNBALANCED/);
    expect(Number((await one(`SELECT COUNT(*) n FROM spike_ledger_journals`)).n)).toBe(0); // تراکنش کامل برگشت خورد
    let jid = "";
    await tx(P(), async (c) => {
      const j = jid = await open(c, "ok");
      await c.query(`INSERT INTO spike_ledger_lines(journal_id, account, debit) VALUES ($1,'a',100)`, [j]);
      await c.query(`INSERT INTO spike_ledger_lines(journal_id, account, credit) VALUES ($1,'b',100)`, [j]);
      await c.query(`UPDATE spike_ledger_journals SET status='posted' WHERE id=$1`, [j]);
    });
    await expect(P().query(`UPDATE spike_ledger_lines SET debit = 1`)).rejects.toThrow(/LEDGER_IMMUTABLE/);
    await expect(P().query(`DELETE FROM spike_ledger_lines`)).rejects.toThrow(/LEDGER_IMMUTABLE/);
    await expect(P().query(`DELETE FROM spike_ledger_journals`)).rejects.toThrow(/LEDGER_IMMUTABLE/);
    await expect(P().query(`UPDATE spike_ledger_journals SET kind='x'`)).rejects.toThrow(/LEDGER_IMMUTABLE/);
    await expect(P().query(`INSERT INTO spike_ledger_lines(journal_id, account, debit) VALUES ($1,'a',5)`, [jid])).rejects.toThrow(/LEDGER_IMMUTABLE/);
  });
});
