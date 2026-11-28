import { notFound } from "next/navigation";
import { KitPage, kitMeta } from "@/kit/KitPage";
import { kitSeo, KitLd, productLd } from "@/kit/seo";
import { fetchCatalog } from "@/lib/catalog-server";
export const dynamic = "force-dynamic"; // محصول از دیتابیس مشترک می‌آید؛ انتشار/ویرایش بلافاصله دیده شود
const find = async (id: string) => { const c = await fetchCatalog(); const p = c.products.find((x) => x.id === id); return p ? { p, seller: c.sellers.find((s) => s.id === p.seller) ?? { name: p.seller } } : null; };
const safeCanonical = (v: unknown) => (typeof v === "string" && /^https?:\/\/[^\s<>"']+$/.test(v) ? v : undefined);
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const f = await find(id);
  if (!f) return kitMeta("product");
  const p = f.p, x = p.extra ?? {};
  const fallback = `${p.title} — ${p.material}؛ ${p.categoryName} با ابعاد ${p.width}×${p.depth}×${p.height} سانتی‌متر.`;
  return kitSeo({ title: p.seoTitle || p.title, description: p.seoDescription || p.description || fallback, path: `/p/${p.id}`, image: `/kit/images/${p.image}.jpg`,
    canonical: safeCanonical(x.canonical), noindex: x.noindex === true, nofollow: x.nofollow === true, ogTitle: typeof x.ogTitle === "string" && x.ogTitle ? x.ogTitle : undefined, ogDescription: typeof x.ogDescription === "string" && x.ogDescription ? x.ogDescription : undefined });
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const f = await find(id); if (!f) notFound(); return (<><KitPage name="product" ssr={`/p/${id}`} /><KitLd data={productLd(f.p, f.seller)} /></>); }
