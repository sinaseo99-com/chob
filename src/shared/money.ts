/**
 * پول: همیشه عدد صحیح ریال (bigint). هرگز اعشار شناور.
 * تبدیل به تومان فقط برای نمایش و در مرز UI انجام می‌شود (PAY-01).
 * نرخ‌ها به «نقطه مبنا» (basis point، یعنی ۰٫۰۱٪) و عدد صحیح ذخیره می‌شوند.
 */
export type Rial = bigint;

export const rial = (n: bigint | number | string): Rial => {
  if (typeof n === "number" && !Number.isSafeInteger(n)) throw new RangeError(`مبلغ باید عدد صحیح باشد: ${n}`);
  return BigInt(n);
};

/** تومان = ریال / ۱۰. فقط وقتی تقسیم‌پذیر باشد؛ در غیر این صورت خطا (نه گردکردن بی‌صدا). */
export function rialToToman(r: Rial): bigint {
  if (r % 10n !== 0n) throw new RangeError(`مبلغ ${r} ریال به تومان صحیح تبدیل نمی‌شود`);
  return r / 10n;
}
export const tomanToRial = (t: bigint): Rial => t * 10n;

/** گردکردن به نزدیک‌ترین عدد صحیح، نیم به سمت بالا (برای مقادیر نامنفی؛ برای منفی قرینه). */
export function divRoundHalfUp(num: bigint, den: bigint): bigint {
  if (den <= 0n) throw new RangeError("مخرج باید مثبت باشد");
  const neg = num < 0n;
  const a = neg ? -num : num;
  const q = (2n * a + den) / (2n * den);
  return neg ? -q : q;
}

/** مبلغ × نرخ (basis point)، با گردکردن نیم‌به‌بالا. */
export function applyRateBp(amount: Rial, rateBp: number): Rial {
  if (!Number.isInteger(rateBp) || rateBp < 0 || rateBp > 10_000) throw new RangeError(`نرخ نامعتبر: ${rateBp}`);
  return divRoundHalfUp(amount * BigInt(rateBp), 10_000n);
}

/**
 * تقسیم مبلغ بین چند قلم بر اساس وزن، با روش بیشترین باقی‌مانده.
 * قاعده ثابت و قطعی: مجموع خروجی دقیقاً برابر مبلغ است؛ تساوی باقی‌مانده‌ها با اندیس کمتر حل می‌شود (FIN-03).
 */
export function allocateByWeights(total: Rial, weights: readonly bigint[]): Rial[] {
  if (weights.length === 0) throw new RangeError("حداقل یک قلم لازم است");
  if (weights.some((w) => w < 0n)) throw new RangeError("وزن منفی مجاز نیست");
  const sumW = weights.reduce((a, b) => a + b, 0n);
  if (sumW === 0n) throw new RangeError("مجموع وزن‌ها صفر است");
  const sign = total < 0n ? -1n : 1n;
  const t = total * sign;
  const base = weights.map((w) => (t * w) / sumW);
  const rem = weights.map((w, i) => ({ i, r: (t * w) % sumW }));
  let left = t - base.reduce((a, b) => a + b, 0n);
  rem.sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  for (const { i } of rem) {
    if (left === 0n) break;
    base[i] = base[i]! + 1n;
    left -= 1n;
  }
  return base.map((x) => x * sign);
}
