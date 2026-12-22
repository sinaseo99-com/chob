import type { MetadataRoute } from "next";
import { fetchCatalog } from "@/lib/catalog-server";
import { fetchSitemapPaths } from "@/lib/content-server";
import { brand } from "@/lib/brand";
import { abs } from "@/lib/seo";
import { seoSettings } from "@/lib/seo-config";
import { siteConfig, indexable } from "@/lib/site-config";
import { PATHS, isSlug } from "@/lib/paths";
/** نقشهٔ سایت از دادهٔ ذخیره‌شده: محصول/فروشنده از کاتالوگ، مقاله/صفحه از API محتوا. پیش‌نویس، noindex، دمو و محیط غیرایندکس خارج‌اند. */
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const cfg = await siteConfig();
  if (!brand.allowIndex || !indexable(cfg)) return []; // آزمایشی/دمو یا بستهٔ ذخیره‌شده: نقشهٔ سایت خالی
  const s0 = seoSettings.sitemap; if (!s0.enabled) return [];
  const s = { ...s0, includeProducts: s0.includeProducts && (cfg?.seo.sitemap.products ?? true), includePosts: s0.includePosts && (cfg?.seo.sitemap.articles ?? true), includePages: s0.includePages && (cfg?.seo.sitemap.pages ?? true) };
  const { products, sellers } = await fetchCatalog();
  let content: { path: string; lastmod: string | null }[] = [];
  try { content = await fetchSitemapPaths(); } catch { /* محتوا در دسترس نیست: فقط بخش فروشگاه؛ نمونه جایگزین نمی‌شود */ }
  const okPath = (u: { path: string }) => { try { return isSlug(decodeURIComponent(u.path.replace(/^\/(blog\/)?/, ""))); } catch { return false; } }; // URL خراب خارج می‌شود
  const arts = content.filter((u) => u.path.startsWith("/blog/") && okPath(u)), pgs = content.filter((u) => !u.path.startsWith("/blog/") && okPath(u));
  const lm = (u: { lastmod: string | null }) => (u.lastmod ? new Date(u.lastmod) : undefined);
  return [
    { url: abs("/"), changeFrequency: "daily", priority: 1 },
    { url: abs("/category"), changeFrequency: "daily", priority: 0.8 },
    { url: abs("/blog"), changeFrequency: "weekly", priority: 0.6 },
    ...(s.includeProducts ? products.filter((p) => isSlug(p.id)).map((p) => ({ url: abs(PATHS.product(p.id)), changeFrequency: "weekly" as const, priority: 0.9 })) : []),
    ...sellers.filter((x) => isSlug(x.id)).map((x) => ({ url: abs(PATHS.seller(x.id)), changeFrequency: "weekly" as const, priority: 0.5 })),
    ...(s.includePosts ? arts.map((a) => ({ url: abs(a.path), lastModified: lm(a), priority: 0.6 })) : []),
    ...(s.includePages ? pgs.map((p) => ({ url: abs(p.path), lastModified: lm(p), priority: 0.4 })) : []),
  ];
}
