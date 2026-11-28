import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Deps, Principal } from "../iam/service.js";
import { HttpError } from "../iam/service.js";
import { acceptTerms, adminDecision, adminDetail, adminList, deleteDocument, documentFile, documentLink, myApplication, saveSection, startApplication, submitApplication, uploadDocument, withdrawApplication } from "./service.js";

export function registerApplicationsApi(app: FastifyInstance, d: Deps, g: { needUser: (req: FastifyRequest) => Principal }) {
  const param = (req: FastifyRequest, k = "id") => (req.params as Record<string, string>)[k]!;
  const q = (req: FastifyRequest) => req.query as Record<string, string | undefined>;
  app.get("/api/seller/application", async (req) => myApplication(d, g.needUser(req)));
  app.post("/api/seller/application", async (req, reply) => reply.code(200).send(await startApplication(d, g.needUser(req))));
  app.put("/api/seller/application/sections/:section", async (req) => saveSection(d, g.needUser(req), param(req, "section"), req.body));
  app.post("/api/seller/application/documents", { bodyLimit: 15 * 1024 * 1024 }, async (req) => uploadDocument(d, g.needUser(req), req.body));
  app.delete("/api/seller/application/documents/:id", async (req) => deleteDocument(d, g.needUser(req), param(req)));
  app.get("/api/seller/application/documents/:id/link", async (req) => documentLink(d, g.needUser(req), param(req)));
  app.get("/api/files/seller-docs/:id", async (req, reply) => {
    const r = await documentFile(d, g.needUser(req), param(req), Number(q(req).exp), String(q(req).sig ?? ""));
    return reply.header("content-type", r.mime).header("content-disposition", "attachment").header("x-content-type-options", "nosniff").send(r.data);
  });
  app.post("/api/seller/application/terms", async (req) => acceptTerms(d, g.needUser(req), req.body));
  app.post("/api/seller/application/submit", async (req) => submitApplication(d, g.needUser(req), req.body));
  app.post("/api/seller/application/withdraw", async (req) => withdrawApplication(d, g.needUser(req)));

  const admin = (req: FastifyRequest) => { const p = g.needUser(req); if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); return p; };
  app.get("/api/admin/seller-applications", async (req) => adminList(d, admin(req), q(req)));
  app.get("/api/admin/seller-applications/:id", async (req) => adminDetail(d, admin(req), param(req), q(req).reveal === "1" ? { reason: String(q(req).reason ?? "") } : undefined));
  app.post("/api/admin/seller-applications/:id/decision", async (req) => adminDecision(d, admin(req), param(req), req.body));
}
