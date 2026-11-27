import Link from "next/link";
import type { Metadata } from "next";
import { posts } from "@/lib/sample-data";
import { buildMeta } from "@/lib/seo";
import { formatDate } from "@/lib/fa";
export const metadata: Metadata = buildMeta("page", { title: "مجله", excerpt: "راهنمای خرید و نگهداری مبلمان و لوازم چوبی.", path: "/blog" });
export default function Blog() {
  return (<><h1>مجله</h1><div className="grid-cards">{posts.filter((p) => p.status === "published").map((p) => (
    <article className="card" key={p.slug}><div className="card-media"><img src={p.image} alt="" width={800} height={600} loading="lazy" /></div><div className="card-body"><h2 className="card-title"><Link href={`/blog/${p.slug}`}>{p.title}</Link></h2><span className="card-meta">{p.category} · <time dateTime={p.date}>{formatDate(p.date)}</time></span><span>{p.excerpt}</span></div></article>))}</div></>);
}
