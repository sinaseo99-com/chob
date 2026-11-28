import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pages, pageBySlug } from "@/lib/sample-data";
import { JsonLd } from "@/components/Bits";
import { buildMeta, breadcrumbLd } from "@/lib/seo";
import { KitShell } from "@/kit/KitShell";
type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export function generateStaticParams() { return pages.map((p) => ({ slug: p.slug })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> { const p = pageBySlug((await params).slug); return p ? buildMeta("page", { title: p.title, excerpt: p.body[0] ?? "", path: `/${p.slug}`, seo: p.seo }) : { title: "برگه" }; }
export default async function Page({ params }: Props) {
  const p = pageBySlug((await params).slug); if (!p || p.status !== "published") notFound();
  const crumbs = [{ name: "خانه", path: "/" }, { name: p.title, path: `/${p.slug}` }];
  return (
    <KitShell>
      <nav className="breadcrumbs" aria-label="مسیر صفحه"><a href="/">خانه</a><svg className="icon" aria-hidden="true"><use href="#i-chevron" /></svg><span aria-current="page">{p.title}</span></nav>
      <article className="prose" style={{ maxWidth: 820, paddingBlockEnd: 60 }}><h1 style={{ fontSize: 38, marginBottom: 20 }}>{p.title}</h1>{p.body.map((t, k) => <p key={k}>{t}</p>)}</article>
      <JsonLd data={breadcrumbLd(crumbs)} />
    </KitShell>
  );
}
