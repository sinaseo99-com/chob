import { products, posts, pages, categories, sellers, bySlug, postBySlug, pageBySlug } from "./sample-data";
import type { EditorInit } from "@/components/admin/ContentEditor";
const catOpts = (): [string, string][] => categories.map((c) => [c.slug, c.title]);
const seoOf = (s: { title?: string; metaDescription?: string; focusKeyword?: string; canonical?: string; noindex?: boolean }) => ({ keyword: s.focusKeyword ?? "", title: s.title ?? "", description: s.metaDescription ?? "", canonical: s.canonical ?? "", noindex: !!s.noindex });
export function productInit(slug: string): EditorInit | null {
  if (slug === "new") return { kind: "product", title: "", slug: "", body: "", excerpt: "", status: "draft", category: "sofa", tags: "", image: "", seo: {}, categories: catOpts(), sellers: sellers.map((s) => [String(s.id), s.name]), sellerId: "4",
    product: { price: "", compareAt: "", sku: "", shipping: "0", weight: "", w: "", d: "", h: "", madeToOrder: false, delivery: "", installation: "", warranty: "12", material: "", variants: [{ label: "پیش‌فرض", price: "", stock: "0", sku: "" }], specs: [] } };
  const p = bySlug(slug); if (!p) return null;
  return { kind: "product", title: p.title, slug: p.slug, body: p.description.join("\n"), excerpt: p.shortDescription, status: p.status, category: p.categorySlug, tags: p.tags.join("، "), image: p.image, seo: { ...seoOf(p.seo), slug: p.slug }, categories: catOpts(), sellers: sellers.map((s) => [String(s.id), s.name]), sellerId: String(p.sellerId),
    product: { price: p.priceRial, compareAt: p.compareAtRial ?? "", sku: p.sku, shipping: p.shippingRial, weight: String(p.weightKg), w: String(p.dimensions.w), d: String(p.dimensions.d), h: String(p.dimensions.h), madeToOrder: p.madeToOrder, delivery: p.delivery, installation: p.installation, warranty: String(p.warrantyMonths), material: p.material, variants: p.variants.map((v) => ({ label: v.label, price: v.priceRial, stock: String(v.stock), sku: v.sku })), specs: p.specs } };
}
export function postInit(slug: string): EditorInit | null {
  if (slug === "new") return { kind: "post", title: "", slug: "", body: "", excerpt: "", status: "draft", category: "دکور", tags: "", image: "", seo: {}, categories: [["راهنمای خرید", "راهنمای خرید"], ["نگهداری", "نگهداری"], ["دکور", "دکور"]] };
  const p = postBySlug(slug); if (!p) return null;
  return { kind: "post", title: p.title, slug: p.slug, body: p.body.join("\n"), excerpt: p.excerpt, status: p.status, category: p.category, tags: p.tags.join("، "), image: p.image, seo: { ...seoOf(p.seo), slug: p.slug }, categories: [["راهنمای خرید", "راهنمای خرید"], ["نگهداری", "نگهداری"], ["دکور", "دکور"]] };
}
export function pageInit(slug: string): EditorInit | null {
  if (slug === "new") return { kind: "page", title: "", slug: "", body: "", excerpt: "", status: "draft", category: "", tags: "", image: "", seo: {}, categories: [] };
  const p = pageBySlug(slug); if (!p) return null;
  return { kind: "page", title: p.title, slug: p.slug, body: p.body.join("\n"), excerpt: "", status: p.status, category: "", tags: "", image: "", seo: { ...seoOf(p.seo), slug: p.slug }, categories: [] };
}
export const allProductSlugs = () => products.map((p) => p.slug); export const allPostSlugs = () => posts.map((p) => p.slug); export const allPageSlugs = () => pages.map((p) => p.slug);
