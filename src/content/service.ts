/**
 * محتوا، سئو، رسانه، پیام‌های تماس و گزارش (ADR-033). همه سروری، نسخه‌دار (expectedVersion) و ممیزی‌شده.
 * بلوک‌های صفحه فقط متن/داده‌اند (بدون HTML خام) تا XSS ذخیره‌شده ممکن نباشد.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isDuplicateKey, parseJson, tx, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Deps, type Principal } from "../iam/service.js";
import { mediaPolicy, discussionPolicy } from "../platform/siteconfig.js";
import { makeStore } from "../storage/adapter.js";
import { recordRevision } from "./revisions.js";
import { normalizeSlug, parseSlug, SLUG_RE, SLUG_MIN, SLUG_MAX } from "./slug.js";

const SLUG = z.string().max(300).transform((v) => normalizeSlug(v)).pipe(z.string().min(SLUG_MIN).max(SLUG_MAX).regex(SLUG_RE, "نامک نامعتبر است"));
/** نامک پارامتر مسیر عمومی: نامعتبر ⇒ ۴۰۴ (نه اجرای پرس‌وجو) */
export const slugParam = (v: string) => { const s = parseSlug(v); if (!s) throw new HttpError(404, "not_found", "پیدا نشد."); return s; };
const ID = (v: string) => { const x = z.string().uuid().safeParse(v); if (!x.success) throw new HttpError(404, "not_found", "پیدا نشد."); return x.data; };
const needAdmin = (p: Principal) => { if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); return p; };
const SAFE_HREF = z.string().trim().min(1).max(500).refine((h) => /^\/(?!\/)/.test(h) || /^https:\/\/[^\s]+$/.test(h), "پیوند باید مسیر داخلی یا https باشد");
const dup = (e: unknown, msg: string): never => { if (isDuplicateKey(e)) throw new HttpError(409, "duplicate", msg); throw e; };
const when = z.string().datetime({ offset: true }).transform((s) => new Date(s));
const sqlDate = (d: Date) => d.toISOString().replace("T", " ").replace("Z", "");

// ───── نویسندگان ─────
export const AuthorIn = z.object({ slug: SLUG, name: z.string().trim().min(2).max(120), bio: z.string().trim().max(1000).default(""), status: z.enum(["active", "hidden"]).default("active") }).strict();
export async function createAuthor(pool: Pool, p: Principal, body: unknown, requestId?: string) {
  needAdmin(p); const b = AuthorIn.parse(body); const id = randomUUID();
  try { await tx(pool, async (q) => { await q.query("INSERT INTO content_authors(id, slug, name, bio, status) VALUES ($1,$2,$3,$4,$5)", [id, b.slug, b.name, b.bio, b.status]); await audit(q, { actor: p.userId, action: "author.created", entity: "author", entityId: id, after: b, requestId }); }); } catch (e) { dup(e, "این نامک قبلاً استفاده شده است."); }
  return { id, ...b };
}
export async function listAuthors(pool: Pool, admin: boolean) {
  const r = await pool.query<any>(`SELECT id, slug, name, bio, status FROM content_authors ${admin ? "" : "WHERE status = 'active'"} ORDER BY name, id`);
  return r.rows;
}

