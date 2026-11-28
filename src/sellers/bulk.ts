import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { tx } from "../db/pool.js";
import { platformDefaults, termsView, type SellerRow } from "./terms.js";
import { audit, HttpError, type Deps, type Principal } from "../iam/service.js";

type Row = Record<string, any>;
const Changes = z.object({
  commission: z.discriminatedUnion("mode", [z.object({ mode: z.literal("default") }).strict(), z.object({ mode: z.literal("custom"), bp: z.number().int().min(0).max(10000) }).strict()]).optional(),
  deposit: z.object({ enabled: z.boolean(), mode: z.enum(["default", "custom"]).optional(), bp: z.number().int().min(1).max(10000).optional() }).strict().optional(),
  status: z.enum(["active", "suspended"]).optional(),
}).strict();
const Body = z.object({ ids: z.array(z.string().min(1)).min(1).max(200), changes: Changes, mode: z.enum(["preview", "apply"]), reason: z.string().trim().max(300).optional() }).strict();

export function registerSellersAdmin(app: FastifyInstance, d: Deps, g: { needUser: (req: FastifyRequest) => Principal }) {
  const admin = (req: FastifyRequest) => { const p = g.needUser(req); if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); return p; };

  /** فهرست سروری با جست‌وجو/فیلتر/مرتب‌سازی/صفحه‌بندی (مقدار خام؛ مقدارِ مؤثر همچنان از GET /api/admin/sellers). */
  app.get("/api/admin/sellers/search", async (req) => {
    admin(req); const q = req.query as Record<string, string | undefined>;
    const page = Math.max(1, Number(q.page) || 1), size = Math.min(100, Math.max(1, Number(q.size) || 20));
    const where: string[] = [], params: unknown[] = [];
    if (q.q) { params.push(`%${q.q.replace(/[%_\\]/g, "")}%`); where.push(`(name LIKE $${params.length} OR slug LIKE $${params.length} OR city LIKE $${params.length})`); }
    if (q.status && ["active", "suspended"].includes(q.status)) { params.push(q.status); where.push(`status = $${params.length}`); }
    if (q.kind && ["platform", "third_party"].includes(q.kind)) { params.push(q.kind); where.push(`kind = $${params.length}`); }
    const w = where.length ? "WHERE " + where.join(" AND ") : "";
    const sort = ({ name: "name", city: "city", status: "status" } as Record<string, string>)[q.sort ?? ""] ?? "slug";
    const total = Number((await d.pool.query<Row>(`SELECT COUNT(*) AS n FROM sellers_sellers ${w}`, params)).rows[0]!.n);
    const rows = (await d.pool.query<Row>(`SELECT id, slug, name, city, kind, status, commission_bp, deposit_enabled, deposit_bp, subscription_state, shipping_rial FROM sellers_sellers ${w} ORDER BY ${sort} ${q.dir === "desc" ? "DESC" : "ASC"}, id LIMIT ${size} OFFSET ${(page - 1) * size}`, params)).rows;
    const defs = await platformDefaults(d.pool);
    return { total, page, size, defaults: { commissionBp: defs.commissionBp, commissionState: defs.commissionState, depositBp: defs.depositBp, depositState: defs.depositState }, items: rows.map((s) => ({ terms: termsView(s as SellerRow, defs), id: s.id, slug: s.slug, name: s.name, city: s.city, kind: s.kind, status: s.status, subscription: s.subscription_state, commissionBp: s.commission_bp, depositEnabled: !!s.deposit_enabled, depositBp: s.deposit_bp })) };
  });

  /** ویرایش گروهی: preview فقط تفاوت را می‌نویسد؛ apply در یک تراکنش، با ممیزی جدا برای هر فروشنده. فروشگاه خود سایت همیشه رد می‌شود. */
  app.post("/api/admin/sellers/bulk-edit", async (req) => {
    const p = admin(req); const b = Body.parse(req.body);
    if (!b.changes.commission && !b.changes.deposit && !b.changes.status) throw new HttpError(400, "validation_error", "چیزی برای تغییر نیست.");
    if (b.changes.deposit?.mode === "custom" && b.changes.deposit.bp === undefined) throw new HttpError(400, "validation_error", "درصد اختصاصی بیعانه لازم است.");
    const ids = [...new Set(b.ids)];
    const run = async (q: any) => {
      const out: { id: string; name?: string; ok: boolean; skipped?: string; before?: Row; after?: Row }[] = [];
      for (const id of ids) {
        const cur = (await q.query("SELECT id, slug, name, kind, status, commission_bp, deposit_enabled, deposit_bp FROM sellers_sellers WHERE id = $1 FOR UPDATE", [id])).rows[0] as Row | undefined;
        if (!cur) { out.push({ id, ok: false, skipped: "not_found" }); continue; }
        if (cur.kind === "platform") { out.push({ id, name: cur.name, ok: false, skipped: "platform_terms_fixed" }); continue; }
        let cb = cur.commission_bp, de = !!cur.deposit_enabled, db = cur.deposit_bp, st = cur.status;
        if (b.changes.commission) cb = b.changes.commission.mode === "default" ? null : b.changes.commission.bp;
        if (b.changes.deposit) { de = b.changes.deposit.enabled; if (b.changes.deposit.mode === "default") db = null; else if (b.changes.deposit.mode === "custom") db = b.changes.deposit.bp ?? null; }
        if (b.changes.status) st = b.changes.status;
        const before = { commissionBp: cur.commission_bp, depositEnabled: !!cur.deposit_enabled, depositBp: cur.deposit_bp, status: cur.status }, after = { commissionBp: cb, depositEnabled: de, depositBp: db, status: st };
        out.push({ id, name: cur.name, ok: true, before, after });
        if (b.mode === "apply" && JSON.stringify(before) !== JSON.stringify(after)) {
          await q.query("UPDATE sellers_sellers SET commission_bp = $2, deposit_enabled = $3, deposit_bp = $4, status = $5 WHERE id = $1", [id, cb, de, db, st]);
          await audit(q, { actor: p.userId, action: "seller.bulk_edit", entity: "seller", entityId: id, before, after, reason: b.reason, requestId: req.id });
        }
      }
      return out;
    };
    const results = b.mode === "apply" ? await tx(d.pool, run) : await run(d.pool);
    return { mode: b.mode, applied: b.mode === "apply" ? results.filter((r) => r.ok).length : 0, results };
  });
}
