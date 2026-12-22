/** تنظیمات ساخت‌یافتهٔ سئو و ظاهر (سند JSON نسخه‌دار با قفل خوش‌بینانه) + عملیات گروهی سئو با پیش‌نمایش.
 *  هیچ مقدار پیش‌فرضِ ساختگی برای هویت تجاری ساخته نمی‌شود؛ allowIndex واقعی همچنان از NEXT_PUBLIC_ALLOW_INDEX می‌آید و این تنظیمات فقط می‌توانند سخت‌گیرانه‌تر کنند. */
import { z } from "zod";
import { tx, type Pool } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";
import { PATHS, isSlug } from "./paths.js";

const Path = z.string().regex(/^\/[A-Za-z0-9\/_\-.%]{0,119}$/, "نشانی باید با / شروع شود");
const Color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "رنگ باید #RRGGBB باشد");
export const SeoCfg = z.object({
  siteName: z.string().trim().max(60).default(""),
  titleTemplate: z.string().trim().max(120).default("%title%").refine((v) => v.includes("%title%"), "قالب عنوان باید %title% داشته باشد"),
  defaultDescription: z.string().trim().max(300).default(""),
  twitterCard: z.enum(["summary", "summary_large_image"]).default("summary_large_image"),
  ogImageMediaId: z.string().uuid().nullable().default(null),
  indexing: z.enum(["inherit", "closed"]).default("inherit"),
  disallowPaths: z.array(Path).max(30).default([]),
  sitemap: z.object({ products: z.boolean().default(true), articles: z.boolean().default(true), pages: z.boolean().default(true) }).strict().default({ products: true, articles: true, pages: true }),
}).strict();
export const AppearanceCfg = z.object({
  accentColor: Color.nullable().default(null), density: z.enum(["comfortable", "compact"]).default("comfortable"),
  logoMediaId: z.string().uuid().nullable().default(null), footerNote: z.string().trim().max(300).default(""),
  announcement: z.object({ enabled: z.boolean().default(false), text: z.string().trim().max(200).default(""), href: Path.nullable().default(null) }).strict().default({ enabled: false, text: "", href: null }),
  homeSections: z.object({ featured: z.boolean().default(true), categories: z.boolean().default(true), blog: z.boolean().default(true) }).strict().default({ featured: true, categories: true, blog: true }),
}).strict().refine((a) => !a.announcement.enabled || a.announcement.text.length >= 3, { message: "متن اعلان باید حداقل ۳ نویسه باشد", path: ["announcement", "text"] });
const SCHEMAS = { seo: SeoCfg, appearance: AppearanceCfg } as const; type Key = keyof typeof SCHEMAS;
const need = (p: Principal) => { if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); };
const keyOf = (k: string): Key => { if (!(k in SCHEMAS)) throw new HttpError(404, "not_found", "پیدا نشد."); return k as Key; };

