/** قرارداد مشترک مسیرهای عمومی (هم‌ارز src/platform/paths.ts؛ آزمون tests/paths-contract.test.ts یکسانی را قفل می‌کند). */
export const SLUG_RE = /^[\p{L}\p{N}][\p{L}\p{N}\-_]{0,118}$/u;
export const isSlug = (s: unknown): s is string => typeof s === "string" && SLUG_RE.test(s.normalize("NFC"));
const seg = (s: string) => encodeURIComponent(s.normalize("NFC"));
export const PATHS = {
  product: (slug: string) => `/p/${seg(slug)}`,
  seller: (slug: string) => `/s/${seg(slug)}`,
  article: (slug: string) => `/blog/${seg(slug)}`,
  page: (slug: string) => `/${seg(slug)}`,
} as const;
