/** برنامهٔ پرداخت: مبلغ هر مرسوله در هر نوع پرداخت. تنها منبع محاسبهٔ تعهد (سرور)، بدون هیچ ورودی مبلغ از کلاینت.
 *
 *  مبلغ‌ها همیشه جدا نگه داشته می‌شوند و total_rial هرگز بازنویسی نمی‌شود:
 *   - مبلغ اولیه        = total_rial
 *   - تعدیل تعهد        = adjusted_rial  (اقلام لغوشده/برگشتی)
 *   - پرداخت            = paid_rial
 *   - بازپرداخت         = refunded_rial  (همهٔ انواع)
 *   - بازگشتِ پرداخت    = reversed_rial  (بخشی از بازپرداخت که پرداختِ تعهدِ کاسته‌شده را برمی‌گرداند: لغو/مرجوعی)
 *   - تعهد باقی‌مانده   = max(0, total - adjusted - (paid - reversed)); مرسولهٔ لغوشده صفر.
 *  بازپرداخت جبرانی (compensation: بدون اقلام و بدون مرجوعی) تعهد را تغییر نمی‌دهد؛ بازپرداخت جزئی مرسولهٔ فعال آن را نمی‌بندد.
 *  لغو کامل (مرسولهٔ ارسال‌نشده) fulfillment_status را cancelled می‌کند و تعهد را صفر می‌کند. */
export type Kind = "deposit" | "full" | "remaining";
type N = bigint | number;
interface G { id: string; total_rial: N; paid_rial: N; deposit_enabled: unknown; deposit_rial: N; refunded_rial?: N; adjusted_rial?: N; reversed_rial?: N; fulfillment_status?: string }
const big = (v: N | undefined) => BigInt(v ?? 0);
/** تعهد پس از تعدیل (مبلغ اولیه منهای اقلام لغوشده/برگشتی). */
export const commitment = (g: Pick<G, "total_rial" | "adjusted_rial">): bigint => { const c = big(g.total_rial) - big(g.adjusted_rial); return c > 0n ? c : 0n; };
/** پرداخت مؤثر برای تعهد: پرداخت منهای بخشی که برای لغو/مرجوعی برگشته (بازپرداخت جبرانی کم نمی‌شود). */
export const effectivePaid = (g: Pick<G, "paid_rial" | "reversed_rial">): bigint => big(g.paid_rial) - big(g.reversed_rial);
export const groupDue = (g: G): bigint => { if (g.fulfillment_status === "cancelled") return 0n; const d = commitment(g) - effectivePaid(g); return d > 0n ? d : 0n; };
export const orderDue = (groups: G[]): bigint => groups.reduce((n, g) => n + groupDue(g), 0n);
export const planFor = (groups: G[], kind: Kind, orderPaid: bigint, orderRefunded: bigint): { groupId: string; amount: bigint }[] => {
  void orderRefunded; // محاسبه در سطح مرسوله است: بازپرداخت/لغو یک مرسوله پرداخت مرسولهٔ دیگر را نمی‌بندد
  const out: { groupId: string; amount: bigint }[] = [];
  for (const g of groups) {
    const due = groupDue(g); if (due <= 0n) continue; // مرسولهٔ لغوشده یا بدون تعهد پرداخت جدید نمی‌گیرد؛ بازپرداخت جزئی مرسولهٔ فعال حذفش نمی‌کند
    const total = commitment(g);
    if (kind === "full") out.push({ groupId: g.id, amount: due });
    else if (kind === "remaining") { if (orderPaid > 0n) out.push({ groupId: g.id, amount: due }); }
    else if (orderPaid === 0n) { const dep = g.deposit_enabled ? big(g.deposit_rial) : total; out.push({ groupId: g.id, amount: dep > 0n ? dep : total }); } // فروشندهٔ بدون بیعانه کل مبلغ را در همین مرحله می‌گیرد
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
