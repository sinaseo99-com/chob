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
export const GeneralCfg = z.object({ tagline: z.string().trim().max(120).default("") }).strict();
export const DiscussionCfg = z.object({ commentsEnabled: z.boolean().default(true), maxPerHour: z.number().int().min(1).max(60).default(5) }).strict();
export const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MediaCfg = z.object({ maxUploadKb: z.number().int().min(50).max(2048).default(2048), allowedTypes: z.array(z.enum(MEDIA_TYPES)).min(1).default([...MEDIA_TYPES]) }).strict();
const SCHEMAS = { seo: SeoCfg, appearance: AppearanceCfg, general: GeneralCfg, discussion: DiscussionCfg, media: MediaCfg } as const; type Key = keyof typeof SCHEMAS;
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
    const mid = k === "seo" ? (v as z.infer<typeof SeoCfg>).ogImageMediaId : k === "appearance" ? (v as z.infer<typeof AppearanceCfg>).logoMediaId : null;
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
export type SitemapKind = "home" | "category" | "blog" | "product" | "seller" | "article" | "page";
export interface SitemapEntry { path: string; kind: SitemapKind; lastmod: string | null }
/** زمان تغییر معتبر: مقدار تهی، نامعتبر یا آینده ⇒ null (هرگز زمان درخواست/ساخت جایگزین نمی‌شود). */
export function validLastmod(v: unknown, now = new Date()): string | null {
  if (v === null || v === undefined || v === "") return null;
  const d = v instanceof Date ? v : new Date(String(v).includes("T") || String(v).endsWith("Z") ? String(v) : String(v).replace(" ", "T") + "Z");
  const t = d.getTime(); if (!Number.isFinite(t) || t <= Date.UTC(2000, 0, 1) || t > now.getTime()) return null;
  return d.toISOString();
}
/** canonical تهی یا اشاره‌کننده به همین نشانی ⇒ پذیرفته؛ نشانی دیگر ⇒ ناپذیرفته. */
export function canonicalIsSelf(canonical: unknown, ownPath: string, origin: string): boolean {
  if (canonical === null || canonical === undefined || canonical === "") return true;
  if (typeof canonical !== "string") return false;
  try {
    const u = canonical.startsWith("/") ? new URL(canonical, origin) : new URL(canonical);
    if (u.origin !== new URL(origin).origin) return false;
    const same = (x: string) => { try { return decodeURIComponent(x).normalize("NFC"); } catch { return x; } };
    return same(u.pathname.replace(/\/+$/, "") || "/") === same(ownPath);
  } catch { return false; }
}
/** تنها منبع قواعد پذیرش URL در نقشهٔ سایت: XML و نقشهٔ سایت وب هر دو از همین فهرست ساخته می‌شوند. */
export async function sitemapEntries(pool: Pool, allowIndex: boolean, origin: string): Promise<{ open: boolean; entries: SitemapEntry[] }> {
  const { value } = await readSeo(pool);
  if (!allowIndex || value.indexing === "closed") return { open: false, entries: [] };
  const entries: SitemapEntry[] = [{ path: "/", kind: "home", lastmod: null }, { path: "/category", kind: "category", lastmod: null }, { path: "/blog", kind: "blog", lastmod: null }];
  const now = new Date();
  // محصول: منتشرشده، غیرنمونه، فروشندهٔ فعال، دست‌کم یک تنوع فعال، نامک معتبر، بدون noindex و canonical به نشانی دیگر.
  const prods = (await pool.query<any>("SELECT p.slug, p.extra, p.updated_at, s.id AS sid FROM catalog_products p JOIN sellers_sellers s ON s.id = p.seller_id WHERE p.status = 'published' AND p.is_sample = 0 AND s.status = 'active' AND EXISTS (SELECT 1 FROM catalog_variants v WHERE v.product_id = p.id AND v.status = 'active') ORDER BY p.slug")).rows;
  const sellerIds = new Set<string>();
  for (const r of prods) {
    if (!isSlug(r.slug)) continue;
    let x: Record<string, unknown> = {}; try { x = JSON.parse(r.extra) as Record<string, unknown>; } catch { /* خالی */ }
    if (x.noindex === true || !canonicalIsSelf(x.canonical, PATHS.product(r.slug), origin)) continue;
    sellerIds.add(r.sid);
    if (value.sitemap.products) entries.push({ path: PATHS.product(r.slug), kind: "product", lastmod: validLastmod(r.updated_at, now) });
  }
  // فروشنده: فعال، نامک معتبر و دست‌کم یک محصول پذیرفته‌شده در نقشه
  if (value.sitemap.products) for (const r of (await pool.query<any>("SELECT id, slug FROM sellers_sellers WHERE status = 'active' ORDER BY slug")).rows) if (sellerIds.has(r.id) && isSlug(r.slug)) entries.push({ path: PATHS.seller(r.slug), kind: "seller", lastmod: null });
  // مقاله/صفحه: منتشرشده، noindex و canonical دیگر خارج‌اند
  if (value.sitemap.articles) for (const r of (await pool.query<any>("SELECT slug, canonical, COALESCE(updated_at, published_at) AS lm FROM content_articles WHERE status = 'published' AND noindex = 0 ORDER BY slug")).rows) if (isSlug(r.slug) && canonicalIsSelf(r.canonical, PATHS.article(r.slug), origin)) entries.push({ path: PATHS.article(r.slug), kind: "article", lastmod: validLastmod(r.lm, now) });
  if (value.sitemap.pages) for (const r of (await pool.query<any>("SELECT slug, updated_at AS lm FROM content_pages WHERE status = 'published' AND noindex = 0 ORDER BY slug")).rows) if (isSlug(r.slug)) entries.push({ path: PATHS.page(r.slug), kind: "page", lastmod: validLastmod(r.lm, now) });
  return { open: true, entries };
}
export async function sitemapXml(pool: Pool, allowIndex: boolean, origin: string) {
  const { open, entries } = await sitemapEntries(pool, allowIndex, origin); if (!open) return null;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.map((e) => `<url><loc>${xe(origin + e.path)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`;
}
/** سیاست رسانه (اثر واقعی روی بارگذاری گالری و رسانهٔ مدیر): حداکثر حجم و نوع‌های مجاز. */
export async function mediaPolicy(pool: Pool) { const v = (await readConfig(pool, "media")).value as z.infer<typeof MediaCfg>; return { maxBytes: v.maxUploadKb * 1024, types: new Set<string>(v.allowedTypes), maxKb: v.maxUploadKb }; }
export async function discussionPolicy(pool: Pool) { return (await readConfig(pool, "discussion")).value as z.infer<typeof DiscussionCfg>; }
/** نمای فقط‌خواندنیِ قرارداد پیوندهای یکتا: قابل تغییر نیست تا لینک‌های موجود، canonical و sitemap بی‌صدا خراب نشوند. */
export const permalinkContract = () => ({ editable: false, reason: "تغییر قالب پیوند یکتا بدون نگاشت کامل ریدایرکت پیوندهای قدیمی ممکن نیست؛ تا آن زمان قرارداد ثابت است.", paths: { product: "/p/{slug}", seller: "/s/{slug}", article: "/blog/{slug}", page: "/{slug}" }, slugRule: "حروف/ارقام (فارسی مجاز)، خط‌تیره و زیرخط؛ حداکثر ۱۱۹ نویسه" });
/** پیکربندی عمومیِ بدون راز برای رندر سمت سرور سایت (سئو + ظاهر + نشانی رسانه‌ها). */
export async function publicConfig(pool: Pool) {
  const [seo, appearance, general] = [await readConfig(pool, "seo"), await readConfig(pool, "appearance"), await readConfig(pool, "general")];
  const s = seo.value as z.infer<typeof SeoCfg>, a = appearance.value as z.infer<typeof AppearanceCfg>;
  return { seo: s, appearance: a, general: general.value as z.infer<typeof GeneralCfg>, stored: { seo: seo.stored, appearance: appearance.stored }, ogImageUrl: s.ogImageMediaId ? `/api/files/media/${s.ogImageMediaId}` : null, logoUrl: a.logoMediaId ? `/api/files/media/${a.logoMediaId}` : null };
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

/** نمای مدیریتیِ وضعیت واقعی ماژول‌ها و سئو (فقط‌خواندنی؛ همه از دادهٔ همین سامانه). */
export async function platformOverview(pool: Pool, p: Principal, allowIndex: boolean, origin: string) {
  need(p); const n = async (q: string) => Number((await pool.query<any>(q)).rows[0].n);
  const seo = (await readSeo(pool)).value; const sm = await sitemapEntries(pool, allowIndex, origin);
  const products = await n("SELECT COUNT(*) n FROM catalog_products WHERE status = 'published' AND is_sample = 0"), samples = await n("SELECT COUNT(*) n FROM catalog_products WHERE status = 'published' AND is_sample = 1");
  const convs = await n("SELECT COUNT(*) n FROM msg_conversations"), subs = await n("SELECT COUNT(*) n FROM sub_subscriptions WHERE status = 'active'"), jobs = await n("SELECT COUNT(*) n FROM imp_jobs WHERE status = 'applied'");
  const redirects = await n("SELECT COUNT(*) n FROM seo_redirects"), cfgs = await n("SELECT COUNT(*) n FROM site_config");
  return {
    modules: [
      { key: "catalog", title: "کاتالوگ و موجودی", state: "active", detail: `${products} محصول واقعی منتشرشده؛ ${samples} نمونه (خارج از ایندکس)` },
      { key: "messages", title: "پیام مشتری و فروشنده", state: "active", detail: `${convs} گفتگو؛ بدون پیامک/اعلان بیرونی` },
      { key: "import-export", title: "درون‌ریزی/برون‌بری قیمت و موجودی", state: "active", detail: `${jobs} درون‌ریزی اعمال‌شده` },
      { key: "subscriptions", title: "اشتراک فروشندگان", state: "sandbox", detail: `${subs} اشتراک آزمایشی فعال؛ فروش واقعی خاموش و بدون پرداخت واقعی` },
      { key: "seo", title: "سئو و ایندکس", state: allowIndex && seo.indexing !== "closed" ? "open" : "closed", detail: allowIndex ? (seo.indexing === "closed" ? "از پنل بسته شده" : "محیط اجازهٔ ایندکس می‌دهد") : "محیط آزمایشی/دمو: ایندکس همیشه بسته" },
      { key: "site-settings", title: "تنظیمات سایت", state: "active", detail: `${cfgs} سند تنظیم ذخیره‌شده` },
    ],
    seo: { allowIndex, indexing: seo.indexing, sitemapOpen: sm.open, sitemapUrls: sm.entries.length, sitemapKinds: Object.fromEntries(["product", "seller", "article", "page"].map((k) => [k, sm.entries.filter((e) => e.kind === k).length])), redirects, disallowPaths: seo.disallowPaths.length },
  };
}
