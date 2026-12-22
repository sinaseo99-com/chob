import type { MetadataRoute } from "next";
import { brand } from "@/lib/brand";
import { abs } from "@/lib/seo";
import { apiFetch } from "@/lib/api-server";
import { siteSnapshot, indexable } from "@/lib/site-config";
import { toMetadata, type SitemapEntry } from "@/lib/sitemap-contract";
/** نقشهٔ سایت فقط از فهرست API (یک منبع قواعد). محیط آزمایشی/دمو، تنظیم بسته یا ناموجودبودن تنظیمات/فهرست ⇒ خالی؛ هیچ داده‌ای از خود وب ساخته نمی‌شود. */
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!brand.allowIndex || brand.demoCatalog) return [];
  if (!indexable(await siteSnapshot())) return [];
  try {
    const r = await apiFetch("/api/site/sitemap-entries", { timeoutMs: 4000 });
    if (r.status !== 200) return [];
    const j = await r.json<{ open: boolean; entries: SitemapEntry[] }>();
    return j.open ? toMetadata(j.entries, abs) : [];
  } catch { return []; }
}
