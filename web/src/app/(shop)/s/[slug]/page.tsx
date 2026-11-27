import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { sellerBySlug, sellers, bySeller } from "@/lib/sample-data";
import { ProductCard } from "@/components/ProductCard";
import { Crumbs, JsonLd, Stars } from "@/components/Bits";
import { buildMeta, breadcrumbLd } from "@/lib/seo";
type Props = { params: Promise<{ slug: string }> };
export function generateStaticParams() { return sellers.filter((s) => s.kind === "third_party").map((s) => ({ slug: s.slug })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> { const s = sellerBySlug((await params).slug); return s ? buildMeta("seller", { title: s.name, excerpt: s.about, path: `/s/${s.slug}` }) : { title: "فروشنده" }; }
export default async function Seller({ params }: Props) {
  const s = sellerBySlug((await params).slug); if (!s || s.kind === "platform") notFound();
  const list = bySeller(s.id); const crumbs = [{ name: "خانه", path: "/" }, { name: s.name, path: `/s/${s.slug}` }];
  return (<><Crumbs items={crumbs} /><h1>{s.name}</h1><p><Stars value={s.rating} /> · {s.city} · از سال {s.since}</p><p className="lead">{s.about}</p>
    <div className="grid-cards">{list.map((p) => <ProductCard key={p.slug} p={p} level={2} />)}</div><JsonLd data={breadcrumbLd(crumbs)} /></>);
}
