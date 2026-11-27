import type { Metadata } from "next";
import { bySlug } from "@/lib/sample-data";
import { CompareTable } from "@/components/CompareTable";
import { EmptyState } from "@/components/States";
export const metadata: Metadata = { title: "مقایسهٔ کالاها", robots: { index: false, follow: true } };
export default async function Compare({ searchParams }: { searchParams: Promise<{ items?: string }> }) {
  const items = ((await searchParams).items ?? "").split(",").map((s) => bySlug(s.trim())).filter((p): p is NonNullable<typeof p> => !!p).slice(0, 4);
  return (<><h1>مقایسهٔ کالاها</h1>{items.length >= 2 ? <CompareTable items={items} /> : <EmptyState title="برای مقایسه دست‌کم دو کالا لازم است" actionHref="/c/furniture" actionLabel="مرور کالاها" />}</>);
}
