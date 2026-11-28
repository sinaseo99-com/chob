import type { MetadataRoute } from "next";
import { kitProducts, kitSellers, kitArticles } from "@/kit/catalog";
import { pages } from "@/lib/sample-data";
import { abs } from "@/lib/seo";
import { seoSettings } from "@/lib/seo-config";
/** نقشهٔ سایت (SEO-10): صفحه‌های عمومی فروشگاه بر پایهٔ همان کاتالوگ بستهٔ طراحی. */
export default function sitemap(): MetadataRoute.Sitemap {
  const s = seoSettings.sitemap; if (!s.enabled) return [];
  return [
    { url: abs("/"), changeFrequency: "daily", priority: 1 },
    { url: abs("/category"), changeFrequency: "daily", priority: 0.8 },
    { url: abs("/blog"), changeFrequency: "weekly", priority: 0.6 },
    ...(s.includeProducts ? kitProducts.map((p) => ({ url: abs(`/p/${p.id}`), changeFrequency: "weekly" as const, priority: 0.9 })) : []),
    ...kitSellers.map((x) => ({ url: abs(`/s/${x.id}`), changeFrequency: "weekly" as const, priority: 0.5 })),
    ...(s.includePosts ? kitArticles.map((a) => ({ url: abs(`/blog/${a.id}`), priority: 0.6 })) : []),
    ...(s.includePages ? pages.filter((p) => p.status === "published" && !p.seo.noindex).map((p) => ({ url: abs(`/${p.slug}`), lastModified: p.updatedAt, priority: 0.4 })) : []),
  ];
}