// ───── مقاله ─────
const Seo = { seoTitle: z.string().trim().max(160).default(""), seoDescription: z.string().trim().max(320).default(""), noindex: z.boolean().default(false), canonical: SAFE_HREF.nullable().default(null) };
export const ArticleIn = z.object({
  slug: SLUG, title: z.string().trim().min(2).max(200), excerpt: z.string().trim().max(500).default(""), body: z.string().max(200_000).default(""),
  authorId: z.string().uuid().nullable().default(null), category: z.string().trim().regex(/^[a-z0-9-]{1,60}$/).default("general"),
  status: z.enum(["draft", "scheduled", "published", "archived"]).default("draft"), publishAt: when.nullable().default(null), coverMediaId: z.string().uuid().nullable().default(null), ...Seo,
}).strict().refine((b) => b.status !== "scheduled" || (b.publishAt && b.publishAt.getTime() > Date.now() - 60_000), { message: "برای زمان‌بندی، تاریخ انتشار لازم است", path: ["publishAt"] });
export const ArticlePatch = z.object({ expectedVersion: z.number().int().positive(), data: ArticleIn }).strict();
const artDto = (r: any) => ({ id: r.id, slug: r.slug, title: r.title, excerpt: r.excerpt, body: r.body, authorId: r.author_id, authorName: r.author_name ?? null, category: r.category, status: r.status, publishAt: r.publish_at, publishedAt: r.published_at, seoTitle: r.seo_title, seoDescription: r.seo_description, noindex: !!r.noindex, canonical: r.canonical, coverMediaId: r.cover_media_id, version: Number(r.version), updatedAt: r.updated_at });
async function checkRefs(q: Queryable, b: { authorId: string | null; coverMediaId: string | null }) {
  if (b.authorId && !(await q.query("SELECT 1 FROM content_authors WHERE id = $1", [b.authorId])).rows[0]) throw new HttpError(422, "author_missing", "نویسنده پیدا نشد.");
  if (b.coverMediaId && !(await q.query("SELECT 1 FROM media_files WHERE id = $1", [b.coverMediaId])).rows[0]) throw new HttpError(422, "media_missing", "تصویر پیدا نشد.");
}
const pubCols = (b: z.infer<typeof ArticleIn>) => [b.status === "published" ? sqlDate(new Date()) : null, b.publishAt ? sqlDate(b.publishAt) : null];
export async function createArticle(pool: Pool, p: Principal, body: unknown, requestId?: string) {
  needAdmin(p); const b = ArticleIn.parse(body); const id = randomUUID(); const [pubd, pubAt] = pubCols(b);
  try {
    await tx(pool, async (q) => {
      await checkRefs(q, b);
      await q.query("INSERT INTO content_articles(id, slug, title, excerpt, body, author_id, category, status, publish_at, published_at, seo_title, seo_description, noindex, canonical, cover_media_id, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)",
        [id, b.slug, b.title, b.excerpt, b.body, b.authorId, b.category, b.status, pubAt, pubd, b.seoTitle, b.seoDescription, b.noindex ? 1 : 0, b.canonical, b.coverMediaId, p.userId]);
      await recordRevision(q, "article", id, p.userId);
      await audit(q, { actor: p.userId, action: "article.created", entity: "article", entityId: id, after: { slug: b.slug, status: b.status }, requestId });
    });
  } catch (e) { if (e instanceof HttpError) throw e; dup(e, "این نامک قبلاً استفاده شده است."); }
  return getArticleAdmin(pool, p, id);
}
export async function updateArticle(pool: Pool, p: Principal, id: string, body: unknown, requestId?: string) {
  needAdmin(p); ID(id); const { expectedVersion, data: b } = ArticlePatch.parse(body);
  try {
    await tx(pool, async (q) => {
      const cur = (await q.query<any>("SELECT * FROM content_articles WHERE id = $1 FOR UPDATE", [id])).rows[0]; if (!cur) throw new HttpError(404, "not_found", "مقاله پیدا نشد.");
      if (Number(cur.version) !== expectedVersion) throw new HttpError(409, "version_conflict", "این مقاله در این فاصله تغییر کرده است؛ صفحه را تازه کن.", { currentVersion: Number(cur.version) });
      await checkRefs(q, b);
      const pubd = b.status === "published" ? (cur.published_at ?? sqlDate(new Date())) : cur.published_at;
      await q.query("UPDATE content_articles SET slug=$2, title=$3, excerpt=$4, body=$5, author_id=$6, category=$7, status=$8, publish_at=$9, published_at=$10, seo_title=$11, seo_description=$12, noindex=$13, canonical=$14, cover_media_id=$15, version=version+1 WHERE id=$1",
        [id, b.slug, b.title, b.excerpt, b.body, b.authorId, b.category, b.status, b.publishAt ? sqlDate(b.publishAt) : null, pubd, b.seoTitle, b.seoDescription, b.noindex ? 1 : 0, b.canonical, b.coverMediaId]);
      if (cur.slug !== b.slug && b.status === "published") await q.query("INSERT IGNORE INTO seo_redirects(id, from_path, to_path, status_code, created_by) VALUES ($1,$2,$3,301,$4)", [randomUUID(), `/blog/${cur.slug}`, `/blog/${b.slug}`, p.userId]);
      await recordRevision(q, "article", id, p.userId);
      await audit(q, { actor: p.userId, action: "article.updated", entity: "article", entityId: id, before: { slug: cur.slug, status: cur.status, version: cur.version }, after: { slug: b.slug, status: b.status }, requestId });
    });
  } catch (e) { if (e instanceof HttpError) throw e; dup(e, "این نامک قبلاً استفاده شده است."); }
  return getArticleAdmin(pool, p, id);
}
export async function getArticleAdmin(pool: Pool, p: Principal, id: string) {
  needAdmin(p); const r = (await pool.query<any>("SELECT a.*, u.name AS author_name FROM content_articles a LEFT JOIN content_authors u ON u.id = a.author_id WHERE a.id = $1", [ID(id)])).rows[0];
  if (!r) throw new HttpError(404, "not_found", "مقاله پیدا نشد."); return artDto(r);
}
export async function listArticlesAdmin(pool: Pool, p: Principal) {
  needAdmin(p); return (await pool.query<any>("SELECT a.*, u.name AS author_name FROM content_articles a LEFT JOIN content_authors u ON u.id = a.author_id ORDER BY a.updated_at DESC, a.id LIMIT 500")).rows.map(artDto);
}
/** مقالات زمان‌بندی‌شدهٔ سررسیده را منتشر می‌کند؛ تکرارپذیر و ایمن در برابر اجرای هم‌زمان (به‌روزرسانی شرطی). */
export async function publishDue(pool: Pool) {
  let n = 0;
  for (const t of ["content_articles", "content_pages"] as const) {
    const r = await pool.query(`UPDATE ${t} SET status = 'published', ${t === "content_articles" ? "published_at = CURRENT_TIMESTAMP(6)," : ""} version = version + 1 WHERE status = 'scheduled' AND publish_at <= CURRENT_TIMESTAMP(6)`);
    n += r.rowCount;
  }
  return { published: n };
}
/** خواندن عمومی هم موعدرسیده‌ها را منتشر می‌کند (حداکثر هر ۳۰ ثانیه در هر فرایند)؛ تأخیر cron روزانه زمان‌بندی انتشار را نمی‌شکند. */
let lastDue = 0;
export const resetLazyDue = () => { lastDue = 0; };
export async function publishDueLazy(pool: Pool) { const now = Date.now(); if (now - lastDue < 30_000) return; lastDue = now; try { await publishDue(pool); } catch { lastDue = 0; } }
const PUBLIC_ART = "a.status = 'published'";
export async function listArticlesPublic(pool: Pool, category?: string) { await publishDueLazy(pool);
  const r = await pool.query<any>(`SELECT a.id, a.slug, a.title, a.excerpt, a.category, a.published_at, a.cover_media_id, u.name AS author_name FROM content_articles a LEFT JOIN content_authors u ON u.id = a.author_id WHERE ${PUBLIC_ART} ${category ? "AND a.category = $1" : ""} ORDER BY a.published_at DESC, a.id LIMIT 200`, category ? [category] : []);
  return r.rows.map((a) => ({ id: a.id, slug: a.slug, title: a.title, excerpt: a.excerpt, category: a.category, publishedAt: a.published_at, coverUrl: a.cover_media_id ? `/api/files/media/${a.cover_media_id}` : null, authorName: a.author_name }));
}
export async function getArticlePublic(pool: Pool, slug: string) { await publishDueLazy(pool);
  const r = (await pool.query<any>(`SELECT a.*, u.name AS author_name FROM content_articles a LEFT JOIN content_authors u ON u.id = a.author_id WHERE ${PUBLIC_ART} AND a.slug = $1`, [slug])).rows[0];
  if (!r) throw new HttpError(404, "not_found", "مقاله پیدا نشد.");
  const d = artDto(r); return { ...d, coverUrl: d.coverMediaId ? `/api/files/media/${d.coverMediaId}` : null, id: d.id, version: undefined };
}

