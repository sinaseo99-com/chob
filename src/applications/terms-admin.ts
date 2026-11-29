/** مدیریت نسخه‌های قرارداد: پیشنهاد → تأیید مالک (نفر دوم) → انتشار. نسخهٔ منتشرشده تغییرناپذیر است (تریگر DB). */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { tx } from "../db/pool.js";
import { audit, HttpError, type Deps, type Principal } from "../iam/service.js";

type Row = Record<string, any>;
export const hashBody = (body: string) => createHash("sha256").update(body.replace(/\r\n/g, "\n")).digest("hex");
const dto = (r: Row, withBody = false) => ({ id: r.id, version: r.version, status: r.status, title: r.title, bodyHash: r.body_hash, createdBy: r.created_by, ownerApprovedBy: r.owner_approved_by, ownerApprovedAt: r.owner_approved_at, publishedBy: r.published_by, publishedAt: r.published_at, createdAt: r.created_at, ...(withBody ? { body: r.body } : {}) });
const Draft = z.object({ title: z.string().trim().min(3).max(150), body: z.string().trim().min(20).max(200_000) }).strict();

export function registerTermsAdmin(app: FastifyInstance, d: Deps, g: { needUser: (req: FastifyRequest) => Principal }) {
  const admin = (req: FastifyRequest) => { const p = g.needUser(req); if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); return p; };
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  app.get("/api/admin/seller-terms", async (req) => { admin(req); return { items: (await d.pool.query<Row>("SELECT * FROM seller_terms_versions ORDER BY version DESC")).rows.map((r) => dto(r)) }; });
  app.get("/api/admin/seller-terms/:id", async (req) => { admin(req); const r = (await d.pool.query<Row>("SELECT * FROM seller_terms_versions WHERE id = $1", [id(req)])).rows[0]; if (!r) throw new HttpError(404, "not_found", "پیدا نشد."); return { version: dto(r, true) }; });
  app.post("/api/admin/seller-terms", async (req) => {
    const p = admin(req); const b = Draft.parse(req.body);
    return tx(d.pool, async (q) => {
      const v = Number((await q.query<Row>("SELECT COALESCE(MAX(version),0)+1 AS n FROM seller_terms_versions FOR UPDATE")).rows[0]!.n); const nid = randomUUID();
      await q.query("INSERT INTO seller_terms_versions(id, version, status, title, body, body_hash, created_by) VALUES ($1,$2,'proposed',$3,$4,$5,$6)", [nid, v, b.title, b.body, hashBody(b.body), p.userId]);
      await audit(q, { actor: p.userId, action: "seller_terms.created", entity: "seller_terms", entityId: nid, after: { version: v, hash: hashBody(b.body) }, requestId: req.id });
      return { version: dto((await q.query<Row>("SELECT * FROM seller_terms_versions WHERE id = $1", [nid])).rows[0]!, true) };
    });
  });
  app.patch("/api/admin/seller-terms/:id", async (req) => {
    const p = admin(req); const b = Draft.parse(req.body);
    return tx(d.pool, async (q) => {
      const r = (await q.query<Row>("SELECT * FROM seller_terms_versions WHERE id = $1 FOR UPDATE", [id(req)])).rows[0]; if (!r) throw new HttpError(404, "not_found", "پیدا نشد.");
      if (!["proposed", "approved"].includes(r.status)) throw new HttpError(409, "terms_immutable", "نسخهٔ منتشرشده/جایگزین‌شده قابل ویرایش نیست؛ نسخهٔ جدید بسازید.");
      // ویرایش، تأیید قبلی را باطل می‌کند: تأییدشده فقط همان متن است
      await q.query("UPDATE seller_terms_versions SET title = $2, body = $3, body_hash = $4, status = 'proposed', owner_approved_by = NULL, owner_approved_at = NULL WHERE id = $1", [r.id, b.title, b.body, hashBody(b.body)]);
      await audit(q, { actor: p.userId, action: "seller_terms.edited", entity: "seller_terms", entityId: r.id, before: { hash: r.body_hash }, after: { hash: hashBody(b.body) }, requestId: req.id });
      return { version: dto((await q.query<Row>("SELECT * FROM seller_terms_versions WHERE id = $1", [r.id])).rows[0]!, true) };
    });
  });
  /** تأیید مالک: باید شخصی غیر از سازندهٔ متن باشد و روی همان hash تأیید کند. */
  app.post("/api/admin/seller-terms/:id/owner-approve", async (req) => {
    const p = admin(req); const b = z.object({ bodyHash: z.string().length(64) }).strict().parse(req.body);
    return tx(d.pool, async (q) => {
      const r = (await q.query<Row>("SELECT * FROM seller_terms_versions WHERE id = $1 FOR UPDATE", [id(req)])).rows[0]; if (!r) throw new HttpError(404, "not_found", "پیدا نشد.");
      if (r.status !== "proposed") throw new HttpError(409, "bad_transition", "فقط نسخهٔ پیشنهادی قابل تأیید است.");
      if (r.created_by === p.userId) throw new HttpError(409, "two_person_rule", "تأیید مالک باید توسط شخصی غیر از سازندهٔ متن انجام شود.");
      if (b.bodyHash !== r.body_hash) throw new HttpError(409, "terms_changed", "متن بعد از دیدن شما تغییر کرده؛ دوباره ببینید.");
      await q.query("UPDATE seller_terms_versions SET status = 'approved', owner_approved_by = $2, owner_approved_at = UTC_TIMESTAMP(6) WHERE id = $1", [r.id, p.userId]);
      await audit(q, { actor: p.userId, action: "seller_terms.owner_approved", entity: "seller_terms", entityId: r.id, after: { hash: r.body_hash }, requestId: req.id });
      return { version: dto((await q.query<Row>("SELECT * FROM seller_terms_versions WHERE id = $1", [r.id])).rows[0]!) };
    });
  });
  app.post("/api/admin/seller-terms/:id/publish", async (req) => {
    const p = admin(req); const b = z.object({ bodyHash: z.string().length(64), reason: z.string().trim().min(5).max(300) }).strict().parse(req.body);
    return tx(d.pool, async (q) => {
      const r = (await q.query<Row>("SELECT * FROM seller_terms_versions WHERE id = $1 FOR UPDATE", [id(req)])).rows[0]; if (!r) throw new HttpError(404, "not_found", "پیدا نشد.");
      if (r.status !== "approved" || !r.owner_approved_by) throw new HttpError(409, "owner_approval_required", "بدون تأیید مالک، نسخه منتشر نمی‌شود.");
      if (b.bodyHash !== r.body_hash) throw new HttpError(409, "terms_changed", "متن تغییر کرده؛ دوباره ببینید.");
      await q.query("UPDATE seller_terms_versions SET status = 'superseded' WHERE status = 'published'");
      await q.query("UPDATE seller_terms_versions SET status = 'published', published_by = $2, published_at = UTC_TIMESTAMP(6) WHERE id = $1", [r.id, p.userId]);
      await audit(q, { actor: p.userId, action: "seller_terms.published", entity: "seller_terms", entityId: r.id, after: { version: r.version, hash: r.body_hash }, reason: b.reason, requestId: req.id });
      return { version: dto((await q.query<Row>("SELECT * FROM seller_terms_versions WHERE id = $1", [r.id])).rows[0]!) };
    });
  });
}
