import type { Metadata } from "next";
import { brand } from "@/lib/brand";
import { abs, orgLd, websiteLd } from "@/lib/seo";
import { JsonLd } from "@/components/Bits";
import { kitProducts, kitSellers, kitArticles, kitAuthor, type KitProduct, type KitArticle } from "./catalog";

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
/** متای کامل: canonical، OG و Twitter؛ تا روشن‌شدن پرچم ایندکس همه noindex‌اند (ADR-018). */
export function kitSeo(o: { title: string; description: string; path: string; image?: string; type?: "website" | "article" }): Metadata {
  const url = abs(o.path), image = abs(o.image ?? "/kit/images/living-room-hero.jpg"), index = brand.allowIndex;
  const title = `${o.title} | ${brand.name}`, description = clip(o.description, 160);
  return {
    title: { absolute: title }, description, alternates: { canonical: url }, robots: { index, follow: index },
    openGraph: { title, description, url, siteName: brand.name, locale: "fa_IR", type: o.type ?? "website", images: [{ url: image }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
const crumbs = (items: { name: string; path: string }[]) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: abs(c.path) })) });

export function productLd(p: KitProduct) {
  const s = kitSellers.find((x) => x.id === p.seller)!;
  return [
    { "@context": "https://schema.org", "@type": "Product", name: p.title, sku: p.sku, image: p.gallery.map((g) => abs(`/kit/images/${g}.jpg`)), description: `${p.title} — ${p.material}`, material: p.material, color: p.color, category: p.categoryName,
      brand: { "@type": "Brand", name: s.name },
      offers: { "@type": "Offer", url: abs(`/p/${p.id}`), price: p.price, priceCurrency: "IRR", availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", seller: { "@type": "Organization", name: s.name } } },
    crumbs([{ name: "خانه", path: "/" }, { name: p.categoryName, path: `/category?cat=${p.category}` }, { name: p.title, path: `/p/${p.id}` }]),
  ];
}
export function articleLd(a: KitArticle) {
  return [
    { "@context": "https://schema.org", "@type": "Article", headline: a.title, description: a.excerpt, image: abs(`/kit/images/${a.image}.jpg`), author: { "@type": "Person", name: kitAuthor.name }, publisher: { "@type": "Organization", name: brand.name }, mainEntityOfPage: abs(`/blog/${a.id}`) },
    crumbs([{ name: "خانه", path: "/" }, { name: "مجله", path: "/blog" }, { name: a.title, path: `/blog/${a.id}` }]),
  ];
}
export const KitLd = ({ data }: { data: object | object[] }) => <JsonLd data={data} />;
export const homeLd = () => [orgLd(), websiteLd()];
export { kitProducts, kitSellers, kitArticles };
