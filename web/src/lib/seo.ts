import type { Metadata } from "next";
import { brand } from "./brand";
import { resolveTemplate, seoSettings, type TemplateKey } from "./seo-config";
import { categoryTrail, ratingOf, sellerById, type Product, type Post, type Seo } from "./sample-data";

export const abs = (path: string) => new URL(path, brand.siteUrl).toString();
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/** متای صفحه با الگوی سئو، override دستی، canonical و OG/Twitter. پروژه تا فعال‌شدن پرچم ایندکس noindex است. */
export function buildMeta(kind: TemplateKey, o: { title: string; excerpt: string; path: string; seo?: Seo; image?: string; extra?: Record<string, string>; type?: "website" | "article" }): Metadata {
  const t = seoSettings.templates[kind];
  const vars = { title: o.title, excerpt: o.excerpt, ...o.extra };
  const title = o.seo?.title ? resolveTemplate(o.seo.title, vars) : resolveTemplate(t.title, vars);
  const description = clip(o.seo?.metaDescription ?? resolveTemplate(t.description, vars), 160);
  const canonical = abs(o.seo?.canonical ?? o.path);
  const image = abs(o.image ?? seoSettings.social.ogImage);
  const index = brand.allowIndex && !o.seo?.noindex;
  return {
    title: { absolute: title }, description, alternates: { canonical },
    robots: { index, follow: index },
    openGraph: { title, description, url: canonical, siteName: brand.name, locale: "fa_IR", type: o.type ?? "website", images: [{ url: image }] },
    twitter: { card: seoSettings.social.twitterCard as "summary_large_image", title, description, images: [image] },
  };
}
export const rialToToman = (r: string) => (BigInt(r) % 10n === 0n ? (BigInt(r) / 10n).toString() : null);

/** JSON-LD. قیمت در Offer فقط وقتی تومانِ صحیح باشد با IRR/ریال ثبت می‌شود؛ همیشه ریال (IRR) تا ابهام واحد نباشد (SEO-07). */
export function productLd(p: Product) {
  const s = sellerById(p.sellerId); const r = ratingOf(p);
  const offers = p.variants.map((v) => ({ "@type": "Offer", sku: v.sku || `${p.sku}-${v.id}`, name: v.label, price: v.priceRial, priceCurrency: "IRR", availability: v.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", url: abs(`/p/${p.slug}`), seller: { "@type": "Organization", name: s.name } }));
  return {
    "@context": "https://schema.org", "@type": "ProductGroup", name: p.title, description: p.shortDescription, sku: p.sku, productGroupID: p.sku, image: p.images.map((i) => abs(i.src)),
    brand: { "@type": "Brand", name: s.name }, material: p.material, variesBy: ["https://schema.org/color"],
    hasVariant: p.variants.map((v, i) => ({ "@type": "Product", name: `${p.title} — ${v.label}`, color: v.label, sku: v.sku || `${p.sku}-${v.id}`, offers: offers[i] })),
    ...(r.count ? { aggregateRating: { "@type": "AggregateRating", ratingValue: r.avg, reviewCount: r.count } } : {}),
    ...(r.count ? { review: p.reviews.filter((x) => x.status === "approved").map((x) => ({ "@type": "Review", author: { "@type": "Person", name: x.author }, datePublished: x.date, reviewRating: { "@type": "Rating", ratingValue: x.rating }, reviewBody: x.text })) } : {}),
  };
}
export const breadcrumbLd = (items: { name: string; path: string }[]) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: abs(it.path) })) });
export const faqLd = (faq: { q: string; a: string }[]) => ({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) });
export const articleLd = (p: Post) => ({ "@context": "https://schema.org", "@type": "Article", headline: p.title, datePublished: p.date, author: { "@type": "Person", name: p.author }, image: abs(p.image), publisher: { "@type": "Organization", name: brand.name } });
export const orgLd = () => ({ "@context": "https://schema.org", "@type": "Organization", name: brand.name, url: brand.siteUrl, logo: abs("/sample/hero.svg") });
export const websiteLd = () => ({ "@context": "https://schema.org", "@type": "WebSite", name: brand.name, url: brand.siteUrl, potentialAction: { "@type": "SearchAction", target: `${brand.siteUrl}/search?q={q}`, "query-input": "required name=q" } });
export const productCrumbs = (p: Product) => [{ name: "خانه", path: "/" }, ...categoryTrail(p.categorySlug).map((c) => ({ name: c.title, path: `/c/${c.slug}` })), { name: p.title, path: `/p/${p.slug}` }];
