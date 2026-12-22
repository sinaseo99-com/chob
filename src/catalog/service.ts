import { publicTaxonomy } from "./taxonomy.js";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { tx, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";
import * as stock from "../inventory/stock.js";
import { effectiveDeposit, platformDefaults } from "../sellers/terms.js";

const faDigits = (v: unknown) => (typeof v === "string" ? v.replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c))).replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).trim() : v);
const Money = z.preprocess(faDigits, z.string().regex(/^[1-9]\d{0,14}$/, "ریال صحیح مثبت"));
/** پیش‌نویس می‌تواند قیمت نداشته باشد (۰)؛ انتشار/انتظار قیمت مثبت می‌خواهد (publishIssues + قید پایگاه داده). */
const DraftMoney = z.preprocess((v) => (v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? "0" : faDigits(v)), z.string().regex(/^(0|[1-9]\d{0,14})$/, "ریال صحیح"));
const Int = (min: number, max: number) => z.preprocess((v) => (typeof v === "string" ? Number(faDigits(v)) : v), z.number().int().min(min).max(max));
const Sku = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/, "SKU");
const OptSku = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), Sku.optional());
const Slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);
const ImageName = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/, "نام تصویر");
const Variant = z.object({ id: z.string().uuid().optional(), name: z.string().trim().min(1).max(100), sku: Sku, price: Money.nullish(), onHand: Int(0, stock.MAX_STOCK), seenOnHand: Int(0, stock.MAX_STOCK).optional() }).strict();

/** بخشی از extra که روی صفحهٔ عمومی نمایش/اعمال می‌شود (تنظیمات داخلی مثل cornerstone و ownership بیرون نمی‌روند). */
const PUBLIC_EXTRA = ["warranty", "leadTime", "weight", "installation", "included", "wood", "fabric", "capacity", "colors", "oldPrice", "excerpt", "canonical", "noindex", "nofollow", "ogTitle", "ogDescription", "imageAlt", "tags"];
export const EXTRA_KEYS = ["excerpt", "oldPrice", "capacity", "leadTime", "weight", "shipping", "installation", "warranty", "included", "colors", "wood", "fabric", "ownership", "ogTitle", "ogDescription", "twitterCard", "canonical", "noindex", "nofollow", "cornerstone", "tags", "imageAlt"] as const;
const Extra = z.record(z.string(), z.union([z.string().max(2000), z.boolean()])).refine((o) => Object.keys(o).length <= 30 && Object.keys(o).every((k) => (EXTRA_KEYS as readonly string[]).includes(k)), "extra");
export const ProductIn = z.object({
  title: z.string().trim().min(3).max(200), slug: Slug.optional(), seller: Slug.optional(), category: Slug,
  status: z.enum(["draft", "pending", "published", "archived"]).default("draft"),
  price: DraftMoney, sku: OptSku, onHand: Int(0, stock.MAX_STOCK).default(0), seenOnHand: Int(0, stock.MAX_STOCK).optional(),
  image: ImageName.default("cream-sofa"), gallery: z.array(ImageName).max(12).optional(),
  material: z.string().trim().max(160).default(""), color: z.string().trim().max(80).default(""), style: z.string().regex(/^[a-z0-9-]{1,30}$/).default("modern"),
  width: Int(0, 10000).default(0), height: Int(0, 10000).default(0), depth: Int(0, 10000).default(0), ready: z.boolean().default(true),
  description: z.string().max(20000).default(""), seoTitle: z.string().max(200).default(""), seoDescription: z.string().max(400).default(""), seoKeyword: z.string().max(100).default(""),
  variants: z.array(Variant).max(50).default([]), extra: Extra.default({}),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  version: Int(1, 2_000_000_000).optional(),
}).strict();
export type ProductInput = z.infer<typeof ProductIn>;
type Issue = { field: string; message: string };
/** تکمیل‌بودن لازم برای «در انتظار/منتشرشده». نام فیلدها همان نام فیلد فرم/API است تا رابط بتواند تب و فیلد را باز کند. */
export function publishIssues(x: { price: string; sku: string | undefined; material: string; width: number; height: number; depth: number }): Issue[] {
  const out: Issue[] = [];
  if (!x.price || x.price === "0") out.push({ field: "price", message: "قیمت را وارد کن." });
  if (!x.sku || x.sku.startsWith("DRAFT-")) out.push({ field: "sku", message: "SKU واقعی محصول را وارد کن." });
  if (!x.material.trim()) out.push({ field: "material", message: "متریال را وارد کن." });
  if (!(x.width > 0)) out.push({ field: "width", message: "عرض را (بیشتر از صفر) وارد کن." });
  if (!(x.height > 0)) out.push({ field: "height", message: "ارتفاع را (بیشتر از صفر) وارد کن." });
  if (!(x.depth > 0)) out.push({ field: "depth", message: "عمق را (بیشتر از صفر) وارد کن." });
  return out;
}
const incomplete = (issues: Issue[]) => new HttpError(422, "publish_incomplete", "برای انتشار یا ارسال برای بررسی، این موارد کامل شود: " + issues.map((i) => i.message.replace(/\.$/, "")).join("؛ ") + ".", { issues, field: issues[0]!.field });
const autoSku = () => `DRAFT-${randomBytes(5).toString("hex").toUpperCase()}`;

