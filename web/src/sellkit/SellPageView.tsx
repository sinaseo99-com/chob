import type { Metadata } from "next";
import { sellPages } from "./pages";
import { SellRuntime } from "./SellRuntime";
import { brand } from "@/lib/brand";
import { abs } from "@/lib/seo";

export const sellPage = (slug: string) => { const p = sellPages.find((x) => x.slug === slug); if (!p) throw new Error("sellkit page: " + slug); return p; };

/** عمومی‌ها فقط با allowIndex واقعی ایندکس می‌شوند؛ جرنی و مرکز تکمیل همیشه noindex. */
export function sellMeta(slug: string): Metadata {
  const p = sellPage(slug), index = p.mode === "public" && brand.allowIndex;
  return { title: p.title.replace(/\s*\|\s*خانه‌آرا\s*$/, ""), description: p.description || undefined, robots: { index, follow: index }, ...(index ? { alternates: { canonical: abs(p.route) } } : {}) };
}

export function SellPageView({ slug }: { slug: string }) {
  const p = sellPage(slug);
  return (
    <>
      <link rel="stylesheet" href="/sellkit/styles.css" precedence="default" />
      <div data-sellkit dangerouslySetInnerHTML={{ __html: p.body }} suppressHydrationWarning />
      <SellRuntime page={p.slug} mode={p.mode} step={p.step} />
    </>
  );
}
