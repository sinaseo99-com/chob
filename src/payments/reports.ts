/** گزارش‌های مالی فقط‌خواندنی برای پنل: فهرست اسناد دفتر کل و خلاصهٔ مالی (همه‌چیز از دفتر و جدول‌ها؛ هیچ محاسبهٔ مالی در مرورگر نیست). */
import type { Pool } from "../db/pool.js";
import { trialBalance } from "./ledger.js";
import { settlementPreview } from "./settlement.js";

const s = (n: bigint | number | string | null | undefined) => String(n ?? 0);

/** اسناد دفتر کل. با sellerId فقط ردیف‌های همان فروشنده دیده می‌شود (حساب‌های پلتفرمی بدون seller_id پنهان‌اند). */
export async function ledgerList(pool: Pool, o: { sellerId?: string | null; limit?: number; beforeSeq?: number } = {}) {
  const limit = Math.min(Math.max(o.limit ?? 100, 1), 200);
  const a: unknown[] = []; const w: string[] = [];
  if (o.sellerId) { a.push(o.sellerId); w.push(`EXISTS (SELECT 1 FROM fin_lines l WHERE l.txn_id = t.id AND l.seller_id = $${a.length})`); }
  if (o.beforeSeq) { a.push(o.beforeSeq); w.push(`t.seq < $${a.length}`); }
  const txns = (await pool.query<any>(`SELECT t.id, t.seq, t.kind, t.ref_id, t.memo, t.created_at FROM fin_txns t ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY t.seq DESC LIMIT ${limit}`, a)).rows;
  if (!txns.length) return { entries: [], nextBeforeSeq: null as number | null };
  const ids = txns.map((t) => t.id);
  const ph = ids.map((_, i) => `$${i + 1}`).join(",");
  const lines = (await pool.query<any>(`SELECT txn_id, line_no, account, seller_id, debit, credit FROM fin_lines WHERE txn_id IN (${ph}) ORDER BY txn_id, line_no`, ids)).rows;
  // شمارهٔ سفارش: payment/refund → سفارش مربوط؛ payout/unapplied_return → ندارد (unapplied_return از پرداخت می‌آید)
  const refs = txns.map((t) => t.ref_id); const rph = refs.map((_, i) => `$${i + 1}`).join(",");
  const fromPay = new Map<string, string>((await pool.query<any>(`SELECT p.id, o.number FROM pay_payments p JOIN orders_orders o ON o.id = p.order_id WHERE p.id IN (${rph})`, refs)).rows.map((r) => [r.id, r.number]));
  const fromRef = new Map<string, string>((await pool.query<any>(`SELECT r.id, o.number FROM pay_refunds r JOIN orders_orders o ON o.id = r.order_id WHERE r.id IN (${rph})`, refs)).rows.map((r) => [r.id, r.number]));
  const entries = txns.map((t) => {
    const ls = lines.filter((l) => l.txn_id === t.id && (!o.sellerId || l.seller_id === o.sellerId));
    return { id: t.id, seq: Number(t.seq), kind: t.kind as string, memo: t.memo as string, createdAt: t.created_at, order: fromPay.get(t.ref_id) ?? fromRef.get(t.ref_id) ?? null,
      lines: ls.map((l) => ({ account: l.account as string, sellerId: (l.seller_id as string | null) ?? null, debit: s(l.debit), credit: s(l.credit) })),
      debit: s(ls.reduce((n, l) => n + BigInt(l.debit), 0n)), credit: s(ls.reduce((n, l) => n + BigInt(l.credit), 0n)),
      /** اثر خالص روی بدهی به فروشنده (بستانکار − بدهکار حساب seller_payable)؛ محاسبه در سرور تا مرورگر حساب نکند */
      amount: s(ls.filter((l) => l.account === "seller_payable").reduce((n, l) => n + BigInt(l.credit) - BigInt(l.debit), 0n)) };
  });
  return { entries, nextBeforeSeq: txns.length === limit ? Number(txns[txns.length - 1].seq) : null };
}

/** خلاصهٔ مالی. پلتفرم: مانده‌های دفتر؛ فروشنده: پیش‌نمایش تسویهٔ همان فروشنده (نگه‌داشته/قابل‌تسویه/در جریان/پرداخت‌شده جدا). */
export async function financeSummary(pool: Pool, sellerId?: string | null) {
  if (sellerId) return { scope: "seller" as const, ...(await settlementPreview(pool, sellerId)) };
  const tb = await trialBalance(pool); const bal = (a: string) => tb.accounts.find((x) => x.account === a)?.balance ?? "0";
  const c = (await pool.query<any>("SELECT COALESCE(SUM(CASE WHEN status='paid' THEN amount_rial END),0) AS paid, COALESCE(SUM(CASE WHEN status IN ('requested','approved') THEN amount_rial END),0) AS inflight, COALESCE(SUM(CASE WHEN status='needs_review' THEN 1 END),0) AS review FROM fin_settlements")).rows[0]!;
  const un = (await pool.query<any>("SELECT COUNT(*) AS n, COALESCE(SUM(unapplied_rial),0) AS amt FROM pay_payments WHERE unapplied_rial > 0 AND unapplied_returned_at IS NULL")).rows[0]!;
  return { scope: "platform" as const, balanced: tb.balanced, gatewayFunds: bal("gateway_funds"), sellerPayable: s(-BigInt(bal("seller_payable"))), platformCommission: s(-BigInt(bal("platform_commission"))), unappliedFunds: s(-BigInt(bal("unapplied_funds"))),
    settlementsPaid: s(c.paid), settlementsInFlight: s(c.inflight), settlementsNeedingReview: Number(c.review), unappliedPayments: Number(un.n), unappliedAmount: s(un.amt) };
}

export async function unappliedList(pool: Pool) {
  return (await pool.query<any>("SELECT p.id, p.order_id, o.number AS order_number, p.amount_rial, p.unapplied_rial, p.created_at FROM pay_payments p JOIN orders_orders o ON o.id = p.order_id WHERE p.unapplied_rial > 0 AND p.unapplied_returned_at IS NULL ORDER BY p.created_at DESC LIMIT 200")).rows
    .map((r) => ({ paymentId: r.id, orderId: r.order_id, order: r.order_number, amount: s(r.amount_rial), unapplied: s(r.unapplied_rial), createdAt: r.created_at }));
}
