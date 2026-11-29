/** طبقه‌بندی: دسته/زیردسته، برند، برچسب، ویژگی؛ تخصیص به محصول و فیلتر عمومی سروری. فقط مدیر مدیریت می‌کند. */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { tx, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";

const Slug = z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "نامک فقط حروف لاتین کوچک، عدد و خط تیره").min(2).max(60);
const Title = z.string().trim().min(2).max(100);
const needAdmin = (p: Principal) => { if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); };
const dup = (e: unknown) => { if ((e as { code?: string }).code === "ER_DUP_ENTRY") throw new HttpError(409, "slug_taken", "این نامک قبلاً استفاده شده است."); throw e; };

export const Kinds = { categories: "catalog_categories", brands: "catalog_brands", tags: "catalog_tags", attributes: "catalog_attributes" } as const;
export type Kind = keyof typeof Kinds;
const Schemas: Record<Kind, z.ZodTypeAny> = {
  categories: z.object({ slug: Slug, title: Title, parentSlug: Slug.nullable().default(null), status: z.enum(["active", "hidden"]).default("active"), position: z.number().int().min(0).max(10000).default(0) }).strict(),
  brands: z.object({ slug: Slug, title: Title, status: z.enum(["active", "hidden"]).default("active"), position: z.number().int().min(0).max(10000).default(0) }).strict(),
  tags: z.object({ slug: Slug, title: Title }).strict(),
  attributes: z.object({ slug: Slug, title: Title, filterable: z.boolean().default(true), position: z.number().int().min(0).max(10000).default(0) }).strict(),
};
export async function taxonomy(pool: Queryable) {
  const cats = (await pool.query<any>("SELECT c.id, c.slug, c.title, c.status, c.position, p.slug AS parent_slug, (SELECT COUNT(*) FROM catalog_products x WHERE x.category_id = c.id) AS n FROM catalog_categories c LEFT JOIN catalog_categories p ON p.id = c.parent_id ORDER BY c.position, c.slug")).rows;
  const brands = (await pool.query<any>("SELECT b.id, b.slug, b.title, b.status, b.position, (SELECT COUNT(*) FROM catalog_products x WHERE x.brand_id = b.id) AS n FROM catalog_brands b ORDER BY b.position, b.slug")).rows;
  const tags = (await pool.query<any>("SELECT t.id, t.slug, t.title, (SELECT COUNT(*) FROM catalog_product_tags x WHERE x.tag_id = t.id) AS n FROM catalog_tags t ORDER BY t.slug")).rows;
  const attrs = (await pool.query<any>("SELECT a.id, a.slug, a.title, a.filterable, a.position, (SELECT COUNT(*) FROM catalog_attribute_values x WHERE x.attribute_id = a.id) AS n FROM catalog_attributes a ORDER BY a.position, a.slug")).rows;
  return {
    categories: cats.map((c) => ({ id: c.id, slug: c.slug, title: c.title, status: c.status, position: c.position, parentSlug: c.parent_slug ?? null, products: Number(c.n) })),
    brands: brands.map((b) => ({ id: b.id, slug: b.slug, title: b.title, status: b.status, position: b.position, products: Number(b.n) })),
    tags: tags.map((t) => ({ id: t.id, slug: t.slug, title: t.title, products: Number(t.n) })),
    attributes: attrs.map((a) => ({ id: a.id, slug: a.slug, title: a.title, filterable: !!a.filterable, position: a.position, products: Number(a.n) })),
  };
}
export const adminTaxonomy = async (pool: Pool, p: Principal) => { needAdmin(p); return taxonomy(pool); };

