import type { Metadata } from "next";
import { brand } from "@/lib/brand";
import { abs, orgLd, websiteLd } from "@/lib/seo";
import { JsonLd } from "@/components/Bits";
import { siteSnapshot, indexable } from "@/lib/site-config";
import { kitProducts, kitSellers, kitArticles, kitAuthor, type KitProduct, type KitArticle } from "./catalog";

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
/** متای کامل: canonical، OG و Twitter؛ تا روشن‌شدن پرچم ایندکس همه noindex‌اند (ADR-018). */
export function kitSeo(o: { title: string; description: string; path: string; image?: string; type?: "website" | "article"; canonical?: string; noindex?: boolean; nofollow?: boolean; ogTitle?: string; ogDescription?: string }): Metadata {
  // noindex سراسری محیط آزمایشی همیشه برقرار است؛ تنظیم هر صفحه فقط می‌تواند سخت‌گیرانه‌تر کند، نه بازتر.
  const url = o.canonical ?? abs(o.path), image = abs(o.image ?? "/kit/images/living-room-hero.jpg"), index = brand.allowIndex && !o.noindex, follow = brand.allowIndex && !o.nofollow;
  const title = `${o.title} | ${brand.name}`, description = clip(o.description, 160);
  const ogTitle = o.ogTitle ? `${o.ogTitle} | ${brand.name}` : title, ogDescription = o.ogDescription ? clip(o.ogDescription, 160) : description;
  return {
    title: { absolute: title }, description, alternates: { canonical: url }, robots: { index, follow },
    openGraph: { title: ogTitle, description: ogDescription, url, siteName: brand.name, locale: "fa_IR", type: o.type ?? "website", images: [{ url: image }] },
    twitter: { card: "summary_large_image", title: ogTitle, description: ogDescription, images: [image] },
  };
}
const crumbs = (items: { name: string; path: string }[]) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: abs(c.path) })) });

export function productLd(p: KitProduct & { description?: string; seoDescription?: string }, seller: { name: string }) {
  const s = seller;
  return [
    { "@context": "https://schema.org", "@type": "Product", name: p.title, sku: p.sku, image: p.gallery.map((g) => abs(g.startsWith("/") ? g : `/kit/images/${g}.jpg`)), description: (p.seoDescription || p.description || `${p.title} — ${p.material}`).slice(0, 500), material: p.material, color: p.color, category: p.categoryName,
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

/** تنظیمات ذخیره‌شدهٔ سئو را روی متای ساخته‌شده اعمال می‌کند: قالب عنوان، نام سایت، توضیح پیش‌فرض، تصویر OG، نوع کارت و بسته‌بودن ایندکس. */
export async function withSite(m: Metadata, o: { home?: boolean; hasImage?: boolean; explicit?: boolean } = {}): Promise<Metadata> {
  const snap = await siteSnapshot(), c = snap.cfg;
  // تنظیمات در دسترس نیست (و تنظیم معتبر قابل‌اتکایی نداریم) ⇒ پاسخ محدودکننده، نه «ایندکس‌پذیر»
  if (brand.allowIndex && snap.status === "unavailable") return { ...m, robots: { index: false, follow: false } };
  const tagline = o.home ? c?.general?.tagline?.trim() : "";
  if (tagline && c && !c.stored.seo) { const t0 = (m.title as { absolute?: string } | undefined)?.absolute; if (t0 && !t0.includes(tagline)) return { ...m, title: { absolute: `${t0} — ${tagline}` } }; }
  if (!c || !c.stored.seo) return m;
  const site = c.seo.siteName || brand.name, abs0 = (m.title as { absolute?: string } | undefined)?.absolute;
  const raw = abs0 ? abs0.replace(new RegExp(`\\s*\\|\\s*${brand.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "") : "";
  const tpl = (t: string) => c.seo.titleTemplate.replace(/%title%/g, t).replace(/%site%|%siteName%/g, site).replace(/\s+/g, " ").trim();
  const title0 = raw && !o.explicit ? tpl(raw) : abs0; const title = tagline && title0 && !title0.includes(tagline) ? `${title0} — ${tagline}` : title0; const desc = o.home && c.seo.defaultDescription ? c.seo.defaultDescription : (m.description || c.seo.defaultDescription || undefined);
  const img = !o.hasImage && c.ogImageUrl ? [{ url: abs(c.ogImageUrl) }] : (m.openGraph?.images as never);
  const og = m.openGraph ? { ...m.openGraph, siteName: site, title: title ?? m.openGraph.title, description: desc ?? m.openGraph.description, images: img } : undefined;
  const closed = !indexable(snap);
  return { ...m, title: title ? { absolute: title } : m.title, description: desc, openGraph: og as Metadata["openGraph"], twitter: m.twitter ? { ...m.twitter, card: c.seo.twitterCard, title: title ?? (m.twitter as { title?: string }).title, images: (img as never) ?? (m.twitter as { images?: never }).images } as Metadata["twitter"] : undefined, ...(closed ? { robots: { index: false, follow: false } } : {}) };
}
