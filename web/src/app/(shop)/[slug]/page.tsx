import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { KitShell } from "@/kit/KitShell";
import { kitSeo, KitLd, withSite } from "@/kit/seo";
import { abs } from "@/lib/seo";
import { fetchPage } from "@/lib/content-server";
import { PageBlocks } from "@/lib/blocks";
const safeDecode = (v: string) => { try { return decodeURIComponent(v); } catch { return v; } };
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await fetchPage((await params).slug);
  if (!p) return { title: "صفحه پیدا نشد", robots: { index: false, follow: false } };
  const firstText = (p.blocks.find((b) => b.type === "text")?.body as string | undefined) ?? "";
  return withSite(kitSeo({ title: p.seoTitle || p.title, description: p.seoDescription || firstText.slice(0, 160) || p.title, path: `/${p.slug}`, noindex: p.noindex }), { explicit: !!p.seoTitle });
}
/** صفحهٔ بلوکیِ ذخیره‌شده؛ فقط منتشرشده. مسیر نامعلوم 404 واقعی می‌دهد (و بیکن مانیتور ۴۰۴ را فعال می‌کند). */
export default async function Page({ params }: Props) {
  const raw = (await params).slug; const p = await fetchPage(raw); if (!p) notFound();
  if (safeDecode(raw) !== p.slug) permanentRedirect(`/${encodeURIComponent(p.slug)}`);
  const crumbs = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ name: "خانه", path: "/" }, { name: p.title, path: `/${p.slug}` }].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: abs(c.path) })) };
  return (
    <KitShell>
      <nav className="breadcrumbs" aria-label="مسیر صفحه"><a href="/">خانه</a><svg className="icon" aria-hidden="true"><use href="#i-chevron" /></svg><span aria-current="page">{p.title}</span></nav>
      <h1 className="sr-only">{p.title}</h1>
      <PageBlocks blocks={p.blocks} />
      <KitLd data={crumbs} />
    </KitShell>
  );
}
