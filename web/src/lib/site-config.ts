import "server-only";
import { brand } from "@/lib/brand";
import { apiFetch } from "@/lib/api-server";

/** پیکربندی ذخیره‌شدهٔ سئو/ظاهر برای HTML اولیه. API در دسترس نیست یا حالت دمو ⇒ null (رفتار پیش‌فرض، بدون ساختن داده). */
export interface SiteCfg {
  seo: { siteName: string; titleTemplate: string; defaultDescription: string; twitterCard: "summary" | "summary_large_image"; indexing: "inherit" | "closed"; disallowPaths: string[]; sitemap: { products: boolean; articles: boolean; pages: boolean } };
  appearance: { accentColor: string | null; density: "comfortable" | "compact"; footerNote: string; announcement: { enabled: boolean; text: string; href: string | null }; homeSections: { featured: boolean; categories: boolean; blog: boolean } };
  stored: { seo: boolean; appearance: boolean }; ogImageUrl: string | null; logoUrl: string | null;
}
let cache: { at: number; v: SiteCfg | null } | null = null;
export async function siteConfig(): Promise<SiteCfg | null> {
  if (brand.demoCatalog) return null;
  if (cache && Date.now() - cache.at < 3_000) return cache.v;
  let v: SiteCfg | null = null;
  try { const r = await apiFetch("/api/site/public-config", { timeoutMs: 1500 }); if (r.status === 200) v = await r.json<SiteCfg>(); } catch { /* قطع API: پیش‌فرض */ }
  cache = { at: Date.now(), v }; return v;
}
/** noindex محیط (آزمایشی/دمو) همیشه مقدم است؛ تنظیم ذخیره‌شده فقط می‌تواند بسته‌تر کند. */
export const indexable = (c: SiteCfg | null) => brand.allowIndex && c?.seo.indexing !== "closed";