async function parentId(q: Queryable, slug: string | null, selfId?: string) {
  if (!slug) return null; const r = (await q.query<any>("SELECT id, parent_id FROM catalog_categories WHERE slug = $1", [slug])).rows[0];
  if (!r) throw new HttpError(422, "parent_not_found", "دستهٔ والد پیدا نشد."); if (r.parent_id) throw new HttpError(422, "depth_exceeded", "فقط دو سطح (دسته و زیردسته) پشتیبانی می‌شود.");
  if (selfId && r.id === selfId) throw new HttpError(422, "parent_self", "دسته نمی‌تواند والد خودش باشد."); return r.id as string;
}
export async function createItem(pool: Pool, p: Principal, kind: Kind, body: unknown, requestId?: string) {
  needAdmin(p); const b: any = Schemas[kind].parse(body); const id = randomUUID();
  await tx(pool, async (q) => {
    try {
      if (kind === "categories") await q.query("INSERT INTO catalog_categories(id, slug, title, position, parent_id, status) VALUES ($1,$2,$3,$4,$5,$6)", [id, b.slug, b.title, b.position, await parentId(q, b.parentSlug), b.status]);
      else if (kind === "brands") await q.query("INSERT INTO catalog_brands(id, slug, title, status, position) VALUES ($1,$2,$3,$4,$5)", [id, b.slug, b.title, b.status, b.position]);
      else if (kind === "tags") await q.query("INSERT INTO catalog_tags(id, slug, title) VALUES ($1,$2,$3)", [id, b.slug, b.title]);
      else await q.query("INSERT INTO catalog_attributes(id, slug, title, filterable, position) VALUES ($1,$2,$3,$4,$5)", [id, b.slug, b.title, b.filterable ? 1 : 0, b.position]);
    } catch (e) { dup(e); }
    await audit(q, { actor: p.userId, action: `catalog.${kind}.created`, entity: kind, entityId: id, after: b, requestId });
  });
  return { id, ...b };
}
export async function updateItem(pool: Pool, p: Principal, kind: Kind, id: string, body: unknown, requestId?: string) {
  needAdmin(p); const b: any = Schemas[kind].parse(body); const t = Kinds[kind];
  return tx(pool, async (q) => {
    const cur = (await q.query<any>(`SELECT * FROM ${t} WHERE id = $1 FOR UPDATE`, [id])).rows[0]; if (!cur) throw new HttpError(404, "not_found", "پیدا نشد.");
    try {
      if (kind === "categories") {
        const pid = await parentId(q, b.parentSlug, id);
        if (pid) { const kids = Number((await q.query<any>("SELECT COUNT(*) n FROM catalog_categories WHERE parent_id = $1", [id])).rows[0].n); if (kids) throw new HttpError(422, "depth_exceeded", "دستهٔ دارای زیردسته نمی‌تواند خودش زیردسته شود."); }
        await q.query("UPDATE catalog_categories SET slug=$2, title=$3, position=$4, parent_id=$5, status=$6 WHERE id=$1", [id, b.slug, b.title, b.position, pid, b.status]);
      } else if (kind === "brands") await q.query("UPDATE catalog_brands SET slug=$2, title=$3, status=$4, position=$5 WHERE id=$1", [id, b.slug, b.title, b.status, b.position]);
      else if (kind === "tags") await q.query("UPDATE catalog_tags SET slug=$2, title=$3 WHERE id=$1", [id, b.slug, b.title]);
      else await q.query("UPDATE catalog_attributes SET slug=$2, title=$3, filterable=$4, position=$5 WHERE id=$1", [id, b.slug, b.title, b.filterable ? 1 : 0, b.position]);
    } catch (e) { if (e instanceof HttpError) throw e; dup(e); }
    await audit(q, { actor: p.userId, action: `catalog.${kind}.updated`, entity: kind, entityId: id, before: { slug: cur.slug, title: cur.title }, after: b, requestId }); return { id, ...b };
  });
}
export async function deleteItem(pool: Pool, p: Principal, kind: Kind, id: string, requestId?: string) {
  needAdmin(p); const t = Kinds[kind];
  return tx(pool, async (q) => {
    const cur = (await q.query<any>(`SELECT * FROM ${t} WHERE id = $1 FOR UPDATE`, [id])).rows[0]; if (!cur) throw new HttpError(404, "not_found", "پیدا نشد.");
    const used = kind === "categories" ? Number((await q.query<any>("SELECT (SELECT COUNT(*) FROM catalog_products WHERE category_id = $1) + (SELECT COUNT(*) FROM catalog_categories WHERE parent_id = $1) n", [id])).rows[0].n)
      : kind === "brands" ? Number((await q.query<any>("SELECT COUNT(*) n FROM catalog_products WHERE brand_id = $1", [id])).rows[0].n)
      : kind === "tags" ? Number((await q.query<any>("SELECT COUNT(*) n FROM catalog_product_tags WHERE tag_id = $1", [id])).rows[0].n)
      : Number((await q.query<any>("SELECT COUNT(*) n FROM catalog_attribute_values WHERE attribute_id = $1", [id])).rows[0].n);
    if (used > 0) throw new HttpError(409, "in_use", "این مورد در حال استفاده است؛ ابتدا از محصولات/زیردسته‌ها جدا شود.", { used });
    await q.query(`DELETE FROM ${t} WHERE id = $1`, [id]); await audit(q, { actor: p.userId, action: `catalog.${kind}.deleted`, entity: kind, entityId: id, before: { slug: cur.slug }, requestId }); return { deleted: true };
  });
}