// ───── صفحه با بلوک ─────
const Blk = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hero"), title: z.string().trim().min(1).max(160), subtitle: z.string().trim().max(300).default(""), mediaId: z.string().uuid().nullable().default(null), ctaLabel: z.string().trim().max(60).optional(), ctaHref: SAFE_HREF.optional() }).strict(),
  z.object({ type: z.literal("text"), heading: z.string().trim().max(160).default(""), body: z.string().trim().min(1).max(20_000) }).strict(),
  z.object({ type: z.literal("image"), mediaId: z.string().uuid(), alt: z.string().trim().max(200).default("") }).strict(),
  z.object({ type: z.literal("products"), title: z.string().trim().max(120).default(""), productSlugs: z.array(z.string().trim().min(1).max(120)).min(1).max(12) }).strict(),
  z.object({ type: z.literal("cta"), label: z.string().trim().min(1).max(60), href: SAFE_HREF, text: z.string().trim().max(300).default("") }).strict(),
  z.object({ type: z.literal("faq"), items: z.array(z.object({ q: z.string().trim().min(1).max(200), a: z.string().trim().min(1).max(2000) }).strict()).min(1).max(30) }).strict(),
]);
export const PageIn = z.object({ slug: SLUG, title: z.string().trim().min(2).max(200), blocks: z.array(Blk).max(60), status: z.enum(["draft", "scheduled", "published", "archived"]).default("draft"), publishAt: when.nullable().default(null), seoTitle: z.string().trim().max(160).default(""), seoDescription: z.string().trim().max(320).default(""), noindex: z.boolean().default(false) }).strict()
  .refine((b) => b.status !== "scheduled" || b.publishAt, { message: "برای زمان‌بندی، تاریخ انتشار لازم است", path: ["publishAt"] });
