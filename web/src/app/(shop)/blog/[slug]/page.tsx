import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { posts, postBySlug } from "@/lib/sample-data";
import { Crumbs, JsonLd } from "@/components/Bits";
import { buildMeta, breadcrumbLd, articleLd } from "@/lib/seo";
import { formatDate } from "@/lib/fa";
type Props = { params: Promise<{ slug: string }> };
export function generateStaticParams() { return posts.map((p) => ({ slug: p.slug })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> { const p = postBySlug((await params).slug); return p ? buildMeta("post", { title: p.title, excerpt: p.excerpt, path: `/blog/${p.slug}`, seo: p.seo, image: p.image, type: "article" }) : { title: "مطلب" }; }
export default async function Post({ params }: Props) {
  const p = postBySlug((await params).slug); if (!p || p.status !== "published") notFound();
  const crumbs = [{ name: "خانه", path: "/" }, { name: "مجله", path: "/blog" }, { name: p.title, path: `/blog/${p.slug}` }];
  return (<article className="prose"><Crumbs items={crumbs} /><h1>{p.title}</h1><p className="card-meta">{p.author} · <time dateTime={p.date}>{formatDate(p.date)}</time></p>
    <img src={p.image} alt="" width={800} height={600} className="prose-img" />{p.body.map((t, i) => <p key={i}>{t}</p>)}<JsonLd data={[articleLd(p), breadcrumbLd(crumbs)]} /></article>);
}
