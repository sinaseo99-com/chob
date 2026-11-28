import { notFound } from "next/navigation";
import { KitPage, kitMeta } from "@/kit/KitPage";
import { kitSellers } from "@/kit/catalog";
import { kitSeo } from "@/kit/seo";
export const dynamicParams = false;
export function generateStaticParams() { return kitSellers.map((s) => ({ id: s.id })); }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const s = kitSellers.find((x) => x.id === id);
  return s ? kitSeo({ title: `${s.name} — ${s.city}`, description: `صفحهٔ فروشنده ${s.name} از ${s.city} در خانه‌آرا؛ محصولات، شرایط ارسال و پرداخت.`, path: `/s/${s.id}` }) : kitMeta("seller");
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; if (!kitSellers.some((x) => x.id === id)) notFound(); return <KitPage name="seller" ssr={`/s/${id}`} />; }
