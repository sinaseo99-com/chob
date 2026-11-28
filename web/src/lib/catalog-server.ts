import "server-only";
import { brand } from "@/lib/brand";
import { kitArticles, kitAuthor, kitProducts, kitSellers, type KitProduct, type KitSeller } from "@/kit/catalog";

/** منبع واحد کاتالوگ فروشگاه: همان API/دیتابیسی که پنل‌ها روی آن می‌نویسند. هیچ کاتالوگ ایستا برای محصول/فروشنده باقی نیست. */
export const API_ORIGIN = process.env.API_ORIGIN ?? `http://127.0.0.1:${process.env.API_PORT ?? "4000"}`;
export type PubProduct = KitProduct & { description?: string; seoTitle?: string; seoDescription?: string; extra?: Record<string, string | boolean>; variants?: { name: string; sku: string; price: string | null; stock: number }[] };
export interface Catalog { products: PubProduct[]; sellers: KitSeller[]; categories: { slug: string; title: string }[] }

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
    const r = await fetch(`${API_ORIGIN}/api/catalog`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error(`catalog API ${r.status}`);
    return (await r.json()) as Catalog;
  } catch (e) {
    // خطاهای داخلی Next (مثلاً DYNAMIC_SERVER_USAGE هنگام بیلد) باید دست‌نخورده بالا بروند تا صفحه پویا شناخته شود
    if (typeof (e as { digest?: unknown })?.digest === "string") throw e;
    throw new CatalogUnavailable(e);
  }
}
/** همان قالب window.KH بستهٔ طراحی؛ مقاله و نویسنده هنوز محتوای نمونهٔ کیت‌اند. */
export function catalogJs(c: Catalog): string {
  return "window.KH=" + JSON.stringify({ products: c.products, sellers: c.sellers, articles: kitArticles, author: kitAuthor }).replace(/</g, "\\u003c") + ";\n";
}
