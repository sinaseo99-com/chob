import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { categories, byCategory } from "@/lib/sample-data";
import { ProductCard } from "@/components/ProductCard";
import { FilterForm } from "@/components/FilterForm";
import { EmptyState } from "@/components/States";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const c = categories.find((x) => x.slug === slug);
  return { title: c?.title ?? "دسته" };
}
const arr = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

export default async function Category({ params, searchParams }: Props) {
  const { slug } = await params; const sp = await searchParams;
  const cat = categories.find((c) => c.slug === slug); if (!cat) notFound();
  if (sp.fail === "1") throw new Error("نمونهٔ خطا برای آزمون حالت خطا");
  if (sp.slow === "1") await new Promise((r) => setTimeout(r, 1500)); // فقط برای دیدن حالت بارگذاری
  const cities = arr(sp.city); const inStock = sp.stock === "1"; const sort = typeof sp.sort === "string" ? sp.sort : "";
  let list = byCategory(slug).filter((p) => (cities.length ? cities.includes(p.sellerCity) : true) && (inStock ? p.variants.some((v) => v.stock > 0) : true));
  if (sort === "price_asc") list = [...list].sort((a, b) => (BigInt(a.priceRial) < BigInt(b.priceRial) ? -1 : 1));
  if (sort === "price_desc") list = [...list].sort((a, b) => (BigInt(a.priceRial) > BigInt(b.priceRial) ? -1 : 1));
  const allCities = [...new Set(["تهران", "اصفهان", "شیراز"])];
  return (
    <>
      <nav className="crumbs" aria-label="مسیر"><ol><li><a href="/">خانه</a></li><li aria-current="page">{cat.title}</li></ol></nav>
      <h1>{cat.title}</h1>
      <div className="plp">
        <FilterForm values={{ cities, inStock, sort }} cities={allCities} />
        <section aria-label="نتایج">
          {list.length === 0
            ? <EmptyState title="کالایی با این فیلترها پیدا نشد" actionHref="?" actionLabel="پاک‌کردن فیلترها">فیلتر شهر یا موجودی را کم کنید.</EmptyState>
            : <div className="grid-cards">{list.map((p) => <ProductCard key={p.slug} p={p} level={2} />)}</div>}
        </section>
      </div>
    </>
  );
}
