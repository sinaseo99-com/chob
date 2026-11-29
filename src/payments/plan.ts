/** برنامهٔ پرداخت: مبلغ هر مرسوله در هر نوع پرداخت. تنها منبع محاسبه (سرور)، بدون هیچ ورودی مبلغ از کلاینت. */
export type Kind = "deposit" | "full" | "remaining";
interface G { id: string; total_rial: bigint | number; paid_rial: bigint | number; deposit_enabled: unknown; deposit_rial: bigint | number }
export const planFor = (groups: G[], kind: Kind, orderPaid: bigint, orderRefunded: bigint): { groupId: string; amount: bigint }[] => {
  if (orderRefunded > 0n) return []; // پس از بازپرداخت، پرداخت جدید روی همان سفارش مجاز نیست
  const out: { groupId: string; amount: bigint }[] = [];
  for (const g of groups) {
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
