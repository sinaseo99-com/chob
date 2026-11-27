import { describe, expect, it } from "vitest";
import { allocateByWeights, applyRateBp, divRoundHalfUp, rialToToman, tomanToRial } from "./money.js";

describe("money", () => {
  it("تبدیل ریال/تومان رفت‌وبرگشتی و رد مقدار غیرقابل‌تبدیل", () => {
    expect(rialToToman(tomanToRial(90_000_000n))).toBe(90_000_000n);
    expect(tomanToRial(90_000_000n)).toBe(900_000_000n);
    expect(() => rialToToman(15n)).toThrow();
  });
  it("گردکردن نیم‌به‌بالا", () => {
    expect(divRoundHalfUp(5n, 2n)).toBe(3n);
    expect(divRoundHalfUp(4n, 2n)).toBe(2n);
    expect(divRoundHalfUp(-5n, 2n)).toBe(-3n);
    expect(applyRateBp(95_000_000n, 1000)).toBe(9_500_000n);
    expect(applyRateBp(1n, 5000)).toBe(1n);
  });
  it("نرخ صفر با نرخ تعریف‌شده فرق دارد و باعث خطا نمی‌شود", () => {
    expect(applyRateBp(1_000_000n, 0)).toBe(0n);
    expect(() => applyRateBp(1n, -1)).toThrow();
    expect(() => applyRateBp(1n, 10_001)).toThrow();
  });
  it("تخصیص مبلغ: جمع دقیق و قطعی", () => {
    const parts = allocateByWeights(100n, [1n, 1n, 1n]);
    expect(parts).toEqual([34n, 33n, 33n]);
    expect(parts.reduce((a, b) => a + b, 0n)).toBe(100n);
    // ورودی منفی (برگشت) قرینه است
    expect(allocateByWeights(-100n, [1n, 1n, 1n])).toEqual([-34n, -33n, -33n]);
    // خاصیت: برای ورودی‌های متنوع، جمع همیشه برابر است
    for (let t = 0n; t < 200n; t += 7n) {
      const w = [3n, 5n, 11n, 1n];
      expect(allocateByWeights(t, w).reduce((a, b) => a + b, 0n)).toBe(t);
    }
    expect(() => allocateByWeights(10n, [0n, 0n])).toThrow();
  });
});
