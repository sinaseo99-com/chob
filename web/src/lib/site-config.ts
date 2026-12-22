import "server-only";
import { brand } from "@/lib/brand";
import { apiFetch } from "@/lib/api-server";

/** پیکربندی ذخیره‌شدهٔ سئو/ظاهر برای HTML اولیه. API در دسترس نیست یا حالت دمو ⇒ null (رفتار پیش‌فرض، بدون ساختن داده). */
export interface SiteCfg {
  seo: { siteName: string; titleTemplate: string; defaultDescription: string; twitterCard: "summary" | "summary_large_image"; indexing: "inherit" | "closed"; disallowPaths: string[]; sitemap: { products: boolean; articles: boolean; pages: boolean } };
  appearance: { accentColor: string | null; density: "comfortable" | "compact"; footerNote: string; announcement: { enabled: boolean; text: string; href: string | null }; homeSections: { featured: boolean; categories: boolean; blog: boolean } };
  general?: { tagline: string };
  stored: { seo: boolean; appearance: boolean }; ogImageUrl: string | null; logoUrl: string | null;
}
/** وضعیت پیکربندی: ok = تازه از API؛ stale = شکست دریافت ولی تنظیم معتبر قبلی هنوز در بازهٔ مجاز؛ unavailable = شکست بدون تنظیم معتبرِ قابل‌اتکا؛ none = دمو/بدون API (تنظیمی وجود ندارد). */
export type SiteStatus = "ok" | "stale" | "unavailable" | "none";
export interface SiteSnapshot { cfg: SiteCfg | null; status: SiteStatus }
/** تنظیم باز (indexing=inherit) در شکست دریافت فقط تا این مدت معتبر می‌ماند؛ تنظیم «بسته» در شکست هیچ‌وقت دوباره باز نمی‌شود. */
export const STALE_OPEN_MS = 10 * 60_000, TTL_OK_MS = 3_000, TTL_FAIL_MS = 3_000;
let good: { at: number; v: SiteCfg } | null = null;
let cache: { at: number; snap: SiteSnapshot } | null = null;
export function _resetSiteConfigCache() { good = null; cache = null; }
export async function siteSnapshot(): Promise<SiteSnapshot> {
  if (brand.demoCatalog) return { cfg: null, status: "none" };
  const now = Date.now();
  if (cache && now - cache.at < (cache.snap.status === "ok" ? TTL_OK_MS : TTL_FAIL_MS)) return cache.snap;
  let snap: SiteSnapshot;
  try {
    const r = await apiFetch("/api/site/public-config", { timeoutMs: 1500 });
    if (r.status !== 200) throw new Error("status_" + r.status);
    const v = await r.json<SiteCfg>(); good = { at: now, v }; snap = { cfg: v, status: "ok" };
  } catch (e) {
    // «دریافت نشد» با «تنظیمی ذخیره نشده» (stored=false) یکی نیست: آخرین تنظیم معتبر یا پاسخ محدودکننده
    if (e instanceof Error && e.message === "api_not_configured") snap = { cfg: null, status: "none" };
    else if (good && (good.v.seo.indexing === "closed" || now - good.at <= STALE_OPEN_MS)) snap = { cfg: good.v, status: "stale" };
    else snap = { cfg: null, status: "unavailable" };
  }
  cache = { at: now, snap }; return snap;
}
/** برای ظاهر/نام سایت: تنظیم در دسترس یا null (پیش‌فرض). */
export async function siteConfig(): Promise<SiteCfg | null> { return (await siteSnapshot()).cfg; }
/** ایندکس فقط وقتی مجاز است که محیط اجازه دهد و وضعیت تنظیمات روشن و باز باشد؛ نامعلوم ⇒ بسته. */
export const indexable = (s: SiteSnapshot) => brand.allowIndex && s.status !== "unavailable" && s.cfg?.seo.indexing !== "closed";
