import { notFound } from "next/navigation";
import { KitPage, kitMeta } from "@/kit/KitPage";
import { kitSeo, KitLd, productLd , withSite } from "@/kit/seo";
import { fetchCatalog } from "@/lib/catalog-server";
import { AskSeller } from "@/kit/AskSeller";
import { brand } from "@/lib/brand";
export const dynamic = "force-dynamic"; // محصول از دیتابیس مشترک می‌آید؛ انتشار/ویرایش بلافاصله دیده شود
const find = async (id: string) => { const c = await fetchCatalog(); const p = c.products.find((x) => x.id === id); return p ? { p, seller: c.sellers.find((s) => s.id === p.seller) ?? { name: p.seller } } : null; };
const safeCanonical = (v: unknown) => (typeof v === "string" && /^https?:\/\/[^\s<>"']+$/.test(v) ? v : undefined);
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const f = await find(id);
  if (!f) return kitMeta("product");
  const p = f.p, x = p.extra ?? {};
  const fallback = `${p.title} — ${p.material}؛ ${p.categoryName} با ابعاد ${p.width}×${p.depth}×${p.height} سانتی‌متر.`;
  return withSite(kitSeo({ title: p.seoTitle || p.title, description: p.seoDescription || p.description || fallback, path: `/p/${p.id}`, image: p.image.startsWith("/") ? p.image : `/kit/images/${p.image}.jpg`,
    canonical: safeCanonical(x.canonical), noindex: x.noindex === true, nofollow: x.nofollow === true, ogTitle: typeof x.ogTitle === "string" && x.ogTitle ? x.ogTitle : undefined, ogDescription: typeof x.ogDescription === "string" && x.ogDescription ? x.ogDescription : undefined }), { hasImage: true, explicit: !!p.seoTitle });
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const f = await find(id); if (!f) notFound(); return (<><KitPage name="product" ssr={`/p/${id}`} askSlot={!brand.demoCatalog} />{!brand.demoCatalog && <AskSeller seller={f.p.seller} sellerName={f.seller.name} subject={`درباره ${f.p.title}`} />}<KitLd data={productLd(f.p, f.seller)} /></>); }
