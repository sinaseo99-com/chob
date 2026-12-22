/** قرارداد نقشهٔ سایت: فهرست پذیرفته‌شده را API می‌سازد (src/platform/siteconfig.ts: sitemapEntries)؛ وب فقط آن را به قالب Next تبدیل می‌کند. */
export interface SitemapEntry { path: string; kind: "home" | "category" | "blog" | "product" | "seller" | "article" | "page"; lastmod: string | null }
const PRIORITY: Record<SitemapEntry["kind"], number> = { home: 1, category: 0.8, blog: 0.6, product: 0.9, seller: 0.5, article: 0.6, page: 0.4 };
export function toMetadata(entries: SitemapEntry[], abs: (p: string) => string): { url: string; lastModified?: Date; priority: number }[] {
  return entries.map((e) => ({ url: abs(e.path), ...(e.lastmod ? { lastModified: new Date(e.lastmod) } : {}), priority: PRIORITY[e.kind] }));
}
