import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { categoryBySlug, categoryTrail, childrenOf, byCategory, sellers, type Product } from "@/lib/sample-data";
import { ProductCard } from "@/components/ProductCard";
import { FilterForm } from "@/components/FilterForm";
import { EmptyState } from "@/components/States";
import { Crumbs, JsonLd } from "@/components/Bits";
import { buildMeta, breadcrumbLd, abs } from "@/lib/seo";
import { formatNumber } from "@/lib/format";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const PER = 6;
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params; const c = categoryBySlug(slug); const sp = await searchParams;
  if (!c) return { title: "دسته" };
  const m = buildMeta("category", { title: c.title, excerpt: c.description, path: `/c/${slug}` });
  const filtered = Object.keys(sp).some((k) => ["city", "stock", "sort", "page"].includes(k)); // SEO-05: صفحهٔ فیلترشده ایندکس نمی‌شود، canonical به دستهٔ اصلی
  return filtered ? { ...m, robots: { index: false, follow: true } } : m;
}
const arr = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

export default async function Category({ params, searchParams }: Props) {
  const { slug } = await params; const sp = await searchParams;
  const cat = categoryBySlug(slug); if (!cat) notFound();
  if (sp.fail === "1") throw new Error("نمونهٔ خطا برای آزمون حالت خطا");
  if (sp.slow === "1") await new Promise((r) => setTimeout(r, 1500));
  const cities = arr(sp.city); const inStock = sp.stock === "1"; const sort = typeof sp.sort === "string" ? sp.sort : "";
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : 1) || 1);
  let list: Product[] = byCategory(slug).filter((p) => (cities.length ? cities.includes(p.sellerCity) : true) && (inStock ? p.variants.some((v) => v.stock > 0) : true));
  if (sort === "price_asc") list = [...list].sort((a, b) => (BigInt(a.priceRial) < BigInt(b.priceRial) ? -1 : 1));
  if (sort === "price_desc") list = [...list].sort((a, b) => (BigInt(a.priceRial) > BigInt(b.priceRial) ? -1 : 1));
  const pages = Math.max(1, Math.ceil(list.length / PER)); const cur = Math.min(page, pages); const slice = list.slice((cur - 1) * PER, cur * PER);
  const trail = categoryTrail(slug).map((c) => ({ name: c.title, path: `/c/${c.slug}` }));
  const crumbs = [{ name: "خانه", path: "/" }, ...trail];
  const allCities = [...new Set(sellers.map((s) => s.city))];
  const qs = (n: number) => { const u = new URLSearchParams(); cities.forEach((c) => u.append("city", c)); if (inStock) u.set("stock", "1"); if (sort) u.set("sort", sort); u.set("page", String(n)); return `?${u}`; };
  return (
    <>
      <Crumbs items={crumbs} />
      <h1>{cat.title}</h1><p className="lead">{cat.description}</p>
      {childrenOf(slug).length > 0 && <ul className="chips" aria-label="زیردسته‌ها">{childrenOf(slug).map((c) => <li key={c.slug}><Link href={`/c/${c.slug}`}>{c.title}</Link></li>)}</ul>}
      <div className="plp">
        <FilterForm values={{ cities, inStock, sort }} cities={allCities} />
        <section aria-label="نتایج">
          <p className="field-hint" aria-live="polite">{formatNumber(list.length)} کالا</p>
          {list.length === 0
            ? <EmptyState title="کالایی با این فیلترها پیدا نشد" actionHref="?" actionLabel="پاک‌کردن فیلترها">فیلتر شهر یا موجودی را کم کنید.</EmptyState>
            : <div className="grid-cards">{slice.map((p) => <ProductCard key={p.slug} p={p} level={2} />)}</div>}
          {pages > 1 && <nav className="pager" aria-label="صفحه‌بندی"><ul>{Array.from({ length: pages }, (_, i) => i + 1).map((n) => <li key={n}>{n === cur ? <span aria-current="page">{formatNumber(n)}</span> : <Link href={qs(n)}>{formatNumber(n)}</Link>}</li>)}</ul></nav>}
        </section>
      </div>
      <JsonLd data={[breadcrumbLd(crumbs), { "@context": "https://schema.org", "@type": "ItemList", itemListElement: slice.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: abs(`/p/${p.slug}`) })) }]} />
    </>
  );
}
