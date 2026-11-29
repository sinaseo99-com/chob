/**
 * تاریخچهٔ نسخهٔ مقاله/صفحه و پیش‌نمایش امن پیش‌نویس.
 * - هر ذخیره یک نسخهٔ تغییرناپذیر می‌سازد؛ بازگردانی نسخهٔ جدیدی با وضعیت «پیش‌نویس» می‌سازد (هرگز مستقیم منتشر نمی‌کند).
 * - پیش‌نمایش فقط برای مدیر است، همان قالب داده‌ای عمومی را برمی‌گرداند، noindex و بدون کش.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { parseJson, type Pool, type Queryable } from "../db/pool.js";
import { HttpError, type Principal } from "../iam/service.js";
import { getArticleAdmin, getPageAdmin, updateArticle, updatePage } from "./service.js";

type Kind = "article" | "page";
const ID = (v: string) => { const x = z.string().uuid().safeParse(v); if (!x.success) throw new HttpError(404, "not_found", "پیدا نشد."); return x.data; };
const needAdmin = (p: Principal) => { if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); };
const KIND = (v: string): Kind => { const k = v === "articles" ? "article" : v === "pages" ? "page" : v; if (k !== "article" && k !== "page") throw new HttpError(404, "not_found", "پیدا نشد."); return k; };

/** درون همان تراکنش ذخیره صدا زده می‌شود تا نسخه و ردیف همیشه هم‌خوان باشند. */
export async function recordRevision(q: Queryable, kind: Kind, id: string, userId: string) {
  const t = kind === "article" ? "content_articles" : "content_pages";
  const r = (await q.query<any>(`SELECT * FROM ${t} WHERE id = $1`, [id])).rows[0]; if (!r) return;
  const snap = kind === "article"
    ? { slug: r.slug, title: r.title, excerpt: r.excerpt, body: r.body, authorId: r.author_id, category: r.category, status: r.status, seoTitle: r.seo_title, seoDescription: r.seo_description, noindex: !!r.noindex, canonical: r.canonical, coverMediaId: r.cover_media_id }
    : { slug: r.slug, title: r.title, blocks: parseJson<unknown[]>(r.blocks), status: r.status, seoTitle: r.seo_title, seoDescription: r.seo_description, noindex: !!r.noindex };
  await q.query("INSERT IGNORE INTO content_revisions(id, kind, ref_id, version, snapshot, created_by) VALUES ($1,$2,$3,$4,$5,$6)", [randomUUID(), kind, id, Number(r.version), JSON.stringify(snap), userId]);
}

export async function listRevisions(pool: Pool, p: Principal, kindRaw: string, id: string) {
  needAdmin(p); const kind = KIND(kindRaw);
  const rows = (await pool.query<any>("SELECT v.version, v.created_at, v.created_by, v.snapshot, u.display_name AS by_name FROM content_revisions v LEFT JOIN iam_users u ON u.id = v.created_by WHERE v.kind = $1 AND v.ref_id = $2 ORDER BY v.version DESC LIMIT 100", [kind, ID(id)])).rows;
  return rows.map((r) => { const s = parseJson<any>(r.snapshot); return { version: Number(r.version), createdAt: r.created_at, by: r.by_name ?? null, title: s.title, status: s.status, slug: s.slug }; });
}
export async function getRevision(pool: Pool, p: Principal, kindRaw: string, id: string, version: number) {
  needAdmin(p); const kind = KIND(kindRaw);
  const r = (await pool.query<any>("SELECT snapshot, created_at FROM content_revisions WHERE kind = $1 AND ref_id = $2 AND version = $3", [kind, ID(id), version])).rows[0];
  if (!r) throw new HttpError(404, "not_found", "نسخه پیدا نشد."); return { version, createdAt: r.created_at, snapshot: parseJson<any>(r.snapshot) };
}
/** بازگردانی = ذخیرهٔ محتوای آن نسخه به‌عنوان نسخهٔ جدید «پیش‌نویس»؛ نامک اگر اشغال شده باشد خطای ۴۰۹ می‌دهد. */
export async function restoreRevision(pool: Pool, p: Principal, kindRaw: string, id: string, version: number, requestId?: string) {
  const kind = KIND(kindRaw); const rev = await getRevision(pool, p, kind, id, version);
  const cur = kind === "article" ? await getArticleAdmin(pool, p, id) : await getPageAdmin(pool, p, id);
  const s = rev.snapshot;
  const data = { ...s, status: "draft", publishAt: null };
  return kind === "article" ? updateArticle(pool, p, id, { expectedVersion: cur.version, data }, requestId) : updatePage(pool, p, id, { expectedVersion: cur.version, data }, requestId);
}
/** پیش‌نمایش امن: فقط مدیر؛ همان شکل پاسخ عمومی؛ بدون ایندکس و بدون کش؛ هیچ HTML خامی تولید نمی‌شود. */
export async function previewDraft(pool: Pool, p: Principal, kindRaw: string, id: string) {
  needAdmin(p); const kind = KIND(kindRaw);
  if (kind === "article") { const a = await getArticleAdmin(pool, p, id); return { kind, preview: true, noindex: true, status: a.status, slug: a.slug, title: a.title, excerpt: a.excerpt, body: a.body, category: a.category, authorName: a.authorName, seoTitle: a.seoTitle, seoDescription: a.seoDescription, coverUrl: a.coverMediaId ? `/api/files/media/${a.coverMediaId}` : null }; }
  const g = await getPageAdmin(pool, p, id); return { kind, preview: true, noindex: true, status: g.status, slug: g.slug, title: g.title, blocks: g.blocks, seoTitle: g.seoTitle, seoDescription: g.seoDescription };
}
