/* محاسبهٔ سبد (فقط نمایش؛ مبلغ نهایی همیشه در سرور تعیین می‌شود — بسته ۴). همه bigint ریال، گردکردن نیم‌به‌بالا. */
import { bySlug, sellerById, type Product, type Variant } from "./sample-data";
export type CartItem = { slug: string; variantId: string; qty: number };
export type Line = { item: CartItem; p: Product; v: Variant; unit: bigint; total: bigint };
export type Group = { sellerId: number; sellerName: string; lines: Line[]; items: bigint; shipping: bigint; discount: bigint; total: bigint; depositEnabled: boolean; payNowDeposit: bigint };
export const DEPOSIT_BP = 3000; // نمونه؛ عدد واقعی تعیین نشده
export const COUPONS: Record<string, { type: "percent" | "fixed" | "shipping"; value: number; minRial: bigint }> = {
  TEST10: { type: "percent", value: 10, minRial: 50000000n }, FREESHIP: { type: "shipping", value: 0, minRial: 100000000n },
};
const half = (n: bigint, d: bigint) => (n * 2n + d) / (2n * d);
export function lines(items: CartItem[]): Line[] {
  return items.flatMap((item) => { const p = bySlug(item.slug); const v = p?.variants.find((x) => x.id === item.variantId); if (!p || !v) return []; const unit = BigInt(v.priceRial); return [{ item, p, v, unit, total: unit * BigInt(item.qty) }]; });
}
export function groups(items: CartItem[], coupon?: string): { groups: Group[]; items: bigint; shipping: bigint; discount: bigint; total: bigint; couponOk: boolean; couponMsg: string } {
  const ls = lines(items); const by = new Map<number, Line[]>();
  ls.forEach((l) => by.set(l.p.sellerId, [...(by.get(l.p.sellerId) ?? []), l]));
  const sub = ls.reduce((a, l) => a + l.total, 0n);
  const c = coupon ? COUPONS[coupon.toUpperCase()] : undefined;
  const couponOk = !!c && sub >= c.minRial; const couponMsg = !coupon ? "" : !c ? "کد تخفیف نامعتبر است." : !couponOk ? "مبلغ سبد کمتر از حداقل این کد است." : "کد تخفیف اعمال شد.";
  const gs: Group[] = [...by.entries()].map(([sellerId, gl]) => {
    const s = sellerById(sellerId); const it = gl.reduce((a, l) => a + l.total, 0n);
    let shipping = gl.reduce((m, l) => (BigInt(l.p.shippingRial) > m ? BigInt(l.p.shippingRial) : m), 0n);
    let discount = 0n; if (couponOk && c!.type === "percent") discount = half(it * BigInt(c!.value), 100n); if (couponOk && c!.type === "fixed") discount = BigInt(c!.value);
    if (couponOk && c!.type === "shipping") shipping = 0n;
    const total = it + shipping - discount;
    return { sellerId, sellerName: s.name, lines: gl, items: it, shipping, discount, total, depositEnabled: s.depositEnabled, payNowDeposit: half(total * BigInt(DEPOSIT_BP), 10000n) };
  });
  const sum = (f: (g: Group) => bigint) => gs.reduce((a, g) => a + f(g), 0n);
  return { groups: gs, items: sum((g) => g.items), shipping: sum((g) => g.shipping), discount: sum((g) => g.discount), total: sum((g) => g.total), couponOk, couponMsg };
}