export const PagePatch = z.object({ expectedVersion: z.number().int().positive(), data: PageIn }).strict();
const pageDto = (r: any) => ({ id: r.id, slug: r.slug, title: r.title, blocks: parseJson<unknown[]>(r.blocks), status: r.status, publishAt: r.publish_at, seoTitle: r.seo_title, seoDescription: r.seo_description, noindex: !!r.noindex, version: Number(r.version) });
const RESERVED = new Set(["admin", "panel", "account", "api", "cart", "checkout", "order", "sell", "blog", "login", "products", "shop"]);
export async function createPage(pool: Pool, p: Principal, body: unknown, requestId?: string) {
  needAdmin(p); const b = PageIn.parse(body); if (RESERVED.has(b.slug)) throw new HttpError(422, "slug_reserved", "این نامک رزرو است.");
  const id = randomUUID();
  try { await tx(pool, async (q) => { await q.query("INSERT INTO content_pages(id, slug, title, blocks, status, publish_at, seo_title, seo_description, noindex, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)", [id, b.slug, b.title, JSON.stringify(b.blocks), b.status, b.publishAt ? sqlDate(b.publishAt) : null, b.seoTitle, b.seoDescription, b.noindex ? 1 : 0, p.userId]); await recordRevision(q, "page", id, p.userId); await audit(q, { actor: p.userId, action: "page.created", entity: "page", entityId: id, after: { slug: b.slug, status: b.status }, requestId }); }); } catch (e) { dup(e, "این نامک قبلاً استفاده شده است."); }
  return getPageAdmin(pool, p, id);
}
export async function updatePage(pool: Pool, p: Principal, id: string, body: unknown, requestId?: string) {
  needAdmin(p); ID(id); const { expectedVersion, data: b } = PagePatch.parse(body); if (RESERVED.has(b.slug)) throw new HttpError(422, "slug_reserved", "این نامک رزرو است.");
  try {
    await tx(pool, async (q) => {
      const cur = (await q.query<any>("SELECT * FROM content_pages WHERE id = $1 FOR UPDATE", [id])).rows[0]; if (!cur) throw new HttpError(404, "not_found", "صفحه پیدا نشد.");
      if (Number(cur.version) !== expectedVersion) throw new HttpError(409, "version_conflict", "این صفحه در این فاصله تغییر کرده است؛ صفحه را تازه کن.", { currentVersion: Number(cur.version) });
      await q.query("UPDATE content_pages SET slug=$2, title=$3, blocks=$4, status=$5, publish_at=$6, seo_title=$7, seo_description=$8, noindex=$9, version=version+1 WHERE id=$1", [id, b.slug, b.title, JSON.stringify(b.blocks), b.status, b.publishAt ? sqlDate(b.publishAt) : null, b.seoTitle, b.seoDescription, b.noindex ? 1 : 0]);
      await recordRevision(q, "page", id, p.userId);
      await audit(q, { actor: p.userId, action: "page.updated", entity: "page", entityId: id, before: { slug: cur.slug, status: cur.status, version: cur.version }, after: { slug: b.slug, status: b.status }, requestId });
    });
  } catch (e) { if (e instanceof HttpError) throw e; dup(e, "این نامک قبلاً استفاده شده است."); }
  return getPageAdmin(pool, p, id);
}
export async function getPageAdmin(pool: Pool, p: Principal, id: string) { needAdmin(p); const r = (await pool.query<any>("SELECT * FROM content_pages WHERE id = $1", [ID(id)])).rows[0]; if (!r) throw new HttpError(404, "not_found", "صفحه پیدا نشد."); return pageDto(r); }
export async function listPagesAdmin(pool: Pool, p: Principal) { needAdmin(p); return (await pool.query<any>("SELECT * FROM content_pages ORDER BY updated_at DESC, id LIMIT 500")).rows.map(pageDto); }
export async function getPagePublic(pool: Pool, slug: string) { await publishDueLazy(pool);
  const r = (await pool.query<any>("SELECT * FROM content_pages WHERE slug = $1 AND status = 'published'", [slug])).rows[0]; if (!r) throw new HttpError(404, "not_found", "صفحه پیدا نشد.");
  const d = pageDto(r); return { slug: d.slug, title: d.title, blocks: d.blocks, seoTitle: d.seoTitle, seoDescription: d.seoDescription, noindex: d.noindex };
}

