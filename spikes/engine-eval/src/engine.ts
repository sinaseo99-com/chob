/**
 * نمونه فنی بسته ۰: منطق حساس فروشگاه چندفروشنده روی MariaDB/MySQL واقعی (ADR-015).
 * هدف: اثبات پنج سناریوی دشوار + بیعانه/نرخ اختصاصی/اشتراک؛ نه کد نهایی محصول.
 * همه مبالغ ریال صحیح (bigint). هیچ مبلغی از کلاینت پذیرفته نمی‌شود.
 */
import { randomUUID } from "node:crypto";
import type { Client, Pool } from "../../../src/db/pool.js";
import { isDuplicateKey, tx } from "../../../src/db/pool.js";
import { allocateByWeights, applyRateBp, divRoundHalfUp } from "../../../src/shared/money.js";

export class DomainError extends Error { constructor(public code: string, msg?: string) { super(msg ?? code); } }

export interface LineInput { sellerId: number; sku: string; qty: number; unitPrice: bigint; sellerDiscount?: bigint }
export interface PlaceOrderInput {
  idemKey: string; customerId: string; lines: LineInput[];
  shipping?: Record<number, bigint>; paymentMode?: Record<number, "full" | "deposit">;
  platformSubsidy?: bigint; reservationTtlSec?: number;
}
type Leaf = { sellerId: number; sku: string; parent: string | null; qty: number; gross: bigint; sellerDiscount: bigint };

// ───────── رزرو اتمی (INV-04) ─────────
/** رزرو اتمی با به‌روزرسانی شرطی: اگر موجودی کافی نباشد، هیچ ردیفی تغییر نمی‌کند. */
export async function reserveStock(c: Client, sellerId: number, sku: string, qty: number): Promise<boolean> {
  const r = await c.query(
    `UPDATE spike_stock SET reserved = reserved + $3 WHERE seller_id=$1 AND sku=$2 AND sellable - reserved >= $3`, [sellerId, sku, qty]);
  return r.rowCount === 1;
}
export async function releaseStock(c: Client, sellerId: number, sku: string, qty: number) {
  await c.query(`UPDATE spike_stock SET reserved = reserved - $3 WHERE seller_id=$1 AND sku=$2`, [sellerId, sku, qty]);
}
/** موجودی قابل فروش یک ست = کمینهٔ ⌊قابل‌فروش جزء ÷ تعداد لازم⌋ (INV-06). */
export async function bundleAvailable(pool: Pool, sellerId: number, bundleSku: string): Promise<number> {
  const { rows } = await pool.query<{ n: bigint | null }>(
    `SELECT MIN((s.sellable - s.reserved) DIV b.qty) AS n FROM spike_bundle_components b
     JOIN spike_stock s ON s.seller_id=b.seller_id AND s.sku=b.component_sku WHERE b.seller_id=$1 AND b.bundle_sku=$2`, [sellerId, bundleSku]);
  return Number(rows[0]?.n ?? 0n);
}