export const AssignIn = z.object({ brand: Slug.nullable().default(null), tags: z.array(Slug).max(30).default([]), attributes: z.record(Slug, z.string().trim().min(1).max(100)).default({}) }).strict();
export async function assignToProduct(pool: Pool, p: Principal, productSlug: string, body: unknown, requestId?: string) {
  needAdmin(p); const b = AssignIn.parse(body);
  return tx(pool, async (q) => {
    const pr = (await q.query<any>("SELECT id FROM catalog_products WHERE slug = $1 FOR UPDATE", [productSlug])).rows[0]; if (!pr) throw new HttpError(404, "not_found", "محصول پیدا نشد.");
    let brandId: string | null = null; if (b.brand) { const r = (await q.query<any>("SELECT id FROM catalog_brands WHERE slug = $1", [b.brand])).rows[0]; if (!r) throw new HttpError(422, "brand_not_found", "برند پیدا نشد."); brandId = r.id; }
    const tagIds: string[] = []; for (const s of [...new Set(b.tags)]) { const r = (await q.query<any>("SELECT id FROM catalog_tags WHERE slug = $1", [s])).rows[0]; if (!r) throw new HttpError(422, "tag_not_found", `برچسب «${s}» پیدا نشد.`); tagIds.push(r.id); }
    const attrs: [string, string][] = []; for (const [s, v] of Object.entries(b.attributes)) { const r = (await q.query<any>("SELECT id FROM catalog_attributes WHERE slug = $1", [s])).rows[0]; if (!r) throw new HttpError(422, "attribute_not_found", `ویژگی «${s}» پیدا نشد.`); attrs.push([r.id, v]); }
    await q.query("UPDATE catalog_products SET brand_id = $2 WHERE id = $1", [pr.id, brandId]);
    await q.query("DELETE FROM catalog_product_tags WHERE product_id = $1", [pr.id]); for (const t of tagIds) await q.query("INSERT INTO catalog_product_tags(product_id, tag_id) VALUES ($1,$2)", [pr.id, t]);
    await q.query("DELETE FROM catalog_attribute_values WHERE product_id = $1", [pr.id]); for (const [a, v] of attrs) await q.query("INSERT INTO catalog_attribute_values(product_id, attribute_id, value) VALUES ($1,$2,$3)", [pr.id, a, v]);
    await audit(q, { actor: p.userId, action: "catalog.product.taxonomy", entity: "product", entityId: productSlug, after: b, requestId }); return b;
  });
}
export async function productTaxonomy(pool: Queryable, productSlug: string) {
  const pr = (await pool.query<any>("SELECT p.id, b.slug AS brand FROM catalog_products p LEFT JOIN catalog_brands b ON b.id = p.brand_id WHERE p.slug = $1", [productSlug])).rows[0]; if (!pr) throw new HttpError(404, "not_found", "محصول پیدا نشد.");
  const tags = (await pool.query<any>("SELECT t.slug FROM catalog_product_tags x JOIN catalog_tags t ON t.id = x.tag_id WHERE x.product_id = $1 ORDER BY t.slug", [pr.id])).rows.map((r) => r.slug as string);
  const attributes = Object.fromEntries((await pool.query<any>("SELECT a.slug, v.value FROM catalog_attribute_values v JOIN catalog_attributes a ON a.id = v.attribute_id WHERE v.product_id = $1 ORDER BY a.slug", [pr.id])).rows.map((r) => [r.slug, r.value]));
  return { brand: pr.brand ?? null, tags, attributes };
}

