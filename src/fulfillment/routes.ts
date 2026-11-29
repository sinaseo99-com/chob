import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Deps, Principal } from "../iam/service.js";
import { groupQuantities, resolveDiscrepancy, addNote, addTrackingEvent, deliver, listNotes, listReturns, requestReturn, reviewReturn, setFulfillment, ship } from "./service.js";

export function registerFulfillmentApi(app: FastifyInstance, d: Deps, g: { needUser: (req: FastifyRequest) => Principal }) {
  const par = (req: FastifyRequest) => (req.params as { id: string }).id;
  app.post("/api/panel/groups/:id/fulfillment", async (req) => setFulfillment(d.pool, g.needUser(req), par(req), req.body, req.id));
  app.post("/api/panel/groups/:id/ship", async (req, reply) => reply.code(201).send(await ship(d.pool, g.needUser(req), par(req), req.body, req.id)));
  app.post("/api/panel/groups/:id/tracking", async (req) => addTrackingEvent(d.pool, g.needUser(req), par(req), req.body, req.id));
  app.post("/api/panel/groups/:id/deliver", async (req) => deliver(d.pool, g.needUser(req), par(req), req.body, req.id));
  app.post("/api/panel/orders/:id/notes", async (req, reply) => reply.code(201).send(await addNote(d.pool, g.needUser(req), par(req), req.body, req.id)));
  app.get("/api/panel/orders/:id/notes", async (req) => ({ notes: await listNotes(d.pool, g.needUser(req), par(req)) }));
  app.post("/api/orders/:id/returns", async (req, reply) => { const r = await requestReturn(d.pool, g.needUser(req), par(req), req.body, req.id); return reply.code(r.replayed ? 200 : 201).send(r); });
  app.get("/api/panel/groups/:id/quantities", async (req) => groupQuantities(d.pool, g.needUser(req), par(req)));
  app.post("/api/admin/discrepancies/:id/resolve", async (req) => resolveDiscrepancy(d.pool, g.needUser(req), par(req), req.body, req.id));
  app.get("/api/returns", async (req) => ({ returns: await listReturns(d.pool, g.needUser(req), "mine") }));
  app.get("/api/panel/returns", async (req) => ({ returns: await listReturns(d.pool, g.needUser(req), "panel") }));
  for (const a of ["approve", "reject", "receive", "close"] as const) app.post(`/api/panel/returns/:id/${a}`, async (req) => reviewReturn(d.pool, g.needUser(req), par(req), a, req.body, req.id));
}
