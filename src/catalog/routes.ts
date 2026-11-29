import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { HttpError, type Deps, type Principal } from "../iam/service.js";
import { platformDefaults, termsView, type SellerRow } from "../sellers/terms.js";
import { adminTaxonomy, assignToProduct, createItem, deleteItem, filterProducts, Kinds, productTaxonomy, publicTaxonomy, updateItem, type Kind } from "./taxonomy.js";
import { adjustStock, createProduct, getOne, listFor, publicCatalog, setStatus, setStockGuarded, updateProduct } from "./service.js";

interface Guards { needUser(req: FastifyRequest): Principal }

/** مسیرهای کاتالوگ: عمومی (فقط منتشرشده) و پنل (محدود به نقش و مالکیت). مالکیت هر محصول در سرویس بررسی می‌شود، نه در رابط. */
export function registerCatalogApi(app: FastifyInstance, d: Deps, g: Guards) {
  // ── طبقه‌بندی و فیلتر عمومی ──
  app.get("/api/catalog/taxonomy", async (_req, reply) => { reply.header("cache-control", "no-store"); return publicTaxonomy(d.pool); });
  app.get("/api/catalog/products", async (req, reply) => { reply.header("cache-control", "no-store"); return filterProducts(d.pool, req.query); });
  const kindOf = (req: FastifyRequest): Kind => { const k = (req.params as { kind: string }).kind; if (!(k in Kinds)) throw new HttpError(404, "not_found", "پیدا نشد."); return k as Kind; };
  const uid = (req: FastifyRequest) => { const x = z.string().uuid().safeParse((req.params as { id: string }).id); if (!x.success) throw new HttpError(404, "not_found", "پیدا نشد."); return x.data; };
  app.get("/api/admin/catalog/taxonomy", async (req) => adminTaxonomy(d.pool, g.needUser(req)));
  app.post("/api/admin/catalog/:kind", async (req, reply) => reply.code(201).send(await createItem(d.pool, g.needUser(req), kindOf(req), req.body, req.id)));
  app.put("/api/admin/catalog/:kind/:id", async (req) => updateItem(d.pool, g.needUser(req), kindOf(req), uid(req), req.body, req.id));
  app.delete("/api/admin/catalog/:kind/:id", async (req) => deleteItem(d.pool, g.needUser(req), kindOf(req), uid(req), req.id));
  app.get("/api/admin/catalog/products/:slug/taxonomy", async (req) => { const p = g.needUser(req); if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); return productTaxonomy(d.pool, String((req.params as { slug: string }).slug)); });
  app.put("/api/admin/catalog/products/:slug/taxonomy", async (req) => assignToProduct(d.pool, g.needUser(req), String((req.params as { slug: string }).slug), req.body, req.id));
  app.get("/api/catalog", async (_req, reply) => { reply.header("cache-control", "no-store"); return publicCatalog(d.pool); });

  app.get("/api/panel/bootstrap", async (req) => {
    const p = g.needUser(req);
    if (!p.isAdmin && !p.sellerIds.length) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
    const products = await listFor(d.pool, p);
    const mine = p.sellerIds.length ? (await d.pool.query<{ slug: string }>(`SELECT slug FROM sellers_sellers WHERE id IN (${p.sellerIds.map((_, i) => `$${i + 1}`).join(",")}) ORDER BY slug`, p.sellerIds)).rows.map((r) => r.slug) : [];
    const categories = (await d.pool.query<{ slug: string; title: string }>("SELECT slug, title FROM catalog_categories ORDER BY position, slug")).rows;
    // مدیر همهٔ فروشندگان را می‌بیند؛ فروشنده فقط فروشندهٔ خودش را (شرایط مالی دیگران نشت نمی‌کند)
    const sr = p.isAdmin ? (await d.pool.query<SellerRow>("SELECT id, slug, name, city, kind, status, commission_bp, deposit_enabled, deposit_bp, subscription_state, shipping_rial FROM sellers_sellers ORDER BY kind DESC, slug")).rows
      : p.sellerIds.length ? (await d.pool.query<SellerRow>(`SELECT id, slug, name, city, kind, status, commission_bp, deposit_enabled, deposit_bp, subscription_state, shipping_rial FROM sellers_sellers WHERE id IN (${p.sellerIds.map((_, i) => `$${i + 1}`).join(",")}) ORDER BY slug`, p.sellerIds)).rows : [];
    const defaults = await platformDefaults(d.pool);
    const sellers = sr.map((s) => ({ id: s.id, slug: s.slug, name: s.name, city: s.city, kind: s.kind, status: s.status, shippingRial: String(s.shipping_rial), terms: termsView(s, defaults) }));
    return { scope: p.isAdmin ? "admin" : "seller", mySeller: mine[0] ?? null, mySellers: mine, products, categories, sellers, defaults };
  });

  const Slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);
  const slugOf = (req: FastifyRequest) => { const s = Slug.safeParse((req.params as { slug: string }).slug); if (!s.success) throw new HttpError(404, "not_found", "پیدا نشد."); return s.data; };

  app.get("/api/panel/products/:slug", async (req) => ({ product: await getOne(d.pool, g.needUser(req), slugOf(req)) }));
  app.post("/api/panel/products", async (req, reply) => {
    const r = await createProduct(d, g.needUser(req), req.body, req.id);
    return reply.code(r.replayed ? 200 : 201).send({ product: r.product, replayed: r.replayed });
  });
  app.patch("/api/panel/products/:slug", async (req) => ({ product: await updateProduct(d, g.needUser(req), slugOf(req), req.body, req.id) }));
  const Status = z.object({ status: z.enum(["draft", "pending", "published", "archived"]), version: z.number().int().positive() }).strict();
  app.post("/api/panel/products/:slug/status", async (req) => { const p = g.needUser(req); const b = Status.parse(req.body); return { product: await setStatus(d, p, slugOf(req), b.status, b.version, req.id) }; });
  const Adj = z.object({ sku: z.string().min(1).max(60), delta: z.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0), reason: z.string().max(120).optional() }).strict();
  const SetStock = z.object({ sku: z.string().min(1).max(60), onHand: z.number().int().min(0).max(1_000_000), seenOnHand: z.number().int().min(0).max(1_000_000), reason: z.string().max(120).optional() }).strict();
  app.put("/api/panel/products/:slug/stock", async (req) => { const p = g.needUser(req); const b = SetStock.parse(req.body); return { product: await setStockGuarded(d, p, slugOf(req), b, req.id) }; });
  app.post("/api/panel/products/:slug/stock", async (req) => { const p = g.needUser(req); const b = Adj.parse(req.body); return { product: await adjustStock(d, p, slugOf(req), b, req.id) }; });
}
