import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { HttpError, type Deps, type Principal } from "../iam/service.js";
import * as gallery from "./gallery.js";
import * as messages from "./messages.js";
import * as site from "./siteconfig.js";
import * as imp from "./importexport.js";
import * as sub from "./subscriptions.js";

interface Guards { needUser(req: FastifyRequest): Principal; needAdmin(req: FastifyRequest): Principal }
const slugOf = (req: FastifyRequest) => { const s = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80).safeParse((req.params as { slug: string }).slug); if (!s.success) throw new HttpError(404, "not_found", "پیدا نشد."); return s.data; };
const par = (req: FastifyRequest, k: string) => String((req.params as Record<string, string>)[k] ?? "");
const origin = (d: Deps) => (process.env.PUBLIC_ORIGIN ?? d.cfg.ALLOWED_ORIGINS.split(",")[0] ?? "http://localhost:3000").replace(/\/$/, "");

export function registerPlatformApi(app: FastifyInstance, d: Deps, g: Guards) {
  const P = d.pool;
  // ── گالری ──
  app.get("/api/catalog/products/:slug/images", async (req, reply) => { reply.header("cache-control", "no-store"); return gallery.publicImages(P, slugOf(req)); });
  app.get("/api/panel/products/:slug/images", async (req) => gallery.productImages(d, g.needUser(req), slugOf(req)));
  app.post("/api/panel/products/:slug/images", { bodyLimit: 3 * 1024 * 1024 }, async (req, reply) => reply.code(201).send(await gallery.addImage(d, g.needUser(req), slugOf(req), req.body, req.id)));
  app.put("/api/panel/products/:slug/images/order", async (req) => gallery.reorder(d, g.needUser(req), slugOf(req), req.body, req.id));
  app.patch("/api/panel/products/:slug/images/:imageId", async (req) => gallery.setAlt(d, g.needUser(req), slugOf(req), par(req, "imageId"), req.body, req.id));
  app.delete("/api/panel/products/:slug/images/:imageId", async (req) => gallery.removeImage(d, g.needUser(req), slugOf(req), par(req, "imageId"), req.id));
  // ── پیام‌ها ──
  app.post("/api/messages", async (req, reply) => reply.code(201).send(await messages.startConversation(P, g.needUser(req), req.body, req.id)));
  app.get("/api/messages", async (req) => messages.listFor(P, g.needUser(req), "customer", undefined, Number((req.query as { page?: string }).page ?? 1)));
  app.get("/api/seller/:sid/messages", async (req) => messages.listFor(P, g.needUser(req), "seller", par(req, "sid"), Number((req.query as { page?: string }).page ?? 1)));
  app.get("/api/messages/unread", async (req) => { const q = z.object({ seller: z.string().uuid().optional() }).safeParse(req.query); return messages.unreadFor(P, g.needUser(req), q.success ? q.data.seller : undefined); });
  app.get("/api/messages/:id", async (req) => messages.openConversation(P, g.needUser(req), par(req, "id"), req.query as { limit?: string; before?: string }));
  app.post("/api/messages/:id/reply", async (req, reply) => reply.code(201).send(await messages.reply(P, g.needUser(req), par(req, "id"), req.body, req.id)));
  app.post("/api/messages/:id/close", async (req) => messages.setClosed(P, g.needUser(req), par(req, "id"), z.object({ closed: z.boolean() }).strict().parse(req.body).closed));
  // ── سئو و ظاهر ──
  app.get("/api/site-config/appearance", async (_req, reply) => { reply.header("cache-control", "no-store"); return site.readConfig(P, "appearance"); });
  app.get("/api/admin/site-config/:key", async (req) => { g.needAdmin(req); return site.readConfig(P, par(req, "key")); });
  app.put("/api/admin/site-config/:key", async (req) => site.writeConfig(P, g.needAdmin(req), par(req, "key"), req.body, req.id));
  app.post("/api/admin/seo/bulk-fill", async (req) => site.bulkFillSeoTitle(P, g.needAdmin(req), req.body, req.id));
  const allow = () => d.cfg.APP_ENV !== "production" ? process.env.NEXT_PUBLIC_ALLOW_INDEX === "1" : process.env.NEXT_PUBLIC_ALLOW_INDEX === "1";
  app.get("/api/admin/platform/overview", async (req, reply) => reply.header("cache-control", "no-store").send(await site.platformOverview(P, g.needAdmin(req), allow(), origin(d))));
  app.get("/api/site/permalinks", async (_req, reply) => reply.header("cache-control", "no-store").send(site.permalinkContract()));
  app.get("/api/site/public-config", async (_req, reply) => reply.header("cache-control", "no-store").send(await site.publicConfig(P)));
  app.get("/api/site/sitemap-entries", async (_req, reply) => reply.header("cache-control", "no-store").send(await site.sitemapEntries(P, allow(), origin(d))));
  app.get("/api/seo/robots.txt", async (_req, reply) => reply.header("content-type", "text/plain; charset=utf-8").send(await site.robotsText(P, allow(), origin(d))));
  app.get("/api/seo/sitemap.xml", async (_req, reply) => { const x = await site.sitemapXml(P, allow(), origin(d)); if (x === null) return reply.code(404).send({ error: { code: "not_found", message: "نقشهٔ سایت در حالت بسته فعال نیست." } }); return reply.header("content-type", "application/xml; charset=utf-8").send(x); });
  // ── درون‌ریزی/برون‌بری ──
  app.get("/api/seller/:sid/export/variants.csv", async (req, reply) => reply.header("content-type", "text/csv; charset=utf-8").header("content-disposition", "attachment; filename=variants.csv").send(await imp.exportCsv(P, g.needUser(req), par(req, "sid"))));
  app.post("/api/seller/:sid/import/preview", { bodyLimit: 512 * 1024 }, async (req) => imp.preview(P, g.needUser(req), par(req, "sid"), req.body, req.id));
  app.post("/api/seller/:sid/import/:job/apply", async (req) => imp.apply(P, g.needUser(req), par(req, "sid"), par(req, "job"), req.body, req.id));
  // ── درون‌ریزی/برون‌بری نسخهٔ مدیر: دامنه همیشه یک فروشندهٔ صریح و موجود؛ مجوز فقط admin؛ هر اعمال با نام مدیر ممیزی می‌شود ──
  const asSeller = async (req: FastifyRequest): Promise<Principal> => {
    const a = g.needAdmin(req), sid = par(req, "sid");
    if (!z.string().uuid().safeParse(sid).success || !(await P.query("SELECT 1 FROM sellers_sellers WHERE id = $1", [sid])).rows[0]) throw new HttpError(404, "not_found", "فروشنده پیدا نشد.");
    return { ...a, sellerIds: [sid] }; // فقط همین فروشنده؛ مدیر بدون انتخاب فروشنده هیچ دامنه‌ای ندارد
  };
  app.get("/api/admin/sellers/:sid/export/variants.csv", async (req, reply) => reply.header("content-type", "text/csv; charset=utf-8").header("content-disposition", "attachment; filename=variants.csv").send(await imp.exportCsv(P, await asSeller(req), par(req, "sid"))));
  app.post("/api/admin/sellers/:sid/import/preview", { bodyLimit: 512 * 1024 }, async (req) => imp.preview(P, await asSeller(req), par(req, "sid"), req.body, req.id));
  app.post("/api/admin/sellers/:sid/import/:job/apply", async (req) => imp.apply(P, await asSeller(req), par(req, "sid"), par(req, "job"), req.body, req.id));
  // ── اشتراک (sandbox) ──
  app.get("/api/admin/subscription/plans", async (req) => sub.listPlans(P, g.needAdmin(req)));
  app.post("/api/admin/subscription/plans", async (req, reply) => reply.code(201).send(await sub.createPlan(P, g.needAdmin(req), req.body, req.id)));
  app.post("/api/admin/subscription/plans/:id/status", async (req) => sub.setPlanStatus(P, g.needAdmin(req), par(req, "id"), req.body, req.id));
  app.post("/api/admin/sellers/:sid/subscription", async (req, reply) => reply.code(201).send(await sub.startSubscription(P, g.needAdmin(req), par(req, "sid"), req.body, req.id)));
  app.post("/api/admin/subscription/invoices/:id/sandbox-pay", async (req) => sub.sandboxPay(P, g.needAdmin(req), par(req, "id"), req.id));
  app.post("/api/admin/subscription/renew-due", async (req) => { g.needAdmin(req); return sub.renewDue(P); });
  app.get("/api/seller/:sid/subscription", async (req) => sub.sellerView(P, g.needUser(req), par(req, "sid")));
  app.post("/api/seller/:sid/subscription/cancel", async (req) => sub.cancel(P, g.needUser(req), par(req, "sid"), req.id));
}
