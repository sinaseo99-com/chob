import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { KitShell } from "@/kit/KitShell";
import { kitSeo, KitLd , withSite } from "@/kit/seo";
import { abs } from "@/lib/seo";
import { brand } from "@/lib/brand";
import { fetchArticle, CATEGORY_NAMES } from "@/lib/content-server";
import { ArticleBody } from "@/lib/blocks";
import { slugPath } from "@/lib/slug";
const safeDecode = (v: string) => { try { return decodeURIComponent(v); } catch { return v; } };
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await fetchArticle((await params).id);
  if (!a) return { title: "مقاله پیدا نشد", robots: { index: false, follow: false } };
  return withSite(kitSeo({ title: a.seoTitle || a.title, description: a.seoDescription || a.excerpt, path: `/blog/${a.slug}`, canonical: a.canonical ?? undefined, noindex: a.noindex, image: a.coverUrl ?? undefined, type: "article" }), { hasImage: !!a.coverUrl, explicit: !!a.seoTitle });
}
/** مقالهٔ ذخیره‌شده: عنوان، نویسنده، تاریخ، تصویر و متن از دیتابیس در HTML اولیه؛ فقط منتشرشده‌ها (پیش‌نویس/زمان‌بندی‌نشده 404). */
export default async function Page({ params }: Props) {
  const slug = (await params).id; const a = await fetchArticle(slug); if (!a) notFound();
  // نشانی غیرکانونی (حروف بزرگ، ي/ك عربی، …) ⇒ ۳۰۱ به نشانی کانونی درصدکدگذاری‌شده
  if (safeDecode(slug) !== a.slug) permanentRedirect(slugPath("/blog", a.slug));
  const date = a.publishedAt ? new Date(a.publishedAt).toLocaleDateString("fa-IR", { dateStyle: "long", timeZone: "Asia/Tehran" }) : "";
  const ld = [
    { "@context": "https://schema.org", "@type": "Article", headline: a.title, description: a.excerpt, ...(a.coverUrl ? { image: abs(a.coverUrl) } : {}), ...(a.publishedAt ? { datePublished: a.publishedAt } : {}), ...(a.authorName ? { author: { "@type": "Person", name: a.authorName } } : {}), publisher: { "@type": "Organization", name: brand.name }, mainEntityOfPage: abs(`/blog/${a.slug}`) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ name: "خانه", path: "/" }, { name: "مجله", path: "/blog" }, { name: a.title, path: `/blog/${a.slug}` }].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: abs(c.path) })) },
  ];
  return (
    <KitShell>
      <nav className="breadcrumbs" aria-label="مسیر صفحه"><a href="/">خانه</a><svg className="icon" aria-hidden="true"><use href="#i-chevron" /></svg><a href="/blog">مجله</a><svg className="icon" aria-hidden="true"><use href="#i-chevron" /></svg><span aria-current="page">{a.title}</span></nav>
      <header className="article-head"><a className="pill outline" href={`/blog/category?topic=${a.category}`}>{CATEGORY_NAMES[a.category] ?? a.category}</a><h1 data-article-title>{a.title}</h1>{a.excerpt && <p className="mb">{a.excerpt}</p>}
        <div className="author-line">{a.authorName && <a href="/author">{a.authorName}</a>}{date && <span>{date}</span>}</div></header>
      {a.coverUrl && <img id="article-cover" src={a.coverUrl} alt={a.title} style={{ maxWidth: "100%", height: "auto", borderRadius: 12 }} />}
      <article className="prose" style={{ maxWidth: 820, paddingBlockEnd: 60 }}><ArticleBody body={a.body} /></article>
      <KitLd data={ld} />
    </KitShell>
  );
}
