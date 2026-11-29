import type { MetadataRoute } from "next";
import { fetchCatalog } from "@/lib/catalog-server";
import { fetchSitemapPaths } from "@/lib/content-server";
import { brand } from "@/lib/brand";
import { abs } from "@/lib/seo";
import { seoSettings } from "@/lib/seo-config";
/** نقشهٔ سایت از دادهٔ ذخیره‌شده: محصول/فروشنده از کاتالوگ، مقاله/صفحه از API محتوا. پیش‌نویس، noindex، دمو و محیط غیرایندکس خارج‌اند. */
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!brand.allowIndex) return []; // آزمایشی/دمو: نقشهٔ سایت خالی
  const s = seoSettings.sitemap; if (!s.enabled) return [];
  const { products, sellers } = await fetchCatalog();
  let content: { path: string; lastmod: string | null }[] = [];
  try { content = await fetchSitemapPaths(); } catch { /* محتوا در دسترس نیست: فقط بخش فروشگاه؛ نمونه جایگزین نمی‌شود */ }
  const arts = content.filter((u) => u.path.startsWith("/blog/")), pgs = content.filter((u) => !u.path.startsWith("/blog/"));
  const lm = (u: { lastmod: string | null }) => (u.lastmod ? new Date(u.lastmod) : undefined);
  return [
    { url: abs("/"), changeFrequency: "daily", priority: 1 },
    { url: abs("/category"), changeFrequency: "daily", priority: 0.8 },
    { url: abs("/blog"), changeFrequency: "weekly", priority: 0.6 },
    ...(s.includeProducts ? products.map((p) => ({ url: abs(`/p/${p.id}`), changeFrequency: "weekly" as const, priority: 0.9 })) : []),
    ...sellers.map((x) => ({ url: abs(`/s/${x.id}`), changeFrequency: "weekly" as const, priority: 0.5 })),
    ...(s.includePosts ? arts.map((a) => ({ url: abs(a.path), lastModified: lm(a), priority: 0.6 })) : []),
    ...(s.includePages ? pgs.map((p) => ({ url: abs(p.path), lastModified: lm(p), priority: 0.4 })) : []),
  ];
}