// ───────── ثبت سفارش چندفروشنده ─────────
export async function placeOrder(pool: Pool, inp: PlaceOrderInput): Promise<{ orderId: string; created: boolean }> {
  return tx(pool, async (c) => {
    // تکرار درخواست (ORD-10): کلید یکتا؛ درخواست دوم همان سفارش را برمی‌گرداند
    const orderId = randomUUID();
    try {
      await c.query(`INSERT INTO spike_orders(id, idem_key, customer_id, status) VALUES ($1,$2,$3,'awaiting_payment')`, [orderId, inp.idemKey, inp.customerId]);
    } catch (e) {
      if (!isDuplicateKey(e)) throw e;
      const ex = await c.query<{ id: string }>(`SELECT id FROM spike_orders WHERE idem_key=$1`, [inp.idemKey]);
      return { orderId: ex.rows[0]!.id, created: false };
    }
    const plat = (await c.query<{ commission_default_bp: number; deposit_bp: number; version: number }>(`SELECT * FROM spike_platform`)).rows[0]!;

    // باز کردن ست به اجزا؛ مبلغ ست بین اجزا به نسبت قیمت لیست با قاعدهٔ ثابت تقسیم می‌شود (FIN-03)
    const leaves: Leaf[] = [];
    for (const l of inp.lines) {
      const comps = (await c.query<{ component_sku: string; qty: number; list_price: bigint }>(
        `SELECT component_sku, qty, list_price FROM spike_bundle_components WHERE seller_id=$1 AND bundle_sku=$2 ORDER BY component_sku`, [l.sellerId, l.sku])).rows;
      const gross = l.unitPrice * BigInt(l.qty);
      const disc = l.sellerDiscount ?? 0n;
      if (comps.length === 0) leaves.push({ sellerId: l.sellerId, sku: l.sku, parent: null, qty: l.qty, gross, sellerDiscount: disc });
      else {
        const w = comps.map((x) => x.list_price * BigInt(x.qty));
        const g = allocateByWeights(gross, w), d = allocateByWeights(disc, w);
        comps.forEach((x, i) => leaves.push({ sellerId: l.sellerId, sku: x.component_sku, parent: l.sku, qty: x.qty * l.qty, gross: g[i]!, sellerDiscount: d[i]! }));
      }
    }
    // رزرو به ترتیب ثابت (جلوگیری از بن‌بست)، همه‌یاهیچ: شکست هر قلم کل تراکنش را برمی‌گرداند
    const need = new Map<string, { sellerId: number; sku: string; qty: number }>();
    for (const lf of leaves) { const k = `${lf.sellerId}|${lf.sku}`; const e = need.get(k); if (e) e.qty += lf.qty; else need.set(k, { sellerId: lf.sellerId, sku: lf.sku, qty: lf.qty }); }
    const ttl = inp.reservationTtlSec ?? 900;
    for (const n of [...need.values()].sort((a, b) => a.sellerId - b.sellerId || a.sku.localeCompare(b.sku))) {
      if (!(await reserveStock(c, n.sellerId, n.sku, n.qty))) throw new DomainError("OUT_OF_STOCK", `موجودی ${n.sku} کافی نیست`);
      await c.query(`INSERT INTO spike_reservations(id, order_id, seller_id, sku, qty, status, expires_at) VALUES ($1,$2,$3,$4,$5,'active', DATE_ADD(NOW(6), INTERVAL $6 SECOND))`, [randomUUID(), orderId, n.sellerId, n.sku, n.qty, ttl]);
    }
    // سهم یارانهٔ پلتفرم (کد تخفیف) بین همهٔ برگ‌ها به نسبت مبنا
    const bases = leaves.map((l) => l.gross - l.sellerDiscount);
    const subsidy = bases.some((b) => b > 0n) ? allocateByWeights(inp.platformSubsidy ?? 0n, bases) : bases.map(() => 0n);

    const sellerIds = [...new Set(leaves.map((l) => l.sellerId))].sort((a, b) => a - b);
    let orderTotal = 0n;
    for (const sid of sellerIds) {
      const s = (await c.query<{ deposit_enabled: boolean; commission_override_bp: number | null }>(`SELECT deposit_enabled, commission_override_bp FROM spike_sellers WHERE id=$1`, [sid])).rows[0];
      if (!s) throw new DomainError("UNKNOWN_SELLER");
      const mode = inp.paymentMode?.[sid] ?? "full";
      if (mode === "deposit" && !s.deposit_enabled) throw new DomainError("DEPOSIT_NOT_ALLOWED", "بیعانه برای این فروشنده فعال نیست");
      // اولویت: نرخ اختصاصی (حتی صفر) ← پیش‌فرض عمومی؛ منبع و نسخه روی زیرسفارش ثبت می‌شود (FIN-01/FIN-11)
      const rate = s.commission_override_bp ?? plat.commission_default_bp;
      const source = s.commission_override_bp !== null ? "seller_override" : "platform_default";
      const idx = leaves.map((l, i) => (l.sellerId === sid ? i : -1)).filter((i) => i >= 0);
      let itemsCash = 0n;
      const rows = idx.map((i) => {
        const l = leaves[i]!, base = l.gross - l.sellerDiscount, comm = applyRateBp(base, rate), cash = base - subsidy[i]!;
        itemsCash += cash; return { l, base, comm, cash, sub: subsidy[i]! };
      });
      const ship = inp.shipping?.[sid] ?? 0n, total = itemsCash + ship;
      const payNow = mode === "deposit" ? divRoundHalfUp(total * BigInt(plat.deposit_bp), 10_000n) : total;
      const subId = randomUUID();
      await c.query(
        `INSERT INTO spike_sub_orders(id, order_id, seller_id, payment_mode, shipping, items_cash, total, pay_now, balance, commission_rate_bp, commission_source, platform_version)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [subId, orderId, sid, mode, ship, itemsCash, total, payNow, total - payNow, rate, source, plat.version]);
      for (const r of rows) {
        await c.query(`INSERT INTO spike_order_items(id, sub_order_id, sku, parent_bundle_sku, qty, gross, seller_discount, subsidy, base, commission, seller_net, cash_paid)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [randomUUID(), subId, r.l.sku, r.l.parent, r.l.qty, r.l.gross, r.l.sellerDiscount, r.sub, r.base, r.comm, r.base - r.comm, r.cash]);
      }
      orderTotal += total;
    }
    await c.query(`UPDATE spike_orders SET total=$2 WHERE id=$1`, [orderId, orderTotal]); // «مهر»: تریگر جمع زیرسفارش‌ها را می‌سنجد (ORD-02)
    return { orderId, created: true };
  });
}

