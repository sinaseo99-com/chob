import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pages, pageBySlug } from "@/lib/sample-data";
import { Crumbs, JsonLd } from "@/components/Bits";
import { buildMeta, breadcrumbLd } from "@/lib/seo";
type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export function generateStaticParams() { return pages.map((p) => ({ slug: p.slug })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> { const p = pageBySlug((await params).slug); return p ? buildMeta("page", { title: p.title, excerpt: p.body[0] ?? "", path: `/${p.slug}`, seo: p.seo }) : { title: "برگه" }; }
export default async function Page({ params }: Props) {
  const p = pageBySlug((await params).slug); if (!p || p.status !== "published") notFound();
  const crumbs = [{ name: "خانه", path: "/" }, { name: p.title, path: `/${p.slug}` }];
  return (<article className="prose"><Crumbs items={crumbs} /><h1>{p.title}</h1>{p.body.map((t, i) => <p key={i}>{t}</p>)}<JsonLd data={breadcrumbLd(crumbs)} /></article>);
}
