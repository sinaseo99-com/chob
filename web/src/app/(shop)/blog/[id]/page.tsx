import { notFound } from "next/navigation";
import { KitPage, kitMeta } from "@/kit/KitPage";
import { kitArticles } from "@/kit/catalog";
import { kitSeo, KitLd, articleLd } from "@/kit/seo";
export const dynamicParams = false;
export function generateStaticParams() { return kitArticles.map((a) => ({ id: a.id })); }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const a = kitArticles.find((x) => x.id === id);
  return a ? kitSeo({ title: a.title, description: a.excerpt, path: `/blog/${a.id}`, image: `/kit/images/${a.image}.jpg`, type: "article" }) : kitMeta("article");
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const a = kitArticles.find((x) => x.id === id); if (!a) notFound(); return (<><KitPage name="article" ssr={`/blog/${id}`} /><KitLd data={articleLd(a)} /></>); }
