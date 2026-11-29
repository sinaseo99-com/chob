/**
 * نامک (slug) یک‌دست برای API، دریافت‌کنندهٔ سرور وب و مسیرهای عمومی.
 * مجاز: حروف کوچک لاتین، ارقام لاتین/فارسی، حروف فارسی (بدون اعراب/کشیده) و نیم‌فاصله، با «-» جداکننده.
 * پیش از اعتبارسنجی: NFC، ي→ی و ك→ک (جلوگیری از نامک‌های هم‌شکل)، حروف لاتین به کوچک.
 * نسخهٔ وب (web/src/lib/slug.ts) باید دقیقاً همین ثابت‌ها را داشته باشد؛ آزمون tests/content.test.ts برابری را می‌سنجد.
 */
export const SLUG_CHARS = "a-z0-9\\u0621-\\u063A\\u0641-\\u064A\\u067E\\u0686\\u0698\\u06A9\\u06AF\\u06CC\\u06F0-\\u06F9\\u200C";
export const SLUG_SOURCE = `^[${SLUG_CHARS}]+(?:-[${SLUG_CHARS}]+)*$`;
export const SLUG_RE = new RegExp(SLUG_SOURCE, "u");
export const SLUG_MIN = 2, SLUG_MAX = 100;
export function normalizeSlug(raw: string): string {
  return raw.normalize("NFC").trim().replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/^‌+|‌+$/g, "").toLowerCase();
}
/** نامک نرمال‌شده یا null اگر نامعتبر باشد. */
export function parseSlug(raw: unknown): string | null {
  if (typeof raw !== "string") return null; const s = normalizeSlug(raw);
  return s.length >= SLUG_MIN && s.length <= SLUG_MAX && SLUG_RE.test(s) ? s : null;
}
