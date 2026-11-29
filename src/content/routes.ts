import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Deps, Principal } from "../iam/service.js";
import { HttpError } from "../iam/service.js";
import * as c from "./service.js";
import { listSettings, putSetting } from "../settings/service.js";
import { readiness } from "./readiness.js";

export function registerContentApi(app: FastifyInstance, d: Deps, g: { needUser: (req: FastifyRequest) => Principal; needAdmin: (req: FastifyRequest) => Principal }) {
  const P = d.pool; const par = (req: FastifyRequest, k = "id") => (req.params as Record<string, string>)[k]!; const qs = (req: FastifyRequest) => req.query as Record<string, string | undefined>;
  const created = (r: FastifyRequest) => r.id;
  // ── عمومی ──
  app.get("/api/content/articles", async (req) => ({ articles: await c.listArticlesPublic(P, qs(req).category) }));
  app.get("/api/content/articles/:slug", async (req) => c.getArticlePublic(P, par(req, "slug")));
  app.get("/api/content/articles/:slug/comments", async (req) => ({ comments: await c.listCommentsPublic(P, par(req, "slug")) }));
  app.post("/api/content/articles/:slug/comments", async (req, reply) => reply.code(201).send(await c.postComment(P, g.needUser(req), par(req, "slug"), req.body)));
  app.get("/api/content/pages/:slug", async (req) => c.getPagePublic(P, par(req, "slug")));
  app.get("/api/content/menus/:location", async (req) => c.getMenu(P, par(req, "location")));
  app.get("/api/seo/resolve", async (req) => { const r = await c.resolveRedirect(P, qs(req).path ?? ""); if (!r) throw new HttpError(404, "not_found", "ریدایرکتی ثبت نشده است."); return r; });
  app.post("/api/seo/404", async (req) => c.record404(P, req.body));
  app.get("/api/seo/sitemap", async () => c.sitemapData(P));
  app.post("/api/contact", async (req, reply) => reply.code(201).send(await c.sendContact(P, req.principal ?? null, req.body)));
  app.get("/api/files/media/:id", async (req, reply) => { const m = await c.readMedia(d, par(req)); return reply.header("content-type", m.mime).header("x-content-type-options", "nosniff").header("cache-control", "public, max-age=300").send(m.data); });
  // ── مدیر ──
  const A = (req: FastifyRequest) => g.needAdmin(req);
  app.get("/api/admin/content/authors", async (req) => { A(req); return { authors: await c.listAuthors(P, true) }; });
  app.post("/api/admin/content/authors", async (req, reply) => reply.code(201).send(await c.createAuthor(P, A(req), req.body, created(req))));
  app.get("/api/admin/content/articles", async (req) => ({ articles: await c.listArticlesAdmin(P, A(req)) }));
  app.post("/api/admin/content/articles", async (req, reply) => reply.code(201).send(await c.createArticle(P, A(req), req.body, created(req))));
  app.get("/api/admin/content/articles/:id", async (req) => c.getArticleAdmin(P, A(req), par(req)));
  app.put("/api/admin/content/articles/:id", async (req) => c.updateArticle(P, A(req), par(req), req.body, created(req)));
  app.get("/api/admin/content/pages", async (req) => ({ pages: await c.listPagesAdmin(P, A(req)) }));
  app.post("/api/admin/content/pages", async (req, reply) => reply.code(201).send(await c.createPage(P, A(req), req.body, created(req))));
  app.get("/api/admin/content/pages/:id", async (req) => c.getPageAdmin(P, A(req), par(req)));
  app.put("/api/admin/content/pages/:id", async (req) => c.updatePage(P, A(req), par(req), req.body, created(req)));
  app.get("/api/admin/content/comments", async (req) => ({ comments: await c.listCommentsAdmin(P, A(req), qs(req).status) }));
  app.post("/api/admin/content/comments/:id/moderate", async (req) => c.moderateComment(P, A(req), par(req), req.body, created(req)));
  app.put("/api/admin/content/menus/:location", async (req) => c.setMenu(P, A(req), par(req, "location"), req.body, created(req)));
  app.post("/api/admin/content/publish-due", async (req) => { A(req); return c.publishDue(P); });
  app.get("/api/admin/seo/redirects", async (req) => ({ redirects: await c.listRedirects(P, A(req)) }));
  app.post("/api/admin/seo/redirects", async (req, reply) => reply.code(201).send(await c.createRedirect(P, A(req), req.body, created(req))));
  app.post("/api/admin/seo/redirects/:id/active", async (req) => c.setRedirectActive(P, A(req), par(req), req.body, created(req)));
  app.get("/api/admin/seo/404", async (req) => ({ items: await c.list404(P, A(req)) }));
  app.post("/api/admin/seo/404/status", async (req) => c.set404Status(P, A(req), req.body, created(req)));
  app.post("/api/admin/media", { bodyLimit: 3 * 1024 * 1024 }, async (req, reply) => reply.code(201).send(await c.uploadMedia(d, A(req), req.body, created(req))));
  app.get("/api/admin/media", async (req) => ({ media: await c.listMedia(P, A(req)) }));
  app.put("/api/admin/media/:id", async (req) => c.updateMediaAlt(P, A(req), par(req), req.body));
  app.get("/api/admin/contact-messages", async (req) => ({ messages: await c.listContacts(P, A(req), qs(req).status) }));
  app.post("/api/admin/contact-messages/:id/handle", async (req) => c.handleContact(P, A(req), par(req), req.body, created(req)));
  app.get("/api/admin/readiness", async (req) => { A(req); return readiness(P, d.cfg); });
  app.get("/api/admin/settings", async (req) => ({ settings: await listSettings(P, A(req)) }));
  app.put("/api/admin/settings/:key", async (req) => putSetting(P, A(req), par(req, "key"), req.body, created(req)));
  // ── گزارش (مدیر: همه/هر فروشنده؛ فروشنده: فقط خودش) ──
  app.get("/api/reports/sales", async (req) => c.salesReport(P, g.needUser(req), req.query));
}
