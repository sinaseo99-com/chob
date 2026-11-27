import type { MetadataRoute } from "next";
import { published, categories, posts, pages } from "@/lib/sample-data";
import { abs } from "@/lib/seo";
import { seoSettings } from "@/lib/seo-config";
/** نقشهٔ سایت (SEO-10): فقط صفحه‌های منتشرشده و ایندکس‌پذیر؛ lastmod از تاریخ واقعی داده. */
export default function sitemap(): MetadataRoute.Sitemap {
  const s = seoSettings.sitemap; if (!s.enabled) return [];
  return [
    { url: abs("/"), changeFrequency: "daily", priority: 1 },
    ...(s.includeCategories ? categories.map((c) => ({ url: abs(`/c/${c.slug}`), changeFrequency: "weekly" as const, priority: 0.8 })) : []),
    ...(s.includeProducts ? published().filter((p) => !p.seo.noindex).map((p) => ({ url: abs(`/p/${p.slug}`), lastModified: p.createdAt, changeFrequency: "weekly" as const, priority: 0.9 })) : []),
    ...(s.includePosts ? posts.filter((p) => p.status === "published" && !p.seo.noindex).map((p) => ({ url: abs(`/blog/${p.slug}`), lastModified: p.date, priority: 0.6 })) : []),
    ...(s.includePages ? pages.filter((p) => p.status === "published" && !p.seo.noindex).map((p) => ({ url: abs(`/${p.slug}`), lastModified: p.updatedAt, priority: 0.4 })) : []),
  ];
}
