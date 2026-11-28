import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Deps, Principal } from "../iam/service.js";
import { HttpError } from "../iam/service.js";
import { cancelMyOrder, getCart, getMyOrder, listOrders, panelOrders, placeOrder, setItem } from "./service.js";

export function registerOrdersApi(app: FastifyInstance, d: Deps, g: { needUser: (req: FastifyRequest) => Principal }) {
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  app.get("/api/cart", async (req) => ({ cart: await getCart(d.pool, g.needUser(req)) }));
  app.put("/api/cart/items", async (req) => ({ cart: await setItem(d.pool, g.needUser(req), req.body) }));
  app.post("/api/orders", async (req, reply) => { const r = await placeOrder(d.pool, g.needUser(req), req.body, req.id); return reply.code(r.replayed ? 200 : 201).send(r); });
  app.get("/api/orders", async (req) => ({ orders: await listOrders(d.pool, g.needUser(req)) }));
  app.get("/api/orders/:id", async (req) => ({ order: await getMyOrder(d.pool, g.needUser(req), id(req)) }));
  app.post("/api/orders/:id/cancel", async (req) => ({ order: await cancelMyOrder(d.pool, g.needUser(req), id(req), req.id) }));
  app.get("/api/panel/orders", async (req) => {
    const p = g.needUser(req); if (!p.isAdmin && !p.sellerIds.length) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
    return { orders: await panelOrders(d.pool, p) };
  });
}
