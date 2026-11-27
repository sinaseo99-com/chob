import type { Metadata } from "next";
import { bySlug } from "@/lib/sample-data";
import { CompareTable } from "@/components/CompareTable";
import { EmptyState } from "@/components/States";
export const metadata: Metadata = { title: "مقایسه" };
export default async function Compare({ searchParams }: { searchParams: Promise<{ items?: string }> }) {
  const items = ((await searchParams).items ?? "").split(",").map(bySlug).filter((x) => !!x);
  return (<><h1>مقایسه</h1>{items.length < 2 ? <EmptyState title="برای مقایسه دست‌کم دو کالا لازم است" actionHref="/" actionLabel="انتخاب کالا" /> : <CompareTable items={items} />}</>);
}
