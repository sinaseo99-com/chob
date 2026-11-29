import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Deps, Principal } from "../iam/service.js";
import { HttpError } from "../iam/service.js";
import { trialBalance } from "./ledger.js";
import { financeSummary, ledgerList, unappliedList } from "./reports.js";
import { callback, listPayments, listSettlements, reconcilePayment, refund, requestSettlement, returnUnapplied, reviewSettlement, sandboxDecide, sandboxInfo, settlementDetail, settlementPreview, startPayment } from "./service.js";

export function registerPaymentsApi(app: FastifyInstance, d: Deps, g: { needUser: (req: FastifyRequest) => Principal; needAdmin: (req: FastifyRequest) => Principal }) {
  const par = (req: FastifyRequest, k = "id") => (req.params as Record<string, string>)[k]!;
  const sellerOf = (p: Principal, id: unknown) => {
    const sid = typeof id === "string" ? id : p.sellerIds.length === 1 ? p.sellerIds[0] : undefined;
    if (!sid) throw new HttpError(400, "seller_required", "فروشنده مشخص نیست.");
    if (!p.isAdmin && !p.sellerIds.includes(sid)) throw new HttpError(404, "not_found", "پیدا نشد."); // فروشندهٔ دیگر = نبودن
    return sid;
  };
  app.post("/api/orders/:id/payments", async (req, reply) => { const r = await startPayment(d.pool, d.cfg, g.needUser(req), par(req), req.body, req.id); return reply.code(r.replayed ? 200 : 201).send(r); });
  app.get("/api/orders/:id/payments", async (req) => ({ payments: await listPayments(d.pool, g.needUser(req), par(req)) }));
  app.get("/api/sandbox-gateway/:authority", async (req) => sandboxInfo(d.pool, d.cfg, g.needUser(req), par(req, "authority")));
  app.post("/api/sandbox-gateway/:authority/decide", async (req) => sandboxDecide(d.pool, d.cfg, g.needUser(req), par(req, "authority"), req.body));
  // بازگشت از درگاه: authority رمز یک‌بارمصرف و غیرقابل‌حدس است؛ نتیجه همیشه از درگاه verify می‌شود، نه از ورودی.
  app.post("/api/payments/callback", async (req) => { const a = (req.body as { authority?: string } | null)?.authority; if (typeof a !== "string") throw new HttpError(400, "validation_error", "ورودی معتبر نیست."); return callback(d.pool, d.cfg, a, req.id); });
  app.get("/api/payments/callback", async (req, reply) => { const a = (req.query as { authority?: string }).authority; if (typeof a !== "string") throw new HttpError(400, "validation_error", "ورودی معتبر نیست."); const r = await callback(d.pool, d.cfg, a, req.id); return reply.redirect(`/order?order=${r.orderId}&pay=${r.payment.status}`); });
  app.post("/api/admin/payments/:id/reconcile", async (req) => { g.needAdmin(req); return { payment: await reconcilePayment(d.pool, d.cfg, par(req), req.id) }; });
  app.post("/api/admin/payments/:id/return-unapplied", async (req) => returnUnapplied(d.pool, g.needAdmin(req), par(req), req.body, req.id));
  app.post("/api/admin/orders/:id/refunds", async (req, reply) => { const r = await refund(d.pool, g.needAdmin(req), par(req), req.body, req.id); return reply.code(r.replayed ? 200 : 201).send(r); });
  // گزارش مالی پنل: ادمین کل پلتفرم (یا ?sellerId)، فروشنده فقط خودش
  const scopeSeller = (req: FastifyRequest) => { const p = g.needUser(req); const q = (req.query as { sellerId?: string }).sellerId; if (p.isAdmin) return q ?? null; return sellerOf(p, q); };
  app.get("/api/finance/ledger", async (req) => { const sid = scopeSeller(req); const q = req.query as { before?: string; limit?: string }; return ledgerList(d.pool, { sellerId: sid, beforeSeq: q.before ? Number(q.before) || undefined : undefined, limit: q.limit ? Number(q.limit) || undefined : undefined }); });
  app.get("/api/finance/summary", async (req) => financeSummary(d.pool, scopeSeller(req)));
  app.get("/api/admin/finance/unapplied", async (req) => { g.needAdmin(req); return { payments: await unappliedList(d.pool) }; });
  app.get("/api/admin/finance/trial-balance", async (req) => { g.needAdmin(req); return trialBalance(d.pool); });

  app.get("/api/seller/settlements/preview", async (req) => settlementPreview(d.pool, sellerOf(g.needUser(req), (req.query as { sellerId?: string }).sellerId)));
  app.get("/api/seller/settlements", async (req) => ({ settlements: await listSettlements(d.pool, { sellerId: sellerOf(g.needUser(req), (req.query as { sellerId?: string }).sellerId) }) }));
  app.post("/api/seller/settlements", async (req, reply) => { const p = g.needUser(req); const b = (req.body ?? {}) as { sellerId?: string; idempotencyKey?: string }; const { sellerId: _s, ...rest } = b; const r = await requestSettlement(d.pool, p, sellerOf(p, b.sellerId), rest, req.id); return reply.code(r.replayed ? 200 : 201).send(r); });
  app.get("/api/settlements/:id", async (req) => settlementDetail(d.pool, g.needUser(req), par(req)));
  app.get("/api/admin/settlements", async (req) => { g.needAdmin(req); const q = req.query as { status?: string; sellerId?: string }; return { settlements: await listSettlements(d.pool, q) }; });
  app.get("/api/admin/sellers/:id/settlements/preview", async (req) => { g.needAdmin(req); return settlementPreview(d.pool, par(req)); });
  for (const a of ["approve", "reject", "pay"] as const) app.post(`/api/admin/settlements/:id/${a}`, async (req) => reviewSettlement(d.pool, g.needAdmin(req), par(req), a, req.body, req.id));
}