/** داده‌ی عمومی طبقه‌بندی برای فیلتر: فقط موارد فعال و دارای محصول منتشرشده. */
export async function publicTaxonomy(pool: Queryable) {
  const t = await taxonomy(pool);
  const used = async (sql: string) => new Set((await pool.query<any>(sql)).rows.map((r) => r.k as string));
  const brandsUsed = await used("SELECT DISTINCT brand_id AS k FROM catalog_products WHERE status = 'published' AND brand_id IS NOT NULL");
  const tagsUsed = await used("SELECT DISTINCT x.tag_id AS k FROM catalog_product_tags x JOIN catalog_products p ON p.id = x.product_id WHERE p.status = 'published'");
  const vals = (await pool.query<any>("SELECT a.slug, v.value, COUNT(*) AS n FROM catalog_attribute_values v JOIN catalog_attributes a ON a.id = v.attribute_id JOIN catalog_products p ON p.id = v.product_id WHERE p.status = 'published' AND a.filterable = 1 GROUP BY a.slug, v.value ORDER BY a.slug, v.value")).rows;
  return {
    categories: t.categories.filter((c) => c.status === "active").map(({ slug, title, parentSlug, position }) => ({ slug, title, parentSlug, position })),
    brands: t.brands.filter((b) => b.status === "active" && brandsUsed.has(b.id)).map(({ slug, title }) => ({ slug, title })),
    tags: t.tags.filter((x) => tagsUsed.has(x.id)).map(({ slug, title }) => ({ slug, title })),
    attributes: t.attributes.filter((a) => a.filterable).map((a) => ({ slug: a.slug, title: a.title, values: vals.filter((v) => v.slug === a.slug).map((v) => ({ value: v.value as string, count: Number(v.n) })) })).filter((a) => a.values.length),
  };
}
/** فیلتر سروری فهرست محصولات منتشرشده: دسته (با زیردسته‌ها)، برند، برچسب (همه باید باشند)، ویژگی (هر ویژگی یکی از مقادیر)، جست‌وجو. */
export const FilterIn = z.object({ category: Slug.optional(), brand: Slug.optional(), tag: z.union([Slug, z.array(Slug)]).optional(), attr: z.union([z.string().max(200), z.array(z.string().max(200))]).optional(), q: z.string().trim().max(100).optional() });
export async function filterProducts(pool: Queryable, query: unknown) {
  const f = FilterIn.parse(query); const where = ["p.status = 'published'", "s.status = 'active'"]; const args: unknown[] = []; const a = (v: unknown) => { args.push(v); return "$" + args.length; };
  if (f.category) { const p1 = a(f.category); where.push(`(c.slug = ${p1} OR c.parent_id = (SELECT id FROM catalog_categories WHERE slug = ${p1}))`); }
  if (f.brand) where.push(`p.brand_id = (SELECT id FROM catalog_brands WHERE slug = ${a(f.brand)})`);
  for (const t of f.tag === undefined ? [] : Array.isArray(f.tag) ? f.tag : [f.tag]) where.push(`EXISTS (SELECT 1 FROM catalog_product_tags x JOIN catalog_tags t ON t.id = x.tag_id WHERE x.product_id = p.id AND t.slug = ${a(t)})`);
  const groups = new Map<string, string[]>(); for (const s of f.attr === undefined ? [] : Array.isArray(f.attr) ? f.attr : [f.attr]) { const i = s.indexOf(":"); if (i < 1) throw new HttpError(400, "bad_filter", "قالب ویژگی slug:value است."); const k = s.slice(0, i), v = s.slice(i + 1); if (!Slug.safeParse(k).success || !v) throw new HttpError(400, "bad_filter", "ویژگی نامعتبر."); groups.set(k, [...(groups.get(k) ?? []), v]); }
  for (const [k, vs] of groups) where.push(`EXISTS (SELECT 1 FROM catalog_attribute_values v JOIN catalog_attributes at ON at.id = v.attribute_id WHERE v.product_id = p.id AND at.slug = ${a(k)} AND v.value IN (${vs.map((v) => a(v)).join(",")}))`);
  if (f.q) where.push(`p.title LIKE ${a("%" + f.q.replace(/[%_\\]/g, "\\$&") + "%")}`);
  const rows = (await pool.query<any>(`SELECT p.slug, p.title, c.slug AS category FROM catalog_products p JOIN sellers_sellers s ON s.id = p.seller_id JOIN catalog_categories c ON c.id = p.category_id WHERE ${where.join(" AND ")} ORDER BY p.published_at, p.created_at, p.id LIMIT 200`, args)).rows;
  return { products: rows.map((r) => ({ id: r.slug as string, title: r.title as string, category: r.category as string })), count: rows.length };
}
