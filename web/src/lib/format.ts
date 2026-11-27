/* نمایش پول (فقط نمایش؛ مبلغ مرجع در سرور است). ورودی ریال به‌صورت bigint یا رشتهٔ عدد صحیح. */
const nf = new Intl.NumberFormat("fa-IR", { useGrouping: true });
export function toRial(v: bigint | string): bigint {
  if (typeof v === "bigint") return v;
  if (!/^-?\d+$/.test(v)) throw new Error("مبلغ باید عدد صحیح ریال باشد");
  return BigInt(v);
}
/** تومان فقط وقتی بخش‌پذیر به ۱۰ باشد؛ وگرنه ریال (بدون گردکردن بی‌صدا). */
export function formatMoney(v: bigint | string): { text: string; unit: "تومان" | "ریال" } {
  const r = toRial(v);
  if (r % 10n === 0n) return { text: nf.format(r / 10n), unit: "تومان" };
  return { text: nf.format(r), unit: "ریال" };
}
export function formatNumber(n: number | bigint): string { return nf.format(n); }
