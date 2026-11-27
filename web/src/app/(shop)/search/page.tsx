import type { Metadata } from "next";
import Link from "next/link";
import { published, categoryBySlug } from "@/lib/sample-data";
import { ProductCard } from "@/components/ProductCard";
import { EmptyState } from "@/components/States";
import { normalizeFa } from "@/lib/fa";
export const metadata: Metadata = { title: "جست‌وجو", robots: { index: false, follow: true } };
export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim(); const nq = normalizeFa(q);
  const list = published().filter((p) => !nq || normalizeFa([p.title, p.shortDescription, p.material, categoryBySlug(p.categorySlug)?.title, ...p.tags].join(" ")).includes(nq));
  return (
    <>
      <h1>{q ? <>نتایج «<bdi>{q}</bdi>»</> : "همهٔ کالاها"}</h1>
      <p className="field-hint">جست‌وجو نرمال‌سازی ی/ک و ارقام فارسی را انجام می‌دهد. جست‌وجوی کامل فارسی (غلط‌یاب، مترادف) در بسته ۴ ساخته می‌شود.</p>
      {list.length ? <div className="grid-cards">{list.map((p) => <ProductCard key={p.slug} p={p} level={2} />)}</div> : <EmptyState title="نتیجه‌ای پیدا نشد" actionHref="/" actionLabel="بازگشت">املای عبارت را بررسی کنید یا از <Link href="/c/furniture">دسته‌ها</Link> کالا را پیدا کنید.</EmptyState>}
    </>
  );
}
