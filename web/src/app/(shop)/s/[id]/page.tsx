import { notFound } from "next/navigation";
import { KitPage, kitMeta } from "@/kit/KitPage";
import { kitSeo, withSite } from "@/kit/seo";
import { fetchCatalog } from "@/lib/catalog-server";
import { AskSeller } from "@/kit/AskSeller";
import { brand } from "@/lib/brand";
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const s = (await fetchCatalog()).sellers.find((x) => x.id === id);
  return s ? withSite(kitSeo({ title: `${s.name} — ${s.city}`, description: `صفحهٔ فروشنده ${s.name} از ${s.city} در خانه‌آرا؛ محصولات، شرایط ارسال و پرداخت.`, path: `/s/${s.id}` })) : kitMeta("seller");
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const sl = (await fetchCatalog()).sellers.find((x) => x.id === id); if (!sl) notFound(); return (<><KitPage name="seller" ssr={`/s/${id}`} askSlot={!brand.demoCatalog} />{!brand.demoCatalog && <AskSeller seller={sl.id} sellerName={sl.name} subject={`سؤال از ${sl.name}`} />}</>); }