export interface VariantDto { id: string; name: string; sku: string; price: string | null; onHand: number; reserved: number; available: number; isDefault: boolean; status: string }
export interface ProductDto {
  id: string; uuid: string; title: string; category: string; categoryName: string; seller: string; price: string; basePrice: string; baseOnHand: number; baseReserved: number; baseAvailable: number; onHand: number; reserved: number; available: number; image: string; gallery: string[]; galleryAlts?: string[]; ready: boolean; material: string; color: string; style: string;
  width: number; height: number; depth: number; stock: number; sku: string; status: string; description: string; seoTitle: string; seoDescription: string; seoKeyword: string; version: number; isSample: boolean; variants: VariantDto[]; extra: Record<string, string | boolean>;
}

interface PRow { id: string; seller_id: string; slug: string; title: string; status: string; price_rial: bigint; image: string; gallery: string; material: string; color: string; style: string; width_cm: number; height_cm: number; depth_cm: number; ready: boolean; description: string; seo_title: string; seo_description: string; seo_keyword: string; extra: string; is_sample: boolean; version: number; seller_slug: string; cat_slug: string; cat_title: string }
interface VRow { id: string; product_id: string; sku: string; name: string; price_rial: bigint | null; is_default: boolean; status: string; position: number; on_hand: number; reserved: number }

const SELECT_P = `SELECT p.id, p.seller_id, p.slug, p.title, p.status, p.price_rial, p.image, p.gallery, p.material, p.color, p.style, p.width_cm, p.height_cm, p.depth_cm, p.ready, p.description, p.seo_title, p.seo_description, p.seo_keyword, p.extra, p.is_sample, p.version,
  s.slug AS seller_slug, c.slug AS cat_slug, c.title AS cat_title FROM catalog_products p JOIN sellers_sellers s ON s.id = p.seller_id JOIN catalog_categories c ON c.id = p.category_id`;

