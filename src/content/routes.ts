import { auditList, customerDetail, customersList, usersList } from "../reports/admin-lists.js";
import { getRevision, listRevisions, previewDraft, restoreRevision } from "./revisions.js";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Deps, Principal } from "../iam/service.js";
import { HttpError } from "../iam/service.js";
import * as c from "./service.js";
import { listSettings, putSetting } from "../settings/service.js";
import { readiness, storageTest } from "./readiness.js";
import { salesReport } from "../reports/service.js";

export function registerContentApi(app: FastifyInstance, d: Deps, g: { needUser: (req: FastifyRequest) => Principal; needAdmin: (req: FastifyRequest) => Principal }) {
  const P = d.pool; const par = (req: FastifyRequest, k = "id") => (req.params as Record<string, string>)[k]!; const qs = (req: FastifyRequest) => req.query as Record<string, string | undefined>;
  const created = (r: FastifyRequest) => r.id;
  // ── عمومی ──
  app.get("/api/content/articles", async (req) => ({ articles: await c.listArticlesPublic(P, qs(req).category) }));
  app.get("/api/content/articles/:slug", async (req) => c.getArticlePublic(P, c.slugParam(par(req, "slug"))));
  app.get("/api/content/articles/:slug/comments", async (req) => ({ comments: await c.listCommentsPublic(P, c.slugParam(par(req, "slug"))) }));
  app.post("/api/content/articles/:slug/comments", async (req, reply) => reply.code(201).send(await c.postComment(P, g.needUser(req), c.slugParam(par(req, "slug")), req.body)));
  app.get("/api/content/pages/:slug", async (req) => c.getPagePublic(P, c.slugParam(par(req, "slug"))));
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
  app.get("/api/admin/content/:kind/:id/revisions", async (req) => ({ revisions: await listRevisions(P, A(req), par(req, "kind"), par(req)) }));
  app.get("/api/admin/content/:kind/:id/revisions/:version", async (req) => getRevision(P, A(req), par(req, "kind"), par(req), Number(par(req, "version"))));
  app.post("/api/admin/content/:kind/:id/revisions/:version/restore", async (req) => restoreRevision(P, A(req), par(req, "kind"), par(req), Number(par(req, "version")), created(req)));
  app.get("/api/admin/content/:kind/:id/preview", async (req, reply) => reply.header("cache-control", "no-store").header("x-robots-tag", "noindex, nofollow").send(await previewDraft(P, A(req), par(req, "kind"), par(req))));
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
  app.get("/api/admin/reports/sales", async (req) => salesReport(P, A(req), req.query));
  app.get("/api/admin/health", async (req) => { A(req); let db = false; try { await P.query("SELECT 1"); db = true; } catch { /* گزارش می‌شود */ } return { api: { ok: true, env: d.cfg.APP_ENV }, db: { ok: db }, at: new Date().toISOString() }; });
  app.get("/api/admin/audit", async (req) => auditList(P, A(req), req.query));
  app.get("/api/admin/users", async (req) => usersList(P, A(req)));
  app.get("/api/admin/customers", async (req) => customersList(P, A(req)));
  app.get("/api/admin/customers/:id", async (req) => customerDetail(P, A(req), par(req)));
  app.get("/api/admin/readiness", async (req) => { A(req); return readiness(P, d.cfg); });
  app.post("/api/admin/readiness/storage-test", async (req) => { A(req); return storageTest(d.cfg); });
  app.get("/api/admin/settings", async (req) => ({ settings: await listSettings(P, A(req)) }));
  app.put("/api/admin/settings/:key", async (req) => putSetting(P, A(req), par(req, "key"), req.body, created(req)));
  // ── گزارش (مدیر: همه/هر فروشنده؛ فروشنده: فقط خودش) ──
  app.get("/api/reports/sales", async (req) => c.salesReport(P, g.needUser(req), req.query));
}
