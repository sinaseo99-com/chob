import type { Metadata } from "next";
import { products } from "@/lib/sample-data";
import { ProductCard } from "@/components/ProductCard";
import { EmptyState } from "@/components/States";
export const metadata: Metadata = { title: "جست‌وجو" };
export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim();
  const list = q ? products.filter((p) => p.title.includes(q)) : [];
  return (
    <>
      <h1>جست‌وجو{q && <>: <bdi>{q}</bdi></>}</h1>
      <p className="field-hint">جست‌وجوی فارسی واقعی در بسته ۴ ساخته می‌شود؛ اینجا فقط تطبیق ساده روی عنوان نمونه است.</p>
      {list.length ? <div className="grid-cards">{list.map((p) => <ProductCard key={p.slug} p={p} level={2} />)}</div> : <EmptyState title={q ? "نتیجه‌ای پیدا نشد" : "عبارتی وارد نشده"} actionHref="/" actionLabel="بازگشت">املای عبارت را بررسی کنید یا دسته‌ها را مرور کنید.</EmptyState>}
    </>
  );
}