// ───── نظرات ─────
export const CommentIn = z.object({ body: z.string().trim().min(3).max(1000) }).strict();
export async function postComment(pool: Pool, p: Principal, slug: string, body: unknown) {
  const b = CommentIn.parse(body); const id = randomUUID(); const pol = await discussionPolicy(pool);
  if (!pol.commentsEnabled) throw new HttpError(403, "comments_closed", "ثبت دیدگاه فعلاً بسته است.");
  return tx(pool, async (q) => {
    const a = (await q.query<any>("SELECT id FROM content_articles WHERE slug = $1 AND status = 'published'", [slug])).rows[0]; if (!a) throw new HttpError(404, "not_found", "مقاله پیدا نشد.");
    const n = (await q.query<any>("SELECT COUNT(*) AS n FROM content_comments WHERE user_id = $1 AND created_at > (CURRENT_TIMESTAMP(6) - INTERVAL 1 HOUR)", [p.userId])).rows[0];
    if (Number(n.n) >= pol.maxPerHour) throw new HttpError(429, "too_many", "تعداد نظرهای اخیر زیاد است؛ کمی بعد دوباره تلاش کن.");
    await q.query("INSERT INTO content_comments(id, article_id, user_id, author_name, body) VALUES ($1,$2,$3,$4,$5)", [id, a.id, p.userId, p.name || "کاربر", b.body]);
    return { id, status: "pending" };
  });
}
export async function listCommentsPublic(pool: Pool, slug: string) {
  return (await pool.query<any>("SELECT c.id, c.author_name, c.body, c.created_at FROM content_comments c JOIN content_articles a ON a.id = c.article_id WHERE a.slug = $1 AND a.status = 'published' AND c.status = 'approved' ORDER BY c.created_at, c.id LIMIT 200", [slug])).rows.map((c) => ({ id: c.id, authorName: c.author_name, body: c.body, createdAt: c.created_at }));
}
export async function listCommentsAdmin(pool: Pool, p: Principal, status?: string) {
  needAdmin(p); const s = z.enum(["pending", "approved", "rejected"]).optional().parse(status);
  return (await pool.query<any>(`SELECT c.id, c.author_name, c.body, c.status, c.created_at, a.slug AS article_slug FROM content_comments c JOIN content_articles a ON a.id = c.article_id ${s ? "WHERE c.status = $1" : ""} ORDER BY c.created_at DESC, c.id LIMIT 300`, s ? [s] : [])).rows;
}
export async function moderateComment(pool: Pool, p: Principal, id: string, body: unknown, requestId?: string) {
  needAdmin(p); const b = z.object({ status: z.enum(["approved", "rejected"]) }).strict().parse(body);
  return tx(pool, async (q) => {
    const c = (await q.query<any>("SELECT status FROM content_comments WHERE id = $1 FOR UPDATE", [ID(id)])).rows[0]; if (!c) throw new HttpError(404, "not_found", "نظر پیدا نشد.");
    await q.query("UPDATE content_comments SET status=$2, moderated_by=$3, moderated_at=CURRENT_TIMESTAMP(6) WHERE id=$1", [id, b.status, p.userId]);
    await audit(q, { actor: p.userId, action: "comment.moderated", entity: "comment", entityId: id, before: { status: c.status }, after: { status: b.status }, requestId }); return { id, status: b.status };
  });
}

// ───── منو و فوتر ─────
export type MenuItem = { label: string; href: string; children?: MenuItem[] };
const Item: z.ZodType<MenuItem> = z.lazy(() => z.object({ label: z.string().trim().min(1).max(80), href: SAFE_HREF, children: z.array(Item).max(20).optional() }).strict());
const depthOk = (items: MenuItem[], d = 1): boolean => d <= 3 && items.every((i) => !i.children || depthOk(i.children, d + 1));
const countAll = (items: MenuItem[]): number => items.reduce((n, i) => n + 1 + countAll(i.children ?? []), 0);
export const MenuIn = z.object({ expectedVersion: z.number().int().min(0), items: z.array(Item).max(30) }).strict().refine((b) => depthOk(b.items) && countAll(b.items) <= 120, { message: "عمق حداکثر ۳ و مجموع آیتم‌ها حداکثر ۱۲۰", path: ["items"] });
const LOC = z.enum(["header", "mega", "mobile", "footer"]);
export async function getMenu(pool: Pool, location: string) {
  const l = LOC.safeParse(location); if (!l.success) throw new HttpError(404, "not_found", "منو پیدا نشد.");
  const r = (await pool.query<any>("SELECT items, version FROM content_menus WHERE location = $1", [l.data])).rows[0];
  return { location: l.data, items: r ? parseJson<MenuItem[]>(r.items) : [], version: r ? Number(r.version) : 0 };
}
export async function setMenu(pool: Pool, p: Principal, location: string, body: unknown, requestId?: string) {
  needAdmin(p); const l = LOC.safeParse(location); if (!l.success) throw new HttpError(404, "not_found", "منو پیدا نشد."); const b = MenuIn.parse(body);
  return tx(pool, async (q) => {
    const cur = (await q.query<any>("SELECT version FROM content_menus WHERE location = $1 FOR UPDATE", [l.data])).rows[0];
    const v = cur ? Number(cur.version) : 0; if (v !== b.expectedVersion) throw new HttpError(409, "version_conflict", "منو در این فاصله تغییر کرده است؛ صفحه را تازه کن.", { currentVersion: v });
    if (cur) await q.query("UPDATE content_menus SET items=$2, version=version+1, updated_by=$3 WHERE location=$1", [l.data, JSON.stringify(b.items), p.userId]);
    else await q.query("INSERT INTO content_menus(location, items, version, updated_by) VALUES ($1,$2,1,$3)", [l.data, JSON.stringify(b.items), p.userId]);
    await audit(q, { actor: p.userId, action: "menu.updated", entity: "menu", entityId: l.data, after: { count: countAll(b.items) }, requestId }); return { location: l.data, items: b.items, version: v + 1 };
  });
}

