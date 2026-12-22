/** گالری چندتصویری محصول: بارگذاری، ترتیب، alt و حذف؛ مالکیت از getOne (محصول دیگران = ۴۰۴). فایل‌ها در همان ذخیرهٔ رسانه می‌روند. */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { tx, type Pool } from "../db/pool.js";
import { audit, HttpError, type Deps, type Principal } from "../iam/service.js";
import { getOne } from "../catalog/service.js";
import { sniff } from "../content/service.js";
import { makeStore } from "../storage/adapter.js";
import { mediaPolicy } from "./siteconfig.js";

export const MAX_IMAGES = 12;
const ID = (v: unknown) => { const x = z.string().uuid().safeParse(v); if (!x.success) throw new HttpError(404, "not_found", "پیدا نشد."); return x.data; };
const Up = z.object({ contentBase64: z.string().min(8).max(2_800_000), alt: z.string().trim().max(200).default(""), name: z.string().trim().max(160).default("") }).strict();
const dto = (r: any) => ({ id: r.id as string, url: `/api/files/media/${r.media_id}`, alt: r.alt as string, position: Number(r.position), variantId: (r.variant_id ?? null) as string | null });
export async function listImages(pool: Pool, productId: string) {
  return (await pool.query<any>("SELECT id, media_id, alt, position, variant_id FROM catalog_product_images WHERE product_id = $1 ORDER BY position, id", [productId])).rows.map(dto);
}
export async function productImages(d: Deps, p: Principal, slug: string) { const pr = await getOne(d.pool, p, slug); return { images: await listImages(d.pool, pr.uuid), max: MAX_IMAGES }; }
export async function publicImages(pool: Pool, slug: string) {
  const r = (await pool.query<any>("SELECT id FROM catalog_products WHERE slug = $1 AND status = 'published'", [slug])).rows[0]; if (!r) throw new HttpError(404, "not_found", "پیدا نشد.");
  return { images: await listImages(pool, r.id) };
}
export async function addImage(d: Deps, p: Principal, slug: string, body: unknown, requestId?: string) {
  const pr = await getOne(d.pool, p, slug); const b = Up.parse(body); const buf = Buffer.from(b.contentBase64, "base64");
  const pol = await mediaPolicy(d.pool);
  if (buf.length < 8 || buf.length > pol.maxBytes) throw new HttpError(413, "file_too_large", `حجم تصویر باید حداکثر ${pol.maxKb} کیلوبایت باشد.`);
  const k = sniff(buf); if (!k || !pol.types.has(k.mime)) throw new HttpError(415, "file_type_invalid", "نوع این تصویر مجاز نیست (طبق تنظیمات رسانه).");
  const n = Number((await d.pool.query<any>("SELECT COUNT(*) n FROM catalog_product_images WHERE product_id = $1", [pr.uuid])).rows[0].n);
  if (n >= MAX_IMAGES) throw new HttpError(409, "gallery_full", `حداکثر ${MAX_IMAGES} تصویر برای هر محصول مجاز است.`);
  const mid = randomUUID(), iid = randomUUID(), key = `media-${mid}.${k.ext}`;
  await makeStore(d.cfg).put("public", key, buf, k.mime);
  try {
    await tx(d.pool, async (q) => {
      await q.query("SELECT id FROM catalog_products WHERE id = $1 FOR UPDATE", [pr.uuid]); // ترتیب‌دهی هم‌زمان
      const c = Number((await q.query<any>("SELECT COUNT(*) n FROM catalog_product_images WHERE product_id = $1", [pr.uuid])).rows[0].n);
      if (c >= MAX_IMAGES) throw new HttpError(409, "gallery_full", `حداکثر ${MAX_IMAGES} تصویر برای هر محصول مجاز است.`);
      const pos = Number((await q.query<any>("SELECT COALESCE(MAX(position) + 1, 0) n FROM catalog_product_images WHERE product_id = $1", [pr.uuid])).rows[0].n);
      await q.query("INSERT INTO media_files(id, storage_key, mime, size_bytes, alt, original_name, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)", [mid, key, k.mime, buf.length, b.alt, b.name.replace(/[^\p{L}\p{N}._ -]/gu, "").slice(0, 160), p.userId]);
      await q.query("INSERT INTO catalog_product_images(id, product_id, media_id, position, alt) VALUES ($1,$2,$3,$4,$5)", [iid, pr.uuid, mid, pos, b.alt]);
      await audit(q, { actor: p.userId, action: "catalog.image_added", entity: "product", entityId: pr.uuid, after: { imageId: iid, size: buf.length }, requestId });
    });
  } catch (e) { await makeStore(d.cfg).del("public", key).catch(() => {}); throw e; }
  return { images: await listImages(d.pool, pr.uuid) };
}
export async function setAlt(d: Deps, p: Principal, slug: string, imageId: string, body: unknown, requestId?: string) {
  const pr = await getOne(d.pool, p, slug);
  const b = z.object({ alt: z.string().trim().max(200).optional(), variantId: z.string().uuid().nullable().optional() }).strict().refine((x) => x.alt !== undefined || x.variantId !== undefined, "alt یا variantId لازم است").parse(body);
  await tx(d.pool, async (q) => {
    const id = ID(imageId);
    const cur = (await q.query<any>("SELECT id, media_id FROM catalog_product_images WHERE id = $1 AND product_id = $2 FOR UPDATE", [id, pr.uuid])).rows[0];
    if (!cur) throw new HttpError(404, "not_found", "پیدا نشد.");
    if (b.alt !== undefined) { await q.query("UPDATE catalog_product_images SET alt = $2 WHERE id = $1", [id, b.alt]); await q.query("UPDATE media_files SET alt = $2 WHERE id = $1", [cur.media_id, b.alt]); }
    if (b.variantId !== undefined) {
      // تنوع باید متعلق به همین محصول باشد (تنوع محصول دیگر/فروشندهٔ دیگر = ۴۰۴ هم‌شکل، بدون افشا)
      if (b.variantId !== null && !(await q.query<any>("SELECT 1 FROM catalog_variants WHERE id = $1 AND product_id = $2", [b.variantId, pr.uuid])).rows[0]) throw new HttpError(404, "variant_not_found", "تنوع پیدا نشد.");
      await q.query("UPDATE catalog_product_images SET variant_id = $2 WHERE id = $1", [id, b.variantId]);
    }
    await audit(q, { actor: p.userId, action: b.variantId !== undefined ? "catalog.image_variant" : "catalog.image_alt", entity: "product", entityId: pr.uuid, after: { imageId: id, ...(b.variantId !== undefined ? { variantId: b.variantId } : {}) }, requestId });
  });
  return { images: await listImages(d.pool, pr.uuid) };
}
/** ترتیب جدید باید دقیقاً جایگشت تصاویر فعلی باشد؛ تکرار یا تصویر ناشناس رد می‌شود. */
export async function reorder(d: Deps, p: Principal, slug: string, body: unknown, requestId?: string) {
  const pr = await getOne(d.pool, p, slug); const b = z.object({ ids: z.array(z.string().uuid()).min(1).max(MAX_IMAGES) }).strict().parse(body);
  await tx(d.pool, async (q) => {
    await q.query("SELECT id FROM catalog_products WHERE id = $1 FOR UPDATE", [pr.uuid]);
    const cur = (await q.query<any>("SELECT id FROM catalog_product_images WHERE product_id = $1", [pr.uuid])).rows.map((r) => r.id as string).sort();
    if (JSON.stringify([...b.ids].sort()) !== JSON.stringify(cur)) throw new HttpError(409, "order_mismatch", "فهرست تصاویر تغییر کرده است؛ صفحه را تازه کن.");
    for (let i = 0; i < b.ids.length; i++) await q.query("UPDATE catalog_product_images SET position = $2 WHERE id = $1", [b.ids[i], i]);
    await audit(q, { actor: p.userId, action: "catalog.image_reorder", entity: "product", entityId: pr.uuid, after: { ids: b.ids }, requestId });
  });
  return { images: await listImages(d.pool, pr.uuid) };
}
export async function removeImage(d: Deps, p: Principal, slug: string, imageId: string, requestId?: string) {
  const pr = await getOne(d.pool, p, slug); let key: string | null = null;
  await tx(d.pool, async (q) => {
    await q.query("SELECT id FROM catalog_products WHERE id = $1 FOR UPDATE", [pr.uuid]);
    const r = (await q.query<any>("SELECT i.media_id, m.storage_key FROM catalog_product_images i JOIN media_files m ON m.id = i.media_id WHERE i.id = $1 AND i.product_id = $2", [ID(imageId), pr.uuid])).rows[0];
    if (!r) throw new HttpError(404, "not_found", "پیدا نشد.");
    await q.query("DELETE FROM catalog_product_images WHERE id = $1", [imageId]);
    await q.query("DELETE FROM media_files WHERE id = $1", [r.media_id]); key = r.storage_key;
    const rest = (await q.query<any>("SELECT id FROM catalog_product_images WHERE product_id = $1 ORDER BY position, id", [pr.uuid])).rows;
    for (let i = 0; i < rest.length; i++) await q.query("UPDATE catalog_product_images SET position = $2 WHERE id = $1", [rest[i].id, i]);
    await audit(q, { actor: p.userId, action: "catalog.image_removed", entity: "product", entityId: pr.uuid, after: { imageId }, requestId });
  });
  if (key) await makeStore(d.cfg).del("public", key).catch(() => {});
  return { images: await listImages(d.pool, pr.uuid) };
}