async function assemble(q: Queryable, rows: PRow[]): Promise<ProductDto[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const vs = await q.query<VRow>(`SELECT v.id, v.product_id, v.sku, v.name, v.price_rial, v.is_default, v.status, v.position, i.on_hand, i.reserved FROM catalog_variants v JOIN inventory_stock i ON i.variant_id = v.id WHERE v.product_id IN (${ids.map((_, i) => `$${i + 1}`).join(",")}) ORDER BY v.is_default DESC, v.position, v.id`, ids);
  const by = new Map<string, VariantDto[]>();
  for (const v of vs.rows) (by.get(v.product_id) ?? by.set(v.product_id, []).get(v.product_id)!).push({ id: v.id, name: v.name, sku: v.sku, price: v.price_rial === null ? null : v.price_rial.toString(), onHand: v.on_hand, reserved: v.reserved, available: v.on_hand - v.reserved, isDefault: !!v.is_default, status: v.status });
  // تصاویر آپلودی (گالری فروشنده): اگر باشند جای نام‌های تصویر کیت را می‌گیرند؛ ترتیب = position؛ اولین = تصویر اصلی
  const up = new Map<string, { url: string; alt: string; variantId: string | null }[]>();
  const ur = await q.query<{ product_id: string; media_id: string; alt: string; variant_id: string | null }>(`SELECT product_id, media_id, alt, variant_id FROM catalog_product_images WHERE product_id IN (${ids.map((_, i) => "$" + (i + 1)).join(",")}) ORDER BY position, id`, ids);
  for (const u of ur.rows) (up.get(u.product_id) ?? up.set(u.product_id, []).get(u.product_id)!).push({ url: `/api/files/media/${u.media_id}`, alt: u.alt, variantId: u.variant_id });
  return rows.map((r) => {
    const variants = by.get(r.id) ?? []; const active = variants.filter((v) => v.status === "active");
    const prices = active.map((v) => BigInt(v.price ?? r.price_rial.toString()));
    const low = prices.length ? prices.reduce((a, b) => (b < a ? b : a)) : r.price_rial;
    let gallery: string[] = []; try { gallery = JSON.parse(r.gallery) as string[]; } catch { /* خالی */ }
    const uploads = up.get(r.id) ?? []; let galleryAlts: string[] | undefined; let variantGallery: Record<string, { gallery: string[]; galleryAlts: string[] }> | undefined;
    if (uploads.length) {
      // عمومی = تصاویر بدون تنوع (اگر نبود، همهٔ تصاویر)؛ هر تنوع = تصاویر خودش به ترتیب (اولین = اصلی)، وگرنه fallback به عمومی در کلاینت
      const shared = uploads.filter((u) => !u.variantId), base = shared.length ? shared : uploads;
      gallery = base.map((u) => u.url); galleryAlts = base.map((u) => u.alt);
      for (const v of variants) { const own = uploads.filter((u) => u.variantId === v.id); if (own.length) (variantGallery ??= {})[v.sku] = { gallery: own.map((u) => u.url), galleryAlts: own.map((u) => u.alt) }; }
    }
    let extra: Record<string, string | boolean> = {}; try { extra = JSON.parse(r.extra) as Record<string, string | boolean>; } catch { /* خالی */ }
    return { id: r.slug, uuid: r.id, title: r.title, category: r.cat_slug, categoryName: r.cat_title, seller: r.seller_slug, price: low.toString(), basePrice: r.price_rial.toString(), baseOnHand: variants.find((v) => v.isDefault)?.onHand ?? 0, baseReserved: variants.find((v) => v.isDefault)?.reserved ?? 0, baseAvailable: variants.find((v) => v.isDefault)?.available ?? 0, onHand: active.reduce((n, v) => n + v.onHand, 0), reserved: active.reduce((n, v) => n + v.reserved, 0), available: active.reduce((n, v) => n + v.available, 0), image: uploads.length ? uploads[0]!.url : r.image, gallery: gallery.length ? gallery : [r.image], galleryAlts, ready: !!r.ready, material: r.material, color: r.color, style: r.style,
      width: r.width_cm, height: r.height_cm, depth: r.depth_cm, stock: active.reduce((n, v) => n + v.available, 0), sku: (variants.find((v) => v.isDefault) ?? variants[0])?.sku ?? "", status: r.status, description: r.description,
      seoTitle: r.seo_title, seoDescription: r.seo_description, seoKeyword: r.seo_keyword, version: r.version, isSample: !!r.is_sample, variants, extra, ...(variantGallery ? { variantGallery } : {}) };
  });
}

