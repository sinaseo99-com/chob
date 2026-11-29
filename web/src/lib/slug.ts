/** نسخهٔ وب نامک؛ باید با src/content/slug.ts یکسان بماند (آزمون برابری در tests/content.test.ts). */
export const SLUG_CHARS = "a-z0-9\\u0621-\\u063A\\u0641-\\u064A\\u067E\\u0686\\u0698\\u06A9\\u06AF\\u06CC\\u06F0-\\u06F9\\u200C";
export const SLUG_SOURCE = `^[${SLUG_CHARS}]+(?:-[${SLUG_CHARS}]+)*$`;
export const SLUG_RE = new RegExp(SLUG_SOURCE, "u");
export const SLUG_MIN = 2, SLUG_MAX = 100;
export function normalizeSlug(raw: string): string {
  return raw.normalize("NFC").trim().replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/^‌+|‌+$/g, "").toLowerCase();
}
/** پارامتر مسیر Next ممکن است درصدکدگذاری‌شده بیاید؛ رمزگشایی امن (نامعتبر ⇒ null) و سپس نرمال‌سازی. */
export function parseSlug(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let d = raw; try { d = decodeURIComponent(raw); } catch { return null; }
  const s = normalizeSlug(d);
  return s.length >= SLUG_MIN && s.length <= SLUG_MAX && SLUG_RE.test(s) ? s : null;
}
/** مسیر عمومی درصدکدگذاری‌شده برای پیوند/canonical/sitemap. */
export const slugPath = (prefix: string, slug: string) => `${prefix}/${encodeURIComponent(slug)}`;
