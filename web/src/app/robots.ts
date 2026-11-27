import type { MetadataRoute } from "next";
import { brand } from "@/lib/brand";
import { abs } from "@/lib/seo";
export default function robots(): MetadataRoute.Robots {
  if (!brand.allowIndex) return { rules: [{ userAgent: "*", disallow: "/" }] }; // محیط آزمایشی: همه چیز بسته
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/panel", "/cart", "/checkout", "/account", "/pay", "/order", "/search"] }], sitemap: abs("/sitemap.xml") };
}
