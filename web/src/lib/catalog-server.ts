import "server-only";
import { brand } from "@/lib/brand";
import { apiFetch } from "@/lib/api-server";
import { kitAuthor, kitProducts, kitSellers, type KitArticle, type KitProduct, type KitSeller } from "@/kit/catalog";

/** منبع واحد کاتالوگ فروشگاه: همان API/دیتابیسی که پنل‌ها روی آن می‌نویسند. هیچ کاتالوگ ایستا برای محصول/فروشنده باقی نیست. */
export type PubProduct = KitProduct & { description?: string; seoTitle?: string; seoDescription?: string; extra?: Record<string, string | boolean>; variants?: { name: string; sku: string; price: string | null; stock: number }[] };
export interface Taxonomy { categories: { slug: string; title: string; parentSlug: string | null }[]; brands: { slug: string; title: string }[]; tags: { slug: string; title: string }[]; attributes: { slug: string; title: string; values: { value: string; count: number }[] }[] }
export interface Catalog { products: PubProduct[]; sellers: KitSeller[]; categories: { slug: string; title: string }[]; taxonomy?: Taxonomy }

/** دادهٔ نمونهٔ کیت (نه واقعی). فقط وقتی تنظیم صریح NEXT_PUBLIC_DEMO_CATALOG=1 روشن باشد استفاده می‌شود؛ هرگز جایگزین خطای API نمی‌شود. */
const sampleCatalog = (): Catalog => {
  const cats = new Map<string, string>(); for (const p of kitProducts) cats.set(p.category, p.categoryName);
  return { products: kitProducts as PubProduct[], sellers: kitSellers, categories: [...cats].map(([slug, title]) => ({ slug, title })) };
};
/** API در دسترس نیست (حالت واقعی): صفحه باید وضعیت «موقتاً در دسترس نیست» را نشان دهد، نه داده‌ٔ ساختگی. */
export class CatalogUnavailable extends Error { constructor(cause?: unknown) { super("catalog_unavailable", { cause }); this.name = "CatalogUnavailable"; } }
export async function fetchCatalog(): Promise<Catalog> {
  if (brand.demoCatalog) return sampleCatalog();
  try {
    const r = await apiFetch("/api/catalog");
    if (r.status !== 200) throw new Error(`catalog API ${r.status}`);
    return await r.json<Catalog>();
  } catch (e) {
    // خطاهای داخلی Next (مثلاً DYNAMIC_SERVER_USAGE هنگام بیلد) باید دست‌نخورده بالا بروند تا صفحه پویا شناخته شود
    if (typeof (e as { digest?: unknown })?.digest === "string") throw e;
    throw new CatalogUnavailable(e);
  }
}
/** همان قالب window.KH بستهٔ طراحی؛ مقاله‌ها از API محتوا می‌آیند (نه نمونهٔ کیت). */
export function catalogJs(c: Catalog, articles: KitArticle[] = []): string {
  return "window.KH=" + JSON.stringify({ products: c.products, sellers: c.sellers, articles, author: kitAuthor, taxonomy: c.taxonomy ?? { categories: [], brands: [], tags: [], attributes: [] } }).replace(/</g, "\\u003c") + ";\n";
}
