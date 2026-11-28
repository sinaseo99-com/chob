import "server-only";
import { kitArticles, kitAuthor, type KitProduct, type KitSeller } from "@/kit/catalog";

/** منبع واحد کاتالوگ فروشگاه: همان API/دیتابیسی که پنل‌ها روی آن می‌نویسند. هیچ کاتالوگ ایستا برای محصول/فروشنده باقی نیست. */
export const API_ORIGIN = process.env.API_ORIGIN ?? `http://127.0.0.1:${process.env.API_PORT ?? "4000"}`;
export type PubProduct = KitProduct & { description?: string; seoTitle?: string; seoDescription?: string; extra?: Record<string, string | boolean>; variants?: { name: string; sku: string; price: string | null; stock: number }[] };
export interface Catalog { products: PubProduct[]; sellers: KitSeller[]; categories: { slug: string; title: string }[] }

export async function fetchCatalog(): Promise<Catalog> {
  const r = await fetch(`${API_ORIGIN}/api/catalog`, { cache: "no-store" });
  if (!r.ok) throw new Error(`catalog API ${r.status}`);
  return (await r.json()) as Catalog;
}
/** همان قالب window.KH بستهٔ طراحی؛ مقاله و نویسنده هنوز محتوای نمونهٔ کیت‌اند. */
export function catalogJs(c: Catalog): string {
  return "window.KH=" + JSON.stringify({ products: c.products, sellers: c.sellers, articles: kitArticles, author: kitAuthor }).replace(/</g, "\\u003c") + ";\n";
}