// ───── ریدایرکت و پایش ۴۰۴ ─────
const PATH = z.string().trim().min(1).max(300).regex(/^\/[^\s?#]*$/, "مسیر باید با / شروع شود و بدون پرس‌وجو باشد").transform((v) => v.normalize("NFC"));
const norm = (s: string) => (s.length > 1 ? s.replace(/\/+$/, "") : s);
export const RedirectIn = z.object({ from: PATH, to: SAFE_HREF, status: z.union([z.literal(301), z.literal(302), z.literal(307), z.literal(308)]).default(301) }).strict();
export async function createRedirect(pool: Pool, p: Principal, body: unknown, requestId?: string) {
  needAdmin(p); const b = RedirectIn.parse(body); const from = norm(b.from); const to = b.to.startsWith("/") ? norm(b.to) : b.to;
  if (from === to) throw new HttpError(422, "redirect_self", "مبدأ و مقصد یکی است.");
  const id = randomUUID();
  await tx(pool, async (q) => {
    // تشخیص حلقه: از مقصد زنجیره را دنبال کن؛ اگر به مبدأ برگشت رد کن
    const rows = (await q.query<any>("SELECT from_path, to_path FROM seo_redirects WHERE active = 1")).rows; const m = new Map<string, string>(rows.map((r) => [r.from_path as string, r.to_path as string])); m.set(from, to);
    let cur = to; for (let i = 0; i < 20; i++) { if (cur === from) throw new HttpError(409, "redirect_loop", "این ریدایرکت حلقه می‌سازد."); const nx = m.get(cur); if (!nx) break; cur = nx; }
    try { await q.query("INSERT INTO seo_redirects(id, from_path, to_path, status_code, created_by) VALUES ($1,$2,$3,$4,$5)", [id, from, to, b.status, p.userId]); } catch (e) { dup(e, "برای این مسیر ریدایرکت وجود دارد."); }
    await q.query("UPDATE seo_404 SET status = 'redirected' WHERE path = $1", [from]);
    await audit(q, { actor: p.userId, action: "redirect.created", entity: "redirect", entityId: id, after: { from, to, status: b.status }, requestId });
  });
  return { id, from, to, status: b.status };
}
export async function listRedirects(pool: Pool, p: Principal) { needAdmin(p); return (await pool.query<any>("SELECT id, from_path AS `from`, to_path AS `to`, status_code AS status, active, hits FROM seo_redirects ORDER BY created_at DESC, id LIMIT 500")).rows.map((r) => ({ ...r, active: !!r.active, hits: Number(r.hits) })); }
export async function setRedirectActive(pool: Pool, p: Principal, id: string, body: unknown, requestId?: string) {
  needAdmin(p); const b = z.object({ active: z.boolean() }).strict().parse(body);
  return tx(pool, async (q) => {
    const r = (await q.query<any>("SELECT from_path, to_path FROM seo_redirects WHERE id = $1 FOR UPDATE", [ID(id)])).rows[0]; if (!r) throw new HttpError(404, "not_found", "پیدا نشد.");
    if (b.active) { const rows = (await q.query<any>("SELECT from_path, to_path FROM seo_redirects WHERE active = 1")).rows; const m = new Map<string, string>(rows.map((x) => [x.from_path as string, x.to_path as string])); m.set(r.from_path, r.to_path); let cur = r.to_path as string; for (let i = 0; i < 20; i++) { if (cur === r.from_path) throw new HttpError(409, "redirect_loop", "فعال‌کردن حلقه می‌سازد."); const nx = m.get(cur); if (!nx) break; cur = nx; } }
    await q.query("UPDATE seo_redirects SET active = $2 WHERE id = $1", [id, b.active ? 1 : 0]); await audit(q, { actor: p.userId, action: "redirect.active", entity: "redirect", entityId: id, after: b, requestId }); return { id, active: b.active };
  });
}
export async function resolveRedirect(pool: Pool, path: string) {
  const p = PATH.safeParse(path); if (!p.success) return null; const f = norm(p.data);
  const r = (await pool.query<any>("SELECT id, to_path, status_code FROM seo_redirects WHERE from_path = $1 AND active = 1", [f])).rows[0]; if (!r) return null;
  await pool.query("UPDATE seo_redirects SET hits = hits + 1 WHERE id = $1", [r.id]); return { to: r.to_path as string, status: Number(r.status_code) };
}
/** بیکن ۴۰۴ عمومی: فقط مسیر (بدون پرس‌وجو) و با سقف تعداد مسیرهای ثبت‌شده تا جدول با مسیرهای ساختگی پر نشود. */
export async function record404(pool: Pool, body: unknown) {
  const b = z.object({ path: PATH }).strict().parse(body); const path = norm(b.path);
  if (/^\/(api|_next|admin|panel)(\/|$)/.test(path)) return { recorded: false };
  const total = Number(((await pool.query<any>("SELECT COUNT(*) AS n FROM seo_404")).rows[0]).n);
  const ex = (await pool.query("SELECT 1 FROM seo_404 WHERE path = $1", [path])).rows[0];
  if (!ex && total >= 5000) return { recorded: false };
  await pool.query("INSERT INTO seo_404(path) VALUES ($1) ON DUPLICATE KEY UPDATE hits = hits + 1, last_seen = CURRENT_TIMESTAMP(6)", [path]); return { recorded: true };
}
export async function list404(pool: Pool, p: Principal) { needAdmin(p); return (await pool.query<any>("SELECT path, hits, status, first_seen, last_seen FROM seo_404 ORDER BY (status = 'open') DESC, hits DESC, path LIMIT 300")).rows.map((r) => ({ ...r, hits: Number(r.hits) })); }
export async function set404Status(pool: Pool, p: Principal, body: unknown, requestId?: string) {
  needAdmin(p); const b = z.object({ path: PATH, status: z.enum(["open", "ignored"]) }).strict().parse(body);
  const r = await pool.query("UPDATE seo_404 SET status = $2 WHERE path = $1", [b.path, b.status]); if (!r.rowCount) throw new HttpError(404, "not_found", "پیدا نشد.");
  await audit(pool, { actor: p.userId, action: "seo404.status", entity: "seo_404", entityId: b.path, after: b, requestId }); return { ok: true };
}
/** دادهٔ نقشهٔ سایت: فقط محتوای منتشرشده و ایندکس‌پذیر. */
export async function sitemapData(pool: Pool) { await publishDueLazy(pool);
  const a = (await pool.query<any>("SELECT slug, COALESCE(updated_at, published_at) AS lastmod FROM content_articles WHERE status = 'published' AND noindex = 0 ORDER BY slug")).rows;
  const pg = (await pool.query<any>("SELECT slug, updated_at AS lastmod FROM content_pages WHERE status = 'published' AND noindex = 0 ORDER BY slug")).rows;
  return { urls: [...a.map((r) => ({ path: `/blog/${r.slug}`, lastmod: r.lastmod })), ...pg.map((r) => ({ path: `/${r.slug}`, lastmod: r.lastmod }))] };
}

// ───── رسانه ─────
export function sniff(b: Buffer): { mime: string; ext: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}
export const MediaIn = z.object({ contentBase64: z.string().min(8).max(2_800_000), alt: z.string().trim().max(200).default(""), name: z.string().trim().max(160).default("") }).strict();
export async function uploadMedia(d: Deps, p: Principal, body: unknown, requestId?: string) {
  needAdmin(p); const b = MediaIn.parse(body); const buf = Buffer.from(b.contentBase64, "base64");
  const pol = await mediaPolicy(d.pool);
  if (buf.length < 8 || buf.length > pol.maxBytes) throw new HttpError(413, "file_too_large", `حجم تصویر باید حداکثر ${pol.maxKb} کیلوبایت باشد.`);
  const k = sniff(buf); if (!k || !pol.types.has(k.mime)) throw new HttpError(415, "file_type_invalid", "نوع این تصویر مجاز نیست (طبق تنظیمات رسانه).");
  const id = randomUUID(); const key = `media-${id}.${k.ext}`; await makeStore(d.cfg).put("public", key, buf, k.mime);
  await tx(d.pool, async (q) => { await q.query("INSERT INTO media_files(id, storage_key, mime, size_bytes, alt, original_name, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)", [id, key, k.mime, buf.length, b.alt, b.name.replace(/[^\p{L}\p{N}._ -]/gu, "").slice(0, 160), p.userId]); await audit(q, { actor: p.userId, action: "media.uploaded", entity: "media", entityId: id, after: { mime: k.mime, size: buf.length }, requestId }); });
  return { id, url: `/api/files/media/${id}`, mime: k.mime, size: buf.length, alt: b.alt };
}
export async function listMedia(pool: Pool, p: Principal) { needAdmin(p); return (await pool.query<any>("SELECT id, mime, size_bytes, alt, original_name, created_at FROM media_files ORDER BY created_at DESC, id LIMIT 300")).rows.map((r) => ({ id: r.id, url: `/api/files/media/${r.id}`, mime: r.mime, size: Number(r.size_bytes), alt: r.alt, name: r.original_name, createdAt: r.created_at })); }
export async function updateMediaAlt(pool: Pool, p: Principal, id: string, body: unknown) { needAdmin(p); const b = z.object({ alt: z.string().trim().max(200) }).strict().parse(body); const r = await pool.query("UPDATE media_files SET alt = $2 WHERE id = $1", [ID(id), b.alt]); if (!r.rowCount) throw new HttpError(404, "not_found", "پیدا نشد."); return { id, alt: b.alt }; }
export async function readMedia(d: Deps, id: string) {
  const r = (await d.pool.query<any>("SELECT storage_key, mime FROM media_files WHERE id = $1", [ID(id)])).rows[0]; if (!r) throw new HttpError(404, "not_found", "پیدا نشد.");
  return { mime: r.mime as string, data: await makeStore(d.cfg).get("public", r.storage_key) };
}

// ───── پیام‌های تماس ─────
export const ContactIn = z.object({ name: z.string().trim().min(2).max(100), mobile: z.string().regex(/^09\d{9}$/, "شمارهٔ موبایل نامعتبر است"), subject: z.string().trim().min(3).max(150), body: z.string().trim().min(5).max(2000) }).strict();
export async function sendContact(pool: Pool, p: Principal | null, body: unknown) {
  const b = ContactIn.parse(body); const id = randomUUID();
  return tx(pool, async (q) => {
    const n = (await q.query<any>("SELECT COUNT(*) AS n FROM contact_messages WHERE mobile = $1 AND created_at > (CURRENT_TIMESTAMP(6) - INTERVAL 1 HOUR)", [b.mobile])).rows[0];
    if (Number(n.n) >= 3) throw new HttpError(429, "too_many", "پیام‌های اخیر شما ثبت شده است؛ کمی بعد دوباره تلاش کنید.");
    await q.query("INSERT INTO contact_messages(id, user_id, name, mobile, subject, body) VALUES ($1,$2,$3,$4,$5,$6)", [id, p?.userId ?? null, b.name, b.mobile, b.subject, b.body]); return { id, status: "new" };
  });
}
export async function listContacts(pool: Pool, p: Principal, status?: string) {
  needAdmin(p); const s = z.enum(["new", "read", "answered", "spam"]).optional().parse(status);
  return (await pool.query<any>(`SELECT id, name, mobile, subject, body, status, note, created_at FROM contact_messages ${s ? "WHERE status = $1" : ""} ORDER BY created_at DESC, id LIMIT 300`, s ? [s] : [])).rows;
}
export async function handleContact(pool: Pool, p: Principal, id: string, body: unknown, requestId?: string) {
  needAdmin(p); const b = z.object({ status: z.enum(["read", "answered", "spam"]), note: z.string().trim().max(500).optional() }).strict().parse(body);
  return tx(pool, async (q) => {
    const c = (await q.query<any>("SELECT status FROM contact_messages WHERE id = $1 FOR UPDATE", [ID(id)])).rows[0]; if (!c) throw new HttpError(404, "not_found", "پیام پیدا نشد.");
    await q.query("UPDATE contact_messages SET status=$2, note=COALESCE($3, note), handled_by=$4, handled_at=CURRENT_TIMESTAMP(6) WHERE id=$1", [id, b.status, b.note ?? null, p.userId]);
    await audit(q, { actor: p.userId, action: "contact.handled", entity: "contact", entityId: id, before: { status: c.status }, after: { status: b.status }, requestId }); return { id, status: b.status };
  });
}

// ───── گزارش فروش (BigInt ریال؛ فروشنده فقط سهم خودش) ─────
export const ReportQ = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), sellerId: z.string().uuid().optional() }).strict()
  .refine((q) => q.from <= q.to, { message: "بازهٔ تاریخ نامعتبر است", path: ["to"] });
