/** دفتر مالی دوطرفهٔ فقط‌افزودنی. هر تراکنش باید متوازن باشد؛ (kind, ref_id) یکتا ⇒ ثبت تکراری بی‌اثر (idempotent). */
import { randomUUID } from "node:crypto";
import type { Queryable } from "../db/pool.js";
import { HttpError } from "../iam/service.js";

export type Account = "gateway_funds" | "seller_payable" | "platform_commission" | "unapplied_funds";
export interface Line { account: Account; sellerId?: string; groupId?: string; debit?: bigint; credit?: bigint }

/** @returns false اگر همین (kind, refId) قبلاً ثبت شده بود. */
export async function post(q: Queryable, kind: "payment" | "refund" | "payout" | "unapplied_return", refId: string, memo: string, lines: Line[]): Promise<boolean> {
  const ls = lines.filter((l) => (l.debit ?? 0n) > 0n || (l.credit ?? 0n) > 0n);
  const d = ls.reduce((n, l) => n + (l.debit ?? 0n), 0n), c = ls.reduce((n, l) => n + (l.credit ?? 0n), 0n);
  if (!ls.length || d !== c) throw new HttpError(500, "ledger_unbalanced", "تراکنش مالی متوازن نیست.");
  if ((await q.query("SELECT 1 FROM fin_txns WHERE kind = $1 AND ref_id = $2 FOR UPDATE", [kind, refId])).rowCount) return false;
  const id = randomUUID();
  await q.query("INSERT INTO fin_txns(id, kind, ref_id, memo) VALUES ($1,$2,$3,$4)", [id, kind, refId, memo.slice(0, 200)]);
  let n = 0;
  for (const l of ls) await q.query("INSERT INTO fin_lines(txn_id, line_no, account, seller_id, group_id, debit, credit) VALUES ($1,$2,$3,$4,$5,$6,$7)", [id, ++n, l.account, l.sellerId ?? null, l.groupId ?? null, l.debit ?? 0n, l.credit ?? 0n]);
  return true;
}

/** مانده‌ها: بدهکار−بستانکار. برای حساب‌های بدهی (seller_payable) مانده بستانکار مثبت است. */
export async function trialBalance(q: Queryable) {
  const t = (await q.query<{ account: string; d: bigint; c: bigint }>("SELECT account, COALESCE(SUM(debit),0) AS d, COALESCE(SUM(credit),0) AS c FROM fin_lines GROUP BY account ORDER BY account")).rows;
  const unbalanced = (await q.query<{ txn_id: string }>("SELECT txn_id FROM fin_lines GROUP BY txn_id HAVING SUM(debit) <> SUM(credit)")).rows.map((r) => r.txn_id);
  const dt = t.reduce((n, r) => n + BigInt(r.d), 0n), ct = t.reduce((n, r) => n + BigInt(r.c), 0n);
  return { accounts: t.map((r) => ({ account: r.account, debit: String(r.d), credit: String(r.c), balance: String(BigInt(r.d) - BigInt(r.c)) })), totalDebit: String(dt), totalCredit: String(ct), balanced: dt === ct && unbalanced.length === 0, unbalancedTxns: unbalanced };
}
export async function sellerPayable(q: Queryable, sellerId: string): Promise<bigint> {
  const r = (await q.query<{ b: bigint | null }>("SELECT COALESCE(SUM(credit) - SUM(debit), 0) AS b FROM fin_lines WHERE account = 'seller_payable' AND seller_id = $1", [sellerId])).rows[0]!;
  return BigInt(r.b ?? 0n);
}
