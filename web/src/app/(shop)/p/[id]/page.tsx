import { notFound } from "next/navigation";
import { KitPage, kitMeta } from "@/kit/KitPage";
import { kitSeo, KitLd, productLd } from "@/kit/seo";
import { fetchCatalog } from "@/lib/catalog-server";
export const dynamic = "force-dynamic"; // محصول از دیتابیس مشترک می‌آید؛ انتشار/ویرایش بلافاصله دیده شود
const find = async (id: string) => { const c = await fetchCatalog(); const p = c.products.find((x) => x.id === id); return p ? { p, seller: c.sellers.find((s) => s.id === p.seller) ?? { name: p.seller } } : null; };
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const f = await find(id);
  return f ? kitSeo({ title: f.p.title, description: `${f.p.title} — ${f.p.material}؛ ${f.p.categoryName} با ابعاد ${f.p.width}×${f.p.depth}×${f.p.height} سانتی‌متر.`, path: `/p/${f.p.id}`, image: `/kit/images/${f.p.image}.jpg` }) : kitMeta("product");
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const f = await find(id); if (!f) notFound(); return (<><KitPage name="product" ssr={`/p/${id}`} /><KitLd data={productLd(f.p, f.seller)} /></>); }