/** فروشگاه عمومی: فقط منتشرشدهٔ فروشندهٔ فعال. وضعیت/نسخه/داخلی‌ها بیرون نمی‌روند. */
export async function publicCatalog(pool: Pool) {
  const rows = (await pool.query<PRow>(`${SELECT_P} WHERE p.status = 'published' AND s.status = 'active' ORDER BY p.published_at, p.created_at, p.id`)).rows;
  const products = (await assemble(pool, rows)).map(({ status: _s, version: _v, uuid: _u, seoKeyword: _k, extra: ex, baseOnHand: _b1, baseReserved: _b2, baseAvailable: _b3, onHand: _o, reserved: _r0, available: _a0, ...pub }) => ({ ...pub, extra: Object.fromEntries(Object.entries(ex).filter(([k]) => PUBLIC_EXTRA.includes(k))), variants: pub.variants.filter((v) => v.status === "active").map(({ id: _i, reserved: _r, status: _st, isDefault: _d, onHand: _oh, available, ...x }) => ({ ...x, stock: available })) }));
  const defs = await platformDefaults(pool);
  const sellers = (await pool.query<{ slug: string; name: string; city: string; kind: string; deposit_enabled: boolean; deposit_bp: number | null; shipping_rial: bigint }>("SELECT slug, name, city, kind, deposit_enabled, deposit_bp, shipping_rial FROM sellers_sellers WHERE status = 'active' ORDER BY (kind = 'platform'), name")).rows
    .map((x) => { const dep = effectiveDeposit({ kind: x.kind === "platform" ? "platform" : "third_party", deposit_enabled: x.deposit_enabled, deposit_bp: x.deposit_bp }, defs); const last = x.name.trim().split(/\s+/).pop() ?? x.name; return { id: x.slug, name: x.name, city: x.city, own: x.kind === "platform", deposit: dep.enabled && dep.bp !== null, rate: dep.enabled && dep.bp !== null ? dep.bp / 100 : 0, shipping: x.shipping_rial.toString(), initial: [...last][0] ?? "" }; });
  const categories = (await pool.query<{ slug: string; title: string }>("SELECT slug, title FROM catalog_categories WHERE status = 'active' ORDER BY position, slug")).rows;
  // طبقه‌بندی هر محصول (برند/برچسب/ویژگی) برای فیلتر سمت مشتری؛ فقط محصولات منتشرشدهٔ همین فهرست
  const byId = new Map(products.map((x: any) => [x.uuid ?? x.id, x] as const)); void byId;
  const tx2 = (await pool.query<any>("SELECT p.slug AS ps, b.slug AS bs, b.title AS bt FROM catalog_products p JOIN catalog_brands b ON b.id = p.brand_id WHERE p.status = 'published' AND b.status = 'active'")).rows;
  const tg = (await pool.query<any>("SELECT p.slug AS ps, t.slug AS ts FROM catalog_product_tags x JOIN catalog_tags t ON t.id = x.tag_id JOIN catalog_products p ON p.id = x.product_id WHERE p.status = 'published' ORDER BY t.slug")).rows;
  const av = (await pool.query<any>("SELECT p.slug AS ps, a.slug AS asl, v.value FROM catalog_attribute_values v JOIN catalog_attributes a ON a.id = v.attribute_id JOIN catalog_products p ON p.id = v.product_id WHERE p.status = 'published' AND a.filterable = 1")).rows;
  const enriched = products.map((x: any) => { const b = tx2.find((r) => r.ps === x.id); return { ...x, brand: b?.bs ?? null, brandName: b?.bt ?? null, tags: tg.filter((r) => r.ps === x.id).map((r) => r.ts as string), attrs: Object.fromEntries(av.filter((r) => r.ps === x.id).map((r) => [r.asl, r.value])) }; });
  return { products: enriched, sellers, categories, taxonomy: await publicTaxonomy(pool) };
}

export async function listFor(pool: Pool, p: Principal) {
  if (!p.isAdmin && !p.sellerIds.length) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  const rows = p.isAdmin ? (await pool.query<PRow>(`${SELECT_P} ORDER BY p.created_at DESC, p.id`)).rows
    : (await pool.query<PRow>(`${SELECT_P} WHERE p.seller_id IN (${p.sellerIds.map((_, i) => `$${i + 1}`).join(",")}) ORDER BY p.created_at DESC, p.id`, p.sellerIds)).rows;
  return assemble(pool, rows);
}

