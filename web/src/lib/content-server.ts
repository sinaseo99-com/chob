import { parseSlug } from "./slug";
import "server-only";
import { brand } from "@/lib/brand";
import { apiFetch } from "@/lib/api-server";
import { kitArticles, kitAuthor, type KitArticle } from "@/kit/catalog";

/** محتوای عمومی (مقاله/صفحه/نقشهٔ سایت) از API محتوا. در حالت عادی هرگز دادهٔ نمونه جایگزین خطای API نمی‌شود؛ دمو صریحاً از کیت می‌خواند. */
export class ContentUnavailable extends Error { constructor(cause?: unknown) { super("content_unavailable", { cause }); this.name = "ContentUnavailable"; } }
export interface PubArticleItem { slug: string; title: string; excerpt: string; category: string; publishedAt: string | null; coverUrl: string | null; authorName: string | null }
export interface PubArticle extends PubArticleItem { body: string; seoTitle: string; seoDescription: string; noindex: boolean; canonical: string | null }
export type Block = { type: string; [k: string]: unknown };
export interface PubPage { slug: string; title: string; blocks: Block[]; seoTitle: string; seoDescription: string; noindex: boolean }
export const CATEGORY_NAMES: Record<string, string> = { buying: "راهنمای خرید", decor: "چیدمان و دکوراسیون", materials: "متریال و نگهداری", stories: "قصه کارگاه‌ها", general: "عمومی" };

async function get<T>(path: string): Promise<T | null> {
  try {
    const r = await apiFetch(path);
    if (r.status === 404) return null;
    if (r.status !== 200) throw new Error(`content API ${r.status}`);
    return await r.json<T>();
  } catch (e) {
    if (typeof (e as { digest?: unknown })?.digest === "string") throw e; // خطاهای داخلی Next (پویا بودن) دست‌نخورده
    throw new ContentUnavailable(e);
  }
}
const sampleItem = (a: KitArticle): PubArticleItem => ({ slug: a.id, title: a.title, excerpt: a.excerpt, category: a.category, publishedAt: null, coverUrl: `/kit/images/${a.image}.jpg`, authorName: kitAuthor.name });
export async function fetchArticles(category?: string): Promise<PubArticleItem[]> {
  if (brand.demoCatalog) return kitArticles.filter((a) => !category || a.category === category).map(sampleItem);
  return (await get<{ articles: PubArticleItem[] }>(`/api/content/articles${category ? `?category=${encodeURIComponent(category)}` : ""}`))?.articles ?? [];
}
export async function fetchArticle(slug: string): Promise<PubArticle | null> {
  if (brand.demoCatalog) { const a = kitArticles.find((x) => x.id === slug); return a ? { ...sampleItem(a), body: a.excerpt, seoTitle: "", seoDescription: "", noindex: false, canonical: null } : null; }
  const sl = parseSlug(slug); if (!sl) return null;
  return get<PubArticle>(`/api/content/articles/${encodeURIComponent(sl)}`);
}
export async function fetchPage(slug: string): Promise<PubPage | null> {
  const sl = brand.demoCatalog ? null : parseSlug(slug); if (!sl) return null;
  return get<PubPage>(`/api/content/pages/${encodeURIComponent(sl)}`);
}
export async function fetchSitemapPaths(): Promise<{ path: string; lastmod: string | null }[]> {
  if (brand.demoCatalog) return [];
  return (await get<{ urls: { path: string; lastmod: string | null }[] }>("/api/seo/sitemap"))?.urls ?? [];
}
/** قالب window.KH برای app.js بستهٔ طراحی: دسته‌بندی و زمان مطالعه از دادهٔ ذخیره‌شده محاسبه می‌شود. */
export const toKitArticle = (a: PubArticleItem & { body?: string }): KitArticle => ({
  id: a.slug, title: a.title, category: a.category, categoryName: CATEGORY_NAMES[a.category] ?? a.category,
  image: a.coverUrl ?? "living-room-hero", excerpt: a.excerpt, minutes: Math.max(1, Math.round(((a.body ?? a.excerpt).split(/\s+/).length) / 180)),
});