export async function salesReport(pool: Pool, p: Principal, query: unknown) {
  const q = ReportQ.parse(query);
  let sellerId = q.sellerId;
  if (!p.isAdmin) { if (!p.sellerIds.length) throw new HttpError(403, "forbidden", "دسترسی ندارید."); if (sellerId && !p.sellerIds.includes(sellerId)) throw new HttpError(404, "not_found", "پیدا نشد."); sellerId = sellerId ?? p.sellerIds[0]; }
  const params: unknown[] = [q.from, q.to]; let w = "o.status = 'placed' AND DATE(o.created_at) BETWEEN $1 AND $2";
  if (sellerId) { params.push(sellerId); w += ` AND g.seller_id = $${params.length}`; }
  const rows = (await pool.query<any>(`SELECT DATE(o.created_at) AS day, COUNT(*) AS n_groups, SUM(g.total_rial) AS ordered, SUM(g.paid_rial) AS paid, SUM(g.refunded_rial) AS refunded, SUM(g.commission_paid_rial) AS commission, SUM(g.commission_refunded_rial) AS commission_refunded FROM orders_groups g JOIN orders_orders o ON o.id = g.order_id WHERE ${w} GROUP BY DATE(o.created_at) ORDER BY day`, params)).rows;
  const S = (v: unknown) => BigInt(v == null ? 0 : String(v));
  const days = rows.map((r) => ({ day: r.day instanceof Date ? r.day.toISOString().slice(0, 10) : String(r.day).slice(0, 10), groups: Number(r.n_groups), orderedRial: S(r.ordered).toString(), paidRial: S(r.paid).toString(), refundedRial: S(r.refunded).toString(), commissionNetRial: (S(r.commission) - S(r.commission_refunded)).toString(), sellerNetRial: (S(r.paid) - S(r.refunded) - (S(r.commission) - S(r.commission_refunded))).toString() }));
  const sum = (k: "orderedRial" | "paidRial" | "refundedRial" | "commissionNetRial" | "sellerNetRial") => days.reduce((a, d) => a + BigInt(d[k]), 0n).toString();
  return { from: q.from, to: q.to, sellerId: sellerId ?? null, days, totals: { groups: days.reduce((a, d) => a + d.groups, 0), orderedRial: sum("orderedRial"), paidRial: sum("paidRial"), refundedRial: sum("refundedRial"), commissionNetRial: sum("commissionNetRial"), sellerNetRial: sum("sellerNetRial") } };
}
