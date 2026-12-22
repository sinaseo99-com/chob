import type { MetadataRoute } from "next";
import { brand } from "@/lib/brand";
import { abs } from "@/lib/seo";
import { siteSnapshot, indexable } from "@/lib/site-config";
export const dynamic = "force-dynamic";
/** noindex محیط آزمایشی/دمو (NEXT_PUBLIC_ALLOW_INDEX) قابل دورزدن نیست؛ تنظیم ذخیره‌شده فقط می‌تواند بسته‌تر یا مسیر مسدود اضافه کند. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const snap = await siteSnapshot(), c = snap.cfg;
  if (!brand.allowIndex || !indexable(snap)) return { rules: [{ userAgent: "*", disallow: "/" }] };
  const base = ["/admin", "/panel", "/cart", "/checkout", "/account", "/pay", "/order", "/search", ...(c?.seo.disallowPaths ?? [])];
  return { rules: [{ userAgent: "*", allow: "/", disallow: [...new Set(base)] }], sitemap: abs("/sitemap.xml") };
}