const notFound = () => new HttpError(404, "not_found", "پیدا نشد.");
async function ownedRow(q: Queryable, p: Principal, slug: string, lock = false): Promise<PRow> {
  // قفل فقط روی ردیف محصول (نه فروشنده/دسته که با JOIN می‌آیند)؛ FOR UPDATE OF در MariaDB نیست
  if (lock) await q.query("SELECT id FROM catalog_products WHERE slug = $1 FOR UPDATE", [slug]);
  const r = (await q.query<PRow>(`${SELECT_P} WHERE p.slug = $1`, [slug])).rows[0];
  // محصول دیگران و محصول ناموجود هر دو ۴۰۴ یکسان
  if (!r || (!p.isAdmin && !p.sellerIds.includes(r.seller_id))) throw notFound();
  return r;
}
export const getOne = async (pool: Pool, p: Principal, slug: string) => (await assemble(pool, [await ownedRow(pool, p, slug)]))[0]!;

/** قاعدهٔ سرور (نه رابط): فروشنده نمی‌تواند چیزی را «منتشر» کند؛ مگر محصولی که همین حالا منتشرشده و آن را ویرایش می‌کند. */
export function resolveStatus(p: Principal, current: string | null, requested: string): string {
  if (p.isAdmin) return requested;
  if (requested === "published") return current === "published" ? "published" : "pending";
  return requested;
}

const dupSku = () => new HttpError(409, "sku_taken", "این SKU برای فروشنده تکراری است.", { field: "sku" });
const isDup = (e: unknown) => (e as { code?: string }).code === "ER_DUP_ENTRY";

async function categoryId(q: Queryable, slug: string) { const c = (await q.query<{ id: string }>("SELECT id FROM catalog_categories WHERE slug = $1", [slug])).rows[0]; if (!c) throw new HttpError(400, "bad_category", "دستهٔ نامعتبر.", { field: "category" }); return c.id; }
const gal = (b: ProductInput) => JSON.stringify(b.gallery?.length ? b.gallery : [b.image]);