// ───────── پرداخت ─────────
export interface Gateway { verify(providerRef: string): Promise<{ status: "paid" | "failed" | "unknown"; amount: bigint }> }
export class FakeGateway implements Gateway {
  private m = new Map<string, { status: "paid" | "failed" | "unknown"; amount: bigint }>();
  set(ref: string, status: "paid" | "failed" | "unknown", amount: bigint) { this.m.set(ref, { status, amount }); }
  async verify(ref: string) { return this.m.get(ref) ?? { status: "unknown" as const, amount: 0n }; }
}

/** مبلغ فقط از پایگاه داده محاسبه می‌شود؛ ورودی مبلغ از کلاینت وجود ندارد (PAY-02). */
export async function createPayment(pool: Pool, orderId: string, kind: "initial" | "balance", provider = "sandbox") {
  return tx(pool, async (c) => {
    await c.query(`SELECT 1 FROM spike_orders WHERE id=$1 FOR UPDATE`, [orderId]);
    const subs = (await c.query<{ id: string; pay_now: bigint; balance: bigint; paid: bigint; total: bigint }>(`SELECT id, pay_now, balance, paid, total FROM spike_sub_orders WHERE order_id=$1`, [orderId])).rows;
    const parts = subs.map((s) => ({ id: s.id, amount: kind === "initial" ? (s.paid === 0n ? s.pay_now : 0n) : (s.paid > 0n ? s.total - s.paid : 0n) })).filter((p) => p.amount > 0n);
    const amount = parts.reduce((a, p) => a + p.amount, 0n);
    if (amount === 0n) throw new DomainError("NOTHING_TO_PAY");
    const ref = `${provider}-${orderId.slice(0, 8)}-${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const payId = randomUUID();
    await c.query(`INSERT INTO spike_payments(id, order_id, kind, provider, provider_ref, amount, status) VALUES ($1,$2,$3,$4,$5,$6,'pending')`, [payId, orderId, kind, provider, ref, amount]);
    for (const x of parts) await c.query(`INSERT INTO spike_payment_allocations(payment_id, sub_order_id, amount) VALUES ($1,$2,$3)`, [payId, x.id, x.amount]);
    return { paymentId: payId, providerRef: ref, amount };
  });
}

async function journal(c: Client, key: string, kind: string, lines: [string, bigint, bigint][]) {
  const id = randomUUID();
  try { await c.query(`INSERT INTO spike_ledger_journals(id, jkey, kind, status) VALUES ($1,$2,$3,'open')`, [id, key, kind]); }
  catch (e) { if (isDuplicateKey(e)) return false; throw e; } // سند تکراری: اجرای یکتا
  for (const [acct, d, cr] of lines.filter(([, d, cr]) => d !== 0n || cr !== 0n))
    await c.query(`INSERT INTO spike_ledger_lines(journal_id, account, debit, credit) VALUES ($1,$2,$3,$4)`, [id, acct, d, cr]);
  await c.query(`UPDATE spike_ledger_journals SET status='posted' WHERE id=$1`, [id]); // تریگر توازن را هنگام پست می‌سنجد
  return true;
}

async function reconCase(c: Client, paymentId: string, orderId: string, kind: string) {
  try { await c.query(`INSERT INTO spike_recon_cases(id, payment_id, order_id, kind) VALUES ($1,$2,$3,$4)`, [randomUUID(), paymentId, orderId, kind]); }
  catch (e) { if (!isDuplicateKey(e)) throw e; }
}

export type PaymentOutcome = "applied" | "duplicate" | "not_paid" | "amount_mismatch" | "late_reallocated" | "late_needs_reconciliation";

/**
 * وب‌هوک/بازگشت مرورگر: اعتبار فقط با استعلام معتبر درگاه (PAY-03)، اجرای یکتا (PAY-04)،
 * پرداخت دیررس (PAY-07). هر دو مسیر (وب‌هوک و بازیابی) همین تابع را صدا می‌زنند (PAY-06).
 */
export async function handlePaymentEvent(pool: Pool, gw: Gateway, ev: { provider: string; eventId: string; providerRef: string }): Promise<PaymentOutcome> {
  const v = await gw.verify(ev.providerRef); // خارج از تراکنش: قفل در انتظار شبکه نماند
  return tx(pool, async (c) => {
    try { await c.query(`INSERT INTO spike_webhook_events(provider, event_id) VALUES ($1,$2)`, [ev.provider, ev.eventId]); } catch (e) { if (!isDuplicateKey(e)) throw e; }
    const pay = (await c.query<{ id: string; order_id: string; amount: bigint; status: string; kind: string }>(
      `SELECT id, order_id, amount, status, kind FROM spike_payments WHERE provider=$1 AND provider_ref=$2 FOR UPDATE`, [ev.provider, ev.providerRef])).rows[0];
    if (!pay) throw new DomainError("UNKNOWN_PAYMENT");
    // ثبت رویداد برای ردیابی؛ تصمیم تکراری‌بودن از وضعیت قفل‌شدهٔ پرداخت می‌آید، نه از وجود رویداد
    if (pay.status === "succeeded") return "duplicate";
    const order = (await c.query<{ id: string; status: string }>(`SELECT id, status FROM spike_orders WHERE id=$1 FOR UPDATE`, [pay.order_id])).rows[0]!;
    if (v.status !== "paid") { await c.query(`UPDATE spike_payments SET status=$2 WHERE id=$1`, [pay.id, v.status === "failed" ? "failed" : "unknown"]); return "not_paid"; }
    if (v.amount !== pay.amount) {
      await c.query(`UPDATE spike_payments SET status='mismatch' WHERE id=$1`, [pay.id]);
      await reconCase(c, pay.id, pay.order_id, "amount_mismatch");
      return "amount_mismatch";
    }
    await c.query(`UPDATE spike_payments SET status='succeeded' WHERE id=$1`, [pay.id]);
    const allocs = (await c.query<{ sub_order_id: string; amount: bigint }>(`SELECT sub_order_id, amount FROM spike_payment_allocations WHERE payment_id=$1`, [pay.id])).rows;
    // پول واقعاً دریافت شده؛ همیشه در دفتر ثبت می‌شود حتی اگر موجودی از دست رفته باشد
    for (const a of allocs) await journal(c, `pay:${pay.id}:${a.sub_order_id}`, "payment_received", [["gateway_clearing", a.amount, 0n], [`customer_funds_held:${a.sub_order_id}`, 0n, a.amount]]);
    let outcome: PaymentOutcome = "applied";
    if (pay.kind === "initial") {
      if (order.status === "awaiting_payment") {
        await c.query(`UPDATE spike_reservations SET status='allocated' WHERE order_id=$1 AND status='active'`, [pay.order_id]); // تبدیل رزرو به تخصیص؛ کسر دوباره نیست
        await c.query(`UPDATE spike_orders SET status='confirmed' WHERE id=$1`, [pay.order_id]);
      } else if (order.status === "expired") {
        const res = (await c.query<{ id: string; seller_id: number; sku: string; qty: number }>(`SELECT id, seller_id, sku, qty FROM spike_reservations WHERE order_id=$1 AND status='expired' ORDER BY seller_id, sku`, [pay.order_id])).rows;
        await c.query("SAVEPOINT realloc");
        let ok = true;
        for (const r of res) if (!(await reserveStock(c, r.seller_id, r.sku, r.qty))) { ok = false; break; }
        if (ok) {
          await c.query(`UPDATE spike_reservations SET status='allocated' WHERE order_id=$1 AND status='expired'`, [pay.order_id]);
          await c.query(`UPDATE spike_orders SET status='confirmed' WHERE id=$1`, [pay.order_id]);
          outcome = "late_reallocated";
        } else {
          await c.query("ROLLBACK TO SAVEPOINT realloc"); // هیچ رزروی نیمه‌کاره نماند
          await c.query(`UPDATE spike_orders SET status='needs_reconciliation' WHERE id=$1`, [pay.order_id]);
          await reconCase(c, pay.id, pay.order_id, "late_payment_no_stock");
          outcome = "late_needs_reconciliation";
        }
      }
    }
    for (const a of allocs) {
      await c.query(`UPDATE spike_sub_orders SET paid = paid + $2 WHERE id=$1`, [a.sub_order_id, a.amount]);
      if (outcome !== "late_needs_reconciliation") await recognizeIfFullyPaid(c, a.sub_order_id);
    }
    return outcome;
  });
}

/** شناسایی مالی وقتی زیرسفارش کامل پرداخت شد: وجه نگه‌داشته‌شده ← طلب فروشنده + کمیسیون (FIN-02/04). */
async function recognizeIfFullyPaid(c: Client, subId: string) {
  const so = (await c.query<{ id: string; seller_id: number; total: bigint; paid: bigint; shipping: bigint; recognized: boolean }>(`SELECT id, seller_id, total, paid, shipping, recognized FROM spike_sub_orders WHERE id=$1 FOR UPDATE`, [subId])).rows[0]!;
  if (so.recognized || so.paid !== so.total) return;
  const sums = (await c.query<{ comm: bigint; net: bigint; sub_sum: bigint; cash: bigint }>(`SELECT COALESCE(SUM(commission),0) comm, COALESCE(SUM(seller_net),0) net, COALESCE(SUM(subsidy),0) sub_sum, COALESCE(SUM(cash_paid),0) cash FROM spike_order_items WHERE sub_order_id=$1`, [subId])).rows[0]!;
  await journal(c, `recognize:${subId}`, "sale_recognized", [
    [`customer_funds_held:${subId}`, so.total, 0n], ["platform_discount_expense", sums.sub_sum, 0n],
    [`seller_payable:${so.seller_id}`, 0n, sums.net + so.shipping], ["commission_revenue", 0n, sums.comm],
  ]);
  await c.query(`UPDATE spike_sub_orders SET recognized=true WHERE id=$1`, [subId]);
}

/** آزادسازی رزروهای منقضی (INV-05). با قفل سفارش، در رقابت با وب‌هوک امن است. */
export async function expireReservations(pool: Pool, nowSql = "NOW(6)"): Promise<number> {
  return tx(pool, async (c) => {
    const ords = (await c.query<{ id: string }>(`SELECT id FROM spike_orders o WHERE status='awaiting_payment' AND EXISTS (SELECT 1 FROM spike_reservations r WHERE r.order_id=o.id AND r.status='active' AND r.expires_at < ${nowSql}) FOR UPDATE SKIP LOCKED`)).rows;
    for (const o of ords) {
      const rs = (await c.query<{ seller_id: number; sku: string; qty: number }>(`SELECT seller_id, sku, qty FROM spike_reservations WHERE order_id=$1 AND status='active' ORDER BY seller_id, sku FOR UPDATE`, [o.id])).rows;
      await c.query(`UPDATE spike_reservations SET status='expired' WHERE order_id=$1 AND status='active'`, [o.id]);
      for (const r of rs) await releaseStock(c, r.seller_id, r.sku, r.qty);
      await c.query(`UPDATE spike_orders SET status='expired' WHERE id=$1`, [o.id]);
    }
    return ords.length;
  });
}

// ───────── خروج کالا (INV-03) ─────────
/** خروج کالا: تخصیص به کسر واقعی تبدیل می‌شود (هم قابل‌فروش و هم رزرو کم می‌شوند). فقط یک‌بار. */
export async function shipOrder(pool: Pool, orderId: string) {
  return tx(pool, async (c) => {
    const o = (await c.query<{ status: string }>(`SELECT status FROM spike_orders WHERE id=$1 FOR UPDATE`, [orderId])).rows[0];
    if (!o || o.status !== "confirmed") throw new DomainError("NOT_SHIPPABLE", `وضعیت سفارش ${o?.status}`);
    const rs = (await c.query<{ seller_id: number; sku: string; qty: number }>(`SELECT seller_id, sku, qty FROM spike_reservations WHERE order_id=$1 AND status='allocated' ORDER BY seller_id, sku FOR UPDATE`, [orderId])).rows;
    await c.query(`UPDATE spike_reservations SET status='consumed' WHERE order_id=$1 AND status='allocated'`, [orderId]);
    for (const r of rs) await c.query(`UPDATE spike_stock SET sellable = sellable - $3, reserved = reserved - $3 WHERE seller_id=$1 AND sku=$2`, [r.seller_id, r.sku, r.qty]);
    await c.query(`UPDATE spike_orders SET status='shipped' WHERE id=$1`, [orderId]);
  });
}

// ───────── مرجوعی/استرداد در سطح قلم (RMA-01، PAY-09، FIN-09) ─────────
/** سهم تجمعی: مجموع بخش‌های متوالی دقیقاً برابر مبلغ کل می‌شود. */
const cumulative = (amount: bigint, qty: number, k: number) => divRoundHalfUp(amount * BigInt(k), BigInt(qty));

export async function refundItem(pool: Pool, itemId: string, qty: number, qcPassed: boolean) {
  return tx(pool, async (c) => {
    const it = (await c.query<{ id: string; sub_order_id: string; sku: string; qty: number; returned_qty: number; commission: bigint; seller_net: bigint; subsidy: bigint; cash_paid: bigint }>(`SELECT * FROM spike_order_items WHERE id=$1 FOR UPDATE`, [itemId])).rows[0];
    if (!it) throw new DomainError("UNKNOWN_ITEM");
    if (qty <= 0 || it.returned_qty + qty > it.qty) throw new DomainError("RETURN_QTY_EXCEEDS");
    const so = (await c.query<{ seller_id: number; order_id: string; recognized: boolean }>(`SELECT seller_id, order_id, recognized FROM spike_sub_orders WHERE id=$1`, [it.sub_order_id])).rows[0]!;
    if (!so.recognized) throw new DomainError("NOT_RECOGNIZED", "تا پرداخت کامل، استرداد مالی مجاز نیست");
    const ord = (await c.query<{ status: string }>(`SELECT status FROM spike_orders WHERE id=$1`, [so.order_id])).rows[0]!;
    if (ord.status !== "shipped") throw new DomainError("NOT_SHIPPED", "مرجوعی فقط برای کالای ارسال‌شده است؛ پیش از ارسال، لغو قلم لازم است");
    const a = it.returned_qty, b = it.returned_qty + qty;
    const d = (x: bigint) => cumulative(x, it.qty, b) - cumulative(x, it.qty, a);
    const comm = d(it.commission), net = d(it.seller_net), sub = d(it.subsidy), cash = d(it.cash_paid);
    const pay = (await c.query<{ id: string }>(`SELECT id FROM spike_payments WHERE order_id=$1 AND status='succeeded' ORDER BY (refunded < amount) DESC, id LIMIT 1 FOR UPDATE`, [so.order_id])).rows[0]!;
    await c.query(`UPDATE spike_payments SET refunded = refunded + $2 WHERE id=$1`, [pay.id, cash]); // سقف استرداد با CHECK پایگاه داده
    await c.query(`UPDATE spike_order_items SET returned_qty=$2 WHERE id=$1`, [itemId, b]);
    await c.query(`INSERT INTO spike_returns(id, order_item_id, qty, qc_passed) VALUES ($1,$2,$3,$4)`, [randomUUID(), itemId, qty, qcPassed]);
    await journal(c, `refund:${itemId}:${a}-${b}`, "refund", [
      [`seller_payable:${so.seller_id}`, net, 0n], ["commission_revenue", comm, 0n], ["platform_discount_expense", 0n, sub], ["gateway_clearing", 0n, cash],
    ]);
    // فقط پس از کنترل کیفیت به موجودی سالم برمی‌گردد (INV-10)؛ و ست مشترک خودکار اصلاح می‌شود چون ظرفیت ست مشتق است
    if (qcPassed) await c.query(`UPDATE spike_stock SET sellable = sellable + $3 WHERE seller_id=$1 AND sku=$2`, [so.seller_id, it.sku, qty]);
    return { comm, net, sub, cash };
  });
}

// ───────── اشتراک (SUB-02/03) ─────────
export async function applyRenewal(pool: Pool, invoiceId: string): Promise<boolean> {
  return tx(pool, async (c) => {
    const inv = (await c.query<{ seller_id: number; period_days: number; status: string }>(`SELECT seller_id, period_days, status FROM spike_subscription_invoices WHERE id=$1 FOR UPDATE`, [invoiceId])).rows[0];
    if (!inv || inv.status === "paid") return false; // فقط یک بار اعمال می‌شود
    await c.query(`UPDATE spike_subscription_invoices SET status='paid', paid_at=NOW(6) WHERE id=$1`, [invoiceId]);
    await c.query(`UPDATE spike_sellers SET sub_valid_until = DATE_ADD(GREATEST(COALESCE(sub_valid_until, UTC_DATE()), UTC_DATE()), INTERVAL $2 DAY) WHERE id=$1`, [inv.seller_id, inv.period_days]);
    return true; // نرخ کمیسیون دست‌نخورده می‌ماند
  });
}

// ───────── گزارش‌های کمکی آزمون ─────────
export async function balances(pool: Pool): Promise<Map<string, bigint>> {
  const { rows } = await pool.query<{ account: string; bal: bigint }>(`SELECT account, SUM(debit) - SUM(credit) bal FROM spike_ledger_lines GROUP BY account`);
  return new Map(rows.map((r) => [r.account, r.bal]));
}