export async function readSeo(pool: Pool) { return (await readConfig(pool, "seo")) as unknown as { value: z.infer<typeof SeoCfg>; version: number }; }
export async function readConfig(pool: Pool, key: string) {
  const k = keyOf(key); const r = (await pool.query<any>("SELECT cvalue, version, updated_at FROM site_config WHERE ckey = $1", [k])).rows[0];
  const value = SCHEMAS[k].parse(r ? JSON.parse(r.cvalue) : {});
  return { key: k, value, version: r ? Number(r.version) : 0, updatedAt: r?.updated_at ?? null, stored: !!r };
}
export async function writeConfig(pool: Pool, p: Principal, key: string, body: unknown, requestId?: string) {
  need(p); const k = keyOf(key);
  const b = z.object({ expectedVersion: z.number().int().min(0), value: z.unknown() }).strict().parse(body); const v = SCHEMAS[k].parse(b.value);
  return tx(pool, async (q) => {
    const mid = k === "seo" ? (v as z.infer<typeof SeoCfg>).ogImageMediaId : (v as z.infer<typeof AppearanceCfg>).logoMediaId;
    if (mid && !(await q.query("SELECT 1 FROM media_files WHERE id = $1", [mid])).rows[0]) throw new HttpError(422, "media_missing", "تصویر پیدا نشد.");
    const cur = (await q.query<any>("SELECT version, cvalue FROM site_config WHERE ckey = $1 FOR UPDATE", [k])).rows[0];
    if (!cur) {
      if (b.expectedVersion !== 0) throw new HttpError(409, "version_conflict", "تنظیمات تغییر کرده است؛ صفحه را تازه کن.", { currentVersion: 0 });
      await q.query("INSERT INTO site_config(ckey, cvalue, version, updated_by) VALUES ($1,$2,1,$3)", [k, JSON.stringify(v), p.userId]);
    } else {
      if (Number(cur.version) !== b.expectedVersion) throw new HttpError(409, "version_conflict", "تنظیمات تغییر کرده است؛ صفحه را تازه کن.", { currentVersion: Number(cur.version) });
      await q.query("UPDATE site_config SET cvalue = $2, version = version + 1, updated_by = $3, updated_at = CURRENT_TIMESTAMP(6) WHERE ckey = $1", [k, JSON.stringify(v), p.userId]);
    }
    await audit(q, { actor: p.userId, action: "site_config.changed", entity: "site_config", entityId: k, before: cur ? JSON.parse(cur.cvalue) : null, after: v, requestId });
    return { key: k, value: v, version: (cur ? Number(cur.version) : 0) + 1 };
  });
}
/** robots.txt و sitemap از تنظیم ذخیره‌شده؛ allowIndex محیط (ADR-018) همیشه مقدم است: خاموش = همه‌چیز بسته. */
export async function robotsText(pool: Pool, allowIndex: boolean, origin: string) {
  const { value } = await readSeo(pool);
  if (!allowIndex || value.indexing === "closed") return "User-agent: *\nDisallow: /\n";
  const base = ["/admin", "/panel", "/cart", "/checkout", "/account", "/pay", "/order", "/search", ...value.disallowPaths];
  return `User-agent: *\nAllow: /\n${[...new Set(base)].map((x) => `Disallow: ${x}`).join("\n")}\nSitemap: ${origin}/sitemap.xml\n`;
}
const xe = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c]!));
export async function sitemapXml(pool: Pool, allowIndex: boolean, origin: string) {
  const { value } = await readSeo(pool); if (!allowIndex || value.indexing === "closed") return null;
  const urls: string[] = [];
  // فقط منتشرشده، غیرنمونه، فروشندهٔ فعال، تنوع فعال، نامک معتبر؛ پیش‌نویس/آرشیو/خصوصی/خراب هرگز.
  if (value.sitemap.products) for (const r of (await pool.query<any>("SELECT p.slug FROM catalog_products p JOIN sellers_sellers s ON s.id = p.seller_id WHERE p.status = 'published' AND p.is_sample = 0 AND s.status = 'active' AND EXISTS (SELECT 1 FROM catalog_variants v WHERE v.product_id = p.id AND v.status = 'active') ORDER BY p.slug")).rows) if (isSlug(r.slug)) urls.push(PATHS.product(r.slug));
  // مقاله/صفحه: noindex و canonical به نشانی دیگر خارج‌اند (canonical خالی یا همان نشانی خودش پذیرفته است)
  if (value.sitemap.articles) for (const r of (await pool.query<any>("SELECT slug, canonical FROM content_articles WHERE status = 'published' AND noindex = 0 ORDER BY slug")).rows) if (isSlug(r.slug) && (!r.canonical || r.canonical === PATHS.article(r.slug) || r.canonical === origin + PATHS.article(r.slug))) urls.push(PATHS.article(r.slug));
  if (value.sitemap.pages) for (const r of (await pool.query<any>("SELECT slug FROM content_pages WHERE status = 'published' AND noindex = 0 ORDER BY slug")).rows) if (isSlug(r.slug)) urls.push(PATHS.page(r.slug));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${xe(origin + u)}</loc></url>`).join("\n")}\n</urlset>\n`;
}
/** پیکربندی عمومیِ بدون راز برای رندر سمت سرور سایت (سئو + ظاهر + نشانی رسانه‌ها). */
export async function publicConfig(pool: Pool) {
  const [seo, appearance] = [await readConfig(pool, "seo"), await readConfig(pool, "appearance")];
  const s = seo.value as z.infer<typeof SeoCfg>, a = appearance.value as z.infer<typeof AppearanceCfg>;
  return { seo: s, appearance: a, stored: { seo: seo.stored, appearance: appearance.stored }, ogImageUrl: s.ogImageMediaId ? `/api/files/media/${s.ogImageMediaId}` : null, logoUrl: a.logoMediaId ? `/api/files/media/${a.logoMediaId}` : null };
}
/** پر کردن گروهی عنوان سئوی خالی از روی قالب. apply=false فقط پیش‌نمایش (بدون نوشتن). نسخه/ممیزی حفظ می‌شود. */
export async function bulkFillSeoTitle(pool: Pool, p: Principal, body: unknown, requestId?: string) {
  need(p); const b = z.object({ entity: z.enum(["products", "articles", "pages"]), apply: z.boolean().default(false) }).strict().parse(body);
  const { value } = await readSeo(pool);
  const tbl = { products: "catalog_products", articles: "content_articles", pages: "content_pages" }[b.entity];
  const make = (t: string) => value.titleTemplate.replace(/%title%/g, t).replace(/%site%|%siteName%/g, value.siteName).replace(/\s*[|\-–]\s*$/, "").trim().slice(0, 160);
  return tx(pool, async (q) => {
    const rows = (await q.query<any>(`SELECT id, title FROM ${tbl} WHERE seo_title = '' ORDER BY id LIMIT 500 ${b.apply ? "FOR UPDATE" : ""}`)).rows;
    const plan = rows.map((r) => ({ id: r.id as string, title: r.title as string, seoTitle: make(r.title) }));
    if (b.apply) {
      for (const x of plan) await q.query(`UPDATE ${tbl} SET seo_title = $2 WHERE id = $1 AND seo_title = ''`, [x.id, x.seoTitle]);
      await audit(q, { actor: p.userId, action: "seo.bulk_fill", entity: b.entity, after: { count: plan.length }, requestId });
    }
    return { entity: b.entity, applied: b.apply, count: plan.length, samples: plan.slice(0, 5) };
  });
}