export async function createProduct(d: { pool: Pool }, p: Principal, input: unknown, requestId?: string): Promise<{ product: ProductDto; replayed: boolean }> {
  const b = ProductIn.parse(input);
  if (!p.isAdmin && !p.sellerIds.length) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  let sellerId: string;
  if (p.isAdmin) {
    if (!b.seller) throw new HttpError(400, "seller_required", "فروشنده را مشخص کن.", { field: "seller" });
    const s = (await d.pool.query<{ id: string }>("SELECT id FROM sellers_sellers WHERE slug = $1", [b.seller])).rows[0]; if (!s) throw new HttpError(400, "bad_seller", "فروشندهٔ نامعتبر.", { field: "seller" });
    sellerId = s.id;
  } else if (b.seller) {
    const s = (await d.pool.query<{ id: string }>("SELECT id FROM sellers_sellers WHERE slug = $1", [b.seller])).rows[0];
    if (!s || !p.sellerIds.includes(s.id)) throw notFound(); sellerId = s.id; // فروشندهٔ دیگر = ۴۰۴
  } else sellerId = p.sellerIds[0]!;

  const replay = async () => {
    if (!b.idempotencyKey) return null;
    const ex = (await d.pool.query<PRow>(`${SELECT_P} WHERE p.seller_id = $1 AND p.idempotency_key = $2`, [sellerId, b.idempotencyKey])).rows[0];
    return ex ? (await assemble(d.pool, [ex]))[0]! : null;
  };
  const prior = await replay(); if (prior) return { product: prior, replayed: true };
  const sku0 = b.sku ?? autoSku();
  const skus = [sku0, ...b.variants.map((v) => v.sku)]; if (new Set(skus).size !== skus.length) throw dupSku();

  const id = randomUUID(); const slug = b.slug ?? `p-${randomBytes(5).toString("hex")}`; const status = resolveStatus(p, null, b.status);
  if (status === "pending" || status === "published") { const iss = publishIssues({ ...b, sku: b.sku }); if (iss.length) throw incomplete(iss); }
  try {
    await tx(d.pool, async (q) => {
      const cat = await categoryId(q, b.category);
      await q.query(`INSERT INTO catalog_products(id, seller_id, slug, title, category_id, status, price_rial, image, gallery, material, color, style, width_cm, height_cm, depth_cm, ready, description, seo_title, seo_description, seo_keyword, extra, idempotency_key, created_by, published_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23, ${status === "published" ? "UTC_TIMESTAMP(6)" : "NULL"})`,
        [id, sellerId, slug, b.title, cat, status, BigInt(b.price), b.image, gal(b), b.material, b.color, b.style, b.width, b.height, b.depth, b.ready, b.description, b.seoTitle, b.seoDescription, b.seoKeyword, JSON.stringify(b.extra), b.idempotencyKey ?? null, p.userId]);
      const all = [{ name: "پیش‌فرض", sku: sku0, price: null as string | null | undefined, stock: b.onHand, def: true }, ...b.variants.map((v) => ({ name: v.name, sku: v.sku, price: v.price, stock: v.onHand, def: false }))];
      let pos = 0;
      for (const v of all) {
        const vid = randomUUID();
        await q.query("INSERT INTO catalog_variants(id, product_id, seller_id, sku, name, price_rial, position, is_default) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [vid, id, sellerId, v.sku, v.name, v.price ? BigInt(v.price) : null, pos++, v.def]);
        await stock.createStock(q, vid, v.stock, { actor: p.userId, ref: `product:${slug}` });
      }
      await audit(q, { actor: p.userId, action: "catalog.product_created", entity: "product", entityId: id, after: { slug, status, seller: sellerId, price: b.price }, requestId });
    });
  } catch (e) {
    if (isDup(e)) {
      const msg = String((e as Error).message);
      if (/idem/.test(msg)) { const again = await replay(); if (again) return { product: again, replayed: true }; }
      if (/uq_catalog_variants_sku/.test(msg)) throw dupSku();
      if (/uq_catalog_products_slug/.test(msg)) throw new HttpError(409, "slug_taken", "این نامک قبلاً استفاده شده است.", { field: "slug" });
    }
    throw e;
  }
  return { product: await getOne(d.pool, p, slug), replayed: false };
}

export async function updateProduct(d: { pool: Pool }, p: Principal, slug: string, input: unknown, requestId?: string): Promise<ProductDto> {
  const b = ProductIn.parse(input);
  if (b.version === undefined) throw new HttpError(400, "version_required", "شمارهٔ نسخه لازم است.", { field: "version" });
  if (b.slug && b.slug !== slug) throw new HttpError(400, "slug_immutable", "نامک پس از ساخت تغییر نمی‌کند.", { field: "slug" });
  try {
    await tx(d.pool, async (q) => {
      const cur = await ownedRow(q, p, slug, true);
      if (b.seller && b.seller !== cur.seller_slug) throw new HttpError(400, "seller_immutable", "فروشندهٔ محصول تغییر نمی‌کند.", { field: "seller" });
      if (cur.version !== b.version) throw new HttpError(409, "version_conflict", "این محصول در این فاصله تغییر کرده است؛ صفحه را تازه کن.", { current: cur.version });
      const status = resolveStatus(p, cur.status, b.status); const cat = await categoryId(q, b.category);
      const vs = (await q.query<{ id: string; is_default: boolean; sku: string }>("SELECT id, is_default, sku FROM catalog_variants WHERE product_id = $1 ORDER BY position, id", [cur.id])).rows;
      const def = vs.find((v) => v.is_default)!;
      const sku1 = b.sku ?? def.sku; { const all = [sku1, ...b.variants.map((v) => v.sku)]; if (new Set(all).size !== all.length) throw dupSku(); }
      if (status === "pending" || status === "published") { const iss = publishIssues({ ...b, sku: sku1 }); if (iss.length) throw incomplete(iss); }
      await q.query(`UPDATE catalog_products SET title=$2, category_id=$3, status=$4, price_rial=$5, image=$6, gallery=$7, material=$8, color=$9, style=$10, width_cm=$11, height_cm=$12, depth_cm=$13, ready=$14, description=$15, seo_title=$16, seo_description=$17, seo_keyword=$18, extra=$19,
        version = version + 1, updated_at = UTC_TIMESTAMP(6), published_at = ${status === "published" ? "COALESCE(published_at, UTC_TIMESTAMP(6))" : "published_at"} WHERE id = $1`,
        [cur.id, b.title, cat, status, BigInt(b.price), b.image, gal(b), b.material, b.color, b.style, b.width, b.height, b.depth, b.ready, b.description, b.seoTitle, b.seoDescription, b.seoKeyword, JSON.stringify(b.extra)]);
      // موجودی با «مقدار دیده‌شدهٔ فرم» کنترل می‌شود: اگر فرم موجودی را عوض نکرده (onHand == seenOnHand) هیچ‌چیز نوشته نمی‌شود؛
      // اگر عوض کرده، فقط وقتی اعمال می‌شود که موجودی فعلی (زیر قفل ردیف) هنوز همان مقدار دیده‌شده باشد، وگرنه ۴۰۹.
      const guardedSet = async (qq: typeof q, variantId: string, target: number, seen: number | undefined) => {
        if (seen === undefined) throw new HttpError(400, "seen_on_hand_required", "مقدار موجودیِ دیده‌شده در فرم لازم است.", { field: "seenOnHand" });
        if (target === seen) return;
        const row = (await qq.query<{ on_hand: number }>("SELECT on_hand FROM inventory_stock WHERE variant_id = $1 FOR UPDATE", [variantId])).rows[0];
        if (!row) throw notFound();
        if (row.on_hand !== seen) throw new HttpError(409, "stock_conflict", "موجودی در این فاصله تغییر کرده است؛ صفحه را تازه کن.", { field: "stock", current: row.on_hand });
        await stock.setOnHand(qq, variantId, target, { actor: p.userId, ref: `product:${slug}` });
      };
      const keep = new Set<string>([def.id]);
      // SKU‌ها را ابتدا موقتاً جابه‌جا نمی‌کنیم؛ یکتایی را خود قید پایگاه داده (با خطای ۴۰۹) تضمین می‌کند
      await q.query("UPDATE catalog_variants SET sku = $2, status = 'active' WHERE id = $1", [def.id, sku1]);
      await guardedSet(q, def.id, b.onHand, b.seenOnHand);
      let pos = 1;
      for (const v of b.variants) {
        const ex = v.id ? vs.find((x) => x.id === v.id && !x.is_default) : undefined;
        if (v.id && !ex) throw notFound(); // شناسهٔ تنوع متعلق به محصول دیگر
        if (ex) {
          keep.add(ex.id);
          await q.query("UPDATE catalog_variants SET sku=$2, name=$3, price_rial=$4, position=$5, status='active' WHERE id=$1", [ex.id, v.sku, v.name, v.price ? BigInt(v.price) : null, pos++]);
          await guardedSet(q, ex.id, v.onHand, v.seenOnHand);
        } else {
          const vid = randomUUID();
          await q.query("INSERT INTO catalog_variants(id, product_id, seller_id, sku, name, price_rial, position, is_default) VALUES ($1,$2,$3,$4,$5,$6,$7,0)", [vid, cur.id, cur.seller_id, v.sku, v.name, v.price ? BigInt(v.price) : null, pos++]);
          await stock.createStock(q, vid, v.onHand, { actor: p.userId, ref: `product:${slug}` }); keep.add(vid);
        }
      }
      // تنوع حذف‌شده از فرم: غیرفعال می‌شود (سفارش‌های آینده/گذشته ممکن است به آن ارجاع بدهند)، حذف فیزیکی نه
      for (const v of vs) if (!keep.has(v.id)) await q.query("UPDATE catalog_variants SET status = 'disabled' WHERE id = $1", [v.id]);
      await audit(q, { actor: p.userId, action: "catalog.product_updated", entity: "product", entityId: cur.id, before: { status: cur.status, price: cur.price_rial.toString(), version: cur.version }, after: { status, price: b.price }, requestId });
    });
  } catch (e) {
    if (isDup(e) && /uq_catalog_variants_sku/.test(String((e as Error).message))) throw dupSku();
    if (e instanceof stock.StockError) throw new HttpError(409, "stock_conflict", "موجودی نمی‌تواند کمتر از مقدار رزروشده شود.", { field: "stock" });
    throw e;
  }
  return getOne(d.pool, p, slug);
}

export async function setStatus(d: { pool: Pool }, p: Principal, slug: string, status: string, version: number, requestId?: string): Promise<ProductDto> {
  if (!["draft", "pending", "published", "archived"].includes(status)) throw new HttpError(400, "validation_error", "وضعیت نامعتبر.", { field: "status" });
  await tx(d.pool, async (q) => {
    const cur = await ownedRow(q, p, slug, true);
    if (cur.version !== version) throw new HttpError(409, "version_conflict", "این محصول در این فاصله تغییر کرده است؛ صفحه را تازه کن.", { current: cur.version });
    const next = resolveStatus(p, cur.status, status);
    if (next === "pending" || next === "published") { const dv = (await q.query<{ sku: string }>("SELECT sku FROM catalog_variants WHERE product_id = $1 AND is_default = 1", [cur.id])).rows[0]; const iss = publishIssues({ price: cur.price_rial.toString(), sku: dv?.sku, material: cur.material, width: cur.width_cm, height: cur.height_cm, depth: cur.depth_cm }); if (iss.length) throw incomplete(iss); }
    await q.query(`UPDATE catalog_products SET status = $2, version = version + 1, updated_at = UTC_TIMESTAMP(6), published_at = ${next === "published" ? "COALESCE(published_at, UTC_TIMESTAMP(6))" : "published_at"} WHERE id = $1`, [cur.id, next]);
    await audit(q, { actor: p.userId, action: "catalog.product_status", entity: "product", entityId: cur.id, before: { status: cur.status }, after: { status: next }, requestId });
  });
  return getOne(d.pool, p, slug);
}

export async function adjustStock(d: { pool: Pool }, p: Principal, slug: string, input: { sku: string; delta: number; reason?: string }, requestId?: string): Promise<ProductDto> {
  await tx(d.pool, async (q) => {
    const cur = await ownedRow(q, p, slug, false);
    const v = (await q.query<{ id: string }>("SELECT id FROM catalog_variants WHERE product_id = $1 AND sku = $2 AND status = 'active'", [cur.id, input.sku])).rows[0];
    if (!v) throw notFound();
    try { await stock.adjust(q, v.id, input.delta, { actor: p.userId, reason: input.reason ?? "تعدیل موجودی", ref: `product:${slug}` }); }
    catch (e) { if (e instanceof stock.StockError) throw new HttpError(409, "stock_conflict", e.message, { field: "stock" }); throw e; }
    await audit(q, { actor: p.userId, action: "catalog.stock_adjusted", entity: "variant", entityId: v.id, after: { delta: input.delta, sku: input.sku }, requestId });
  });
  return getOne(d.pool, p, slug);
}


/** تعیین مقدار مطلق موجودی فیزیکی با کنترل اتمی «مقدار دیده‌شده»: فقط اگر موجودی فعلی هنوز seenOnHand باشد. */
export async function setStockGuarded(d: { pool: Pool }, p: Principal, slug: string, input: { sku: string; onHand: number; seenOnHand: number; reason?: string }, requestId?: string): Promise<ProductDto> {
  await tx(d.pool, async (q) => {
    const cur = await ownedRow(q, p, slug, false);
    const v = (await q.query<{ id: string }>("SELECT id FROM catalog_variants WHERE product_id = $1 AND sku = $2 AND status = 'active'", [cur.id, input.sku])).rows[0];
    if (!v) throw notFound();
    const row = (await q.query<{ on_hand: number }>("SELECT on_hand FROM inventory_stock WHERE variant_id = $1 FOR UPDATE", [v.id])).rows[0];
    if (!row) throw notFound();
    if (row.on_hand !== input.seenOnHand) throw new HttpError(409, "stock_conflict", "موجودی در این فاصله تغییر کرده است؛ صفحه را تازه کن.", { field: "stock", current: row.on_hand });
    try { await stock.setOnHand(q, v.id, input.onHand, { actor: p.userId, reason: input.reason ?? "تنظیم موجودی (صفحهٔ موجودی)", ref: `product:${slug}` }); }
    catch (e) { if (e instanceof stock.StockError) throw new HttpError(409, "stock_conflict", e.message, { field: "stock" }); throw e; }
    await audit(q, { actor: p.userId, action: "catalog.stock_set", entity: "variant", entityId: v.id, before: { onHand: row.on_hand }, after: { onHand: input.onHand, sku: input.sku }, requestId });
  });
  return getOne(d.pool, p, slug);
}
