import { notFound } from "next/navigation";
import { KitPage, kitMeta } from "@/kit/KitPage";
import { kitProducts } from "@/kit/catalog";
import { kitSeo, KitLd, productLd } from "@/kit/seo";
export const dynamicParams = false;
export function generateStaticParams() { return kitProducts.map((p) => ({ id: p.id })); }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const p = kitProducts.find((x) => x.id === id);
  return p ? kitSeo({ title: p.title, description: `${p.title} — ${p.material}؛ ${p.categoryName} با ابعاد ${p.width}×${p.depth}×${p.height} سانتی‌متر.`, path: `/p/${p.id}`, image: `/kit/images/${p.image}.jpg` }) : kitMeta("product");
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const p = kitProducts.find((x) => x.id === id); if (!p) notFound(); return (<><KitPage name="product" ssr={`/p/${id}`} /><KitLd data={productLd(p)} /></>); }
