/** برنامهٔ پرداخت: مبلغ هر مرسوله در هر نوع پرداخت. تنها منبع محاسبه (سرور)، بدون هیچ ورودی مبلغ از کلاینت. */
export type Kind = "deposit" | "full" | "remaining";
interface G { id: string; total_rial: bigint | number; paid_rial: bigint | number; deposit_enabled: unknown; deposit_rial: bigint | number; refunded_rial?: bigint | number; fulfillment_status?: string }
/** تعهد پرداخت‌نشدهٔ یک مرسوله: مرسولهٔ بازپرداخت‌شده/لغوشده تعهدی ندارد (همان شرط planFor)؛ مبلغ اولیه، پرداخت و بازپرداخت جدا می‌مانند. */
export const groupDue = (g: G): bigint => { if (BigInt(g.refunded_rial ?? 0) > 0n || g.fulfillment_status === "cancelled") return 0n; const d = BigInt(g.total_rial) - BigInt(g.paid_rial); return d > 0n ? d : 0n; };
export const orderDue = (groups: G[]): bigint => groups.reduce((n, g) => n + groupDue(g), 0n);
export const planFor = (groups: G[], kind: Kind, orderPaid: bigint, orderRefunded: bigint): { groupId: string; amount: bigint }[] => {
  void orderRefunded; // محاسبه در سطح مرسوله است: بازپرداخت/لغو یک مرسوله پرداخت مرسولهٔ دیگر را نمی‌بندد
  const out: { groupId: string; amount: bigint }[] = [];
  for (const g of groups) {
    if (BigInt(g.refunded_rial ?? 0) > 0n || g.fulfillment_status === "cancelled") continue; // مرسولهٔ بازپرداخت‌شده/لغوشده دیگر پرداخت جدید نمی‌گیرد
    const total = BigInt(g.total_rial), paid = BigInt(g.paid_rial), due = total - paid; if (due <= 0n) continue;
    if (kind === "full") out.push({ groupId: g.id, amount: due });
    else if (kind === "remaining") { if (orderPaid > 0n) out.push({ groupId: g.id, amount: due }); }
    else if (orderPaid === 0n) { const dep = g.deposit_enabled ? BigInt(g.deposit_rial) : total; out.push({ groupId: g.id, amount: dep > 0n ? dep : total }); } // فروشندهٔ بدون بیعانه کل مبلغ را در همین مرحله می‌گیرد
  }
  return out;
};
export function paymentOptions(groups: G[], orderPaid: bigint, orderRefunded: bigint): { kind: Kind; amount: bigint }[] {
  const res: { kind: Kind; amount: bigint }[] = [];
  const sum = (k: Kind) => planFor(groups, k, orderPaid, orderRefunded).reduce((n, x) => n + x.amount, 0n);
  if (orderPaid === 0n) { const d = sum("deposit"), f = sum("full"); if (f > 0n) { if (groups.some((g) => g.deposit_enabled && BigInt(g.deposit_rial) > 0n) && d < f) res.push({ kind: "deposit", amount: d }); res.push({ kind: "full", amount: f }); } }
  else { const r = sum("remaining"); if (r > 0n) res.push({ kind: "remaining", amount: r }); }
  return res;
}
