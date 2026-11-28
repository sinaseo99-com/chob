import { notFound } from "next/navigation";
import { KitPage, kitMeta } from "@/kit/KitPage";
import { kitSeo } from "@/kit/seo";
import { fetchCatalog } from "@/lib/catalog-server";
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const s = (await fetchCatalog()).sellers.find((x) => x.id === id);
  return s ? kitSeo({ title: `${s.name} — ${s.city}`, description: `صفحهٔ فروشنده ${s.name} از ${s.city} در خانه‌آرا؛ محصولات، شرایط ارسال و پرداخت.`, path: `/s/${s.id}` }) : kitMeta("seller");
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; if (!(await fetchCatalog()).sellers.some((x) => x.id === id)) notFound(); return <KitPage name="seller" ssr={`/s/${id}`} />; }
