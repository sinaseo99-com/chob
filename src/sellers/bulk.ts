import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { tx } from "../db/pool.js";
import { createHash, randomUUID } from "node:crypto";
import { platformDefaults, termsView, type SellerRow } from "./terms.js";
import { applySellerChange, project, stateOf, validateChange, touchesPlatformFixed, SELLER_COLS, type SellerChange } from "./service.js";
import { evaluateGate } from "./activation.js";
import { audit, HttpError, type Deps, type Principal } from "../iam/service.js";

type Row = Record<string, any>;
const Sub = z.object({ state: z.enum(["none", "active", "expired"]), startsAt: z.string().datetime().nullable().optional(), endsAt: z.string().datetime().nullable().optional() }).strict();
const Changes = z.object({
  commission: z.discriminatedUnion("mode", [z.object({ mode: z.literal("default") }).strict(), z.object({ mode: z.literal("custom"), bp: z.number().int().min(0).max(10000) }).strict()]).optional(),
  deposit: z.object({ enabled: z.boolean(), mode: z.enum(["default", "custom"]).optional(), bp: z.number().int().min(1).max(10000).optional() }).strict().optional(),
  status: z.enum(["active", "suspended"]).optional(), subscription: Sub.optional(), settlementEnabled: z.boolean().optional(),
}).strict();
const Preview = z.object({ mode: z.literal("preview"), ids: z.array(z.string().min(1)).min(1).max(200), changes: Changes }).strict();
const Apply = z.object({ mode: z.literal("apply"), previewId: z.string().uuid(), reason: z.string().trim().min(5, "دلیل اعمال الزامی است (حداقل ۵ نویسه).").max(300) }).strict();
const Body = z.discriminatedUnion("mode", [Preview, Apply]);
const num = (min: number, max: number, def: number) => z.preprocess((v) => (v === undefined || v === "" ? def : typeof v === "string" && /^\d{1,6}$/.test(v) ? Number(v) : NaN), z.number().int().min(min).max(max));
const SearchQ = z.object({ q: z.string().max(100).optional(), status: z.enum(["active", "suspended"]).optional(), kind: z.enum(["platform", "third_party"]).optional(), sort: z.enum(["slug", "name", "city", "status"]).default("slug"), dir: z.enum(["asc", "desc"]).default("asc"), page: num(1, 100000, 1), size: num(1, 100, 20) }).strict();
const PREVIEW_TTL_MS = 30 * 60_000;
type Item = { id: string; name?: string; version?: number; outcome: "change" | "unchanged" | "excluded" | "blocked"; reasons?: string[]; before?: unknown; after?: unknown };
const defaultsHash = (defs: unknown) => createHash("sha256").update(JSON.stringify(defs, (_k, v) => (typeof v === "bigint" ? v.toString() : v))).digest("hex").slice(0, 32);
const count = (items: { outcome: string }[], requested: number) => ({ requested, willChange: items.filter((i) => i.outcome === "change").length, unchanged: items.filter((i) => i.outcome === "unchanged").length, excluded: items.filter((i) => i.outcome === "excluded").length, blocked: items.filter((i) => i.outcome === "blocked").length });

export function registerSellersAdmin(app: FastifyInstance, d: Deps, g: { needUser: (req: FastifyRequest) => Principal }) {
  const admin = (req: FastifyRequest) => { const p = g.needUser(req); if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); return p; };

  /** فهرست سروری با جست‌وجو/فیلتر/مرتب‌سازی/صفحه‌بندی (مقدار خام؛ مقدارِ مؤثر همچنان از GET /api/admin/sellers). */
  app.get("/api/admin/sellers/search", async (req) => {
    admin(req);
    const q = SearchQ.parse(req.query); const page = q.page, size = q.size;
    const where: string[] = [], params: unknown[] = [];
    if (q.q) { params.push(`%${q.q.replace(/[%_\\]/g, "")}%`); where.push(`(name LIKE $${params.length} OR slug LIKE $${params.length} OR city LIKE $${params.length})`); }
    if (q.status) { params.push(q.status); where.push(`status = $${params.length}`); }
    if (q.kind) { params.push(q.kind); where.push(`kind = $${params.length}`); }
    const w = where.length ? "WHERE " + where.join(" AND ") : "";
    const sort = q.sort;
    const total = Number((await d.pool.query<Row>(`SELECT COUNT(*) AS n FROM sellers_sellers ${w}`, params)).rows[0]!.n);
    const rows = (await d.pool.query<Row>(`SELECT id, slug, name, city, kind, status, commission_bp, deposit_enabled, deposit_bp, subscription_state, shipping_rial FROM sellers_sellers ${w} ORDER BY ${sort} ${q.dir === "desc" ? "DESC" : "ASC"}, id LIMIT ${size} OFFSET ${(page - 1) * size}`, params)).rows;
    const defs = await platformDefaults(d.pool);
    return { total, page, size, defaults: { commissionBp: defs.commissionBp, commissionState: defs.commissionState, depositBp: defs.depositBp, depositState: defs.depositState }, items: rows.map((s) => ({ terms: termsView(s as SellerRow, defs), id: s.id, slug: s.slug, name: s.name, city: s.city, kind: s.kind, status: s.status, subscription: s.subscription_state, commissionBp: s.commission_bp, depositEnabled: !!s.deposit_enabled, depositBp: s.deposit_bp })) };
  });

  /** ویرایش گروهی دومرحله‌ای: preview نسخه‌ها را ثبت می‌کند؛ apply فقط همان preview معتبر را با دلیل اجباری و بدون بازنویسی بی‌صدا اجرا می‌کند. */
  app.post("/api/admin/sellers/bulk-edit", async (req) => {
    const p = admin(req); const b = Body.parse(req.body);
    if (b.mode === "preview") {
      const ch = b.changes as SellerChange; validateChange(ch);
      const ids = [...new Set(b.ids)];
      const defs = await platformDefaults(d.pool); const dh = defaultsHash(defs);
      const items: Item[] = [];
      for (const id of ids) {
        const cur = (await d.pool.query<Row>(`SELECT ${SELLER_COLS} FROM sellers_sellers WHERE id = $1`, [id])).rows[0];
        if (!cur) { items.push({ id, outcome: "excluded", reasons: ["not_found"] }); continue; }
        if (cur.kind === "platform" && touchesPlatformFixed(ch)) { items.push({ id, name: cur.name, version: cur.version, outcome: "excluded", reasons: ["platform_terms_fixed"] }); continue; }
        const before = stateOf(cur), after = project(before, ch);
        if (JSON.stringify(before) === JSON.stringify(after)) { items.push({ id, name: cur.name, version: cur.version, outcome: "unchanged", before, after }); continue; }
        const reasons: string[] = [];
        if (after.status === "active" && before.status !== "active") { const g = await evaluateGate(d.pool, id); reasons.push(...g.sales.reasons); }
        if (after.settlementEnabled && !before.settlementEnabled) { const g = await evaluateGate(d.pool, id); reasons.push(...g.settlement.reasons); }
        items.push({ id, name: cur.name, version: cur.version, outcome: reasons.length ? "blocked" : "change", reasons: reasons.length ? [...new Set(reasons)] : undefined, before, after });
      }
      const previewId = randomUUID(); const effectiveAt = new Date(); const expiresAt = new Date(+effectiveAt + PREVIEW_TTL_MS);
      await d.pool.query("INSERT INTO seller_bulk_previews(id, actor_id, changes, snapshot, defaults_hash, effective_at, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)", [previewId, p.userId, JSON.stringify(ch), JSON.stringify(items), dh, effectiveAt, expiresAt]);
      return { mode: "preview", operationId: previewId, previewId, defaultsVersion: dh, effectiveAt: effectiveAt.toISOString(), expiresAt: expiresAt.toISOString(), counts: count(items, ids.length), items };
    }
    // apply
    return tx(d.pool, async (q) => {
      const pv = (await q.query<Row>("SELECT * FROM seller_bulk_previews WHERE id = $1 FOR UPDATE", [b.previewId])).rows[0];
      if (!pv || pv.actor_id !== p.userId) throw new HttpError(404, "preview_not_found", "پیش‌نمایش معتبر پیدا نشد؛ دوباره پیش‌نمایش بگیرید.");
      if (pv.applied_at) return { ...JSON.parse(pv.result), replayed: true }; // تکرار/دوبار کلیک: نتیجهٔ همان عملیات، بدون اثر و ممیزی جدید
      if (+new Date(pv.expires_at) < Date.now()) throw new HttpError(410, "preview_expired", "پیش‌نمایش منقضی شده؛ دوباره بگیرید.");
      const defs = await platformDefaults(q);
      if (defaultsHash(defs) !== pv.defaults_hash) throw new HttpError(409, "defaults_changed", "پیش‌فرض‌های سکو بعد از پیش‌نمایش تغییر کرده؛ دوباره پیش‌نمایش بگیرید.");
      const items: Item[] = JSON.parse(pv.snapshot); const ch = JSON.parse(pv.changes) as SellerChange;
      const conflicts: { id: string; expected: number; current: number | null }[] = [];
      for (const it of items) {
        if (it.version === undefined) continue;
        const cur = (await q.query<Row>("SELECT version FROM sellers_sellers WHERE id = $1 FOR UPDATE", [it.id])).rows[0];
        if (!cur || cur.version !== it.version) conflicts.push({ id: it.id, expected: it.version, current: cur?.version ?? null });
      }
      if (conflicts.length) throw new HttpError(409, "stale_version", "برخی فروشنده‌ها بعد از پیش‌نمایش تغییر کرده‌اند؛ هیچ تغییری اعمال نشد.", { conflicts });
      const out: { id: string; name?: string; outcome: string; reasons?: string[] }[] = [];
      for (const it of items) {
        if (it.outcome === "excluded" || it.outcome === "unchanged") { out.push({ id: it.id, name: it.name, outcome: it.outcome, reasons: it.reasons }); continue; }
        try {
          const r = await applySellerChange(q, p.userId, it.id, ch, { expectedVersion: it.version, reason: b.reason, action: "seller.bulk_edit", requestId: req.id, extra: { operationId: pv.id } });
          out.push({ id: it.id, name: it.name, outcome: r.changed ? "changed" : "unchanged" });
        } catch (e) {
          if (e instanceof HttpError) out.push({ id: it.id, name: it.name, outcome: "failed", reasons: (e.extra?.reasons as string[] | undefined) ?? [e.code] }); else throw e;
        }
      }
      const result = { mode: "apply", operationId: pv.id, previewId: pv.id, counts: { requested: items.length, changed: out.filter((o) => o.outcome === "changed").length, unchanged: out.filter((o) => o.outcome === "unchanged").length, excluded: out.filter((o) => o.outcome === "excluded").length, failed: out.filter((o) => o.outcome === "failed").length }, items: out, replayed: false };
      await q.query("UPDATE seller_bulk_previews SET applied_at = UTC_TIMESTAMP(6), result = $2 WHERE id = $1", [pv.id, JSON.stringify(result)]);
      await audit(q, { actor: p.userId, action: "seller.bulk_applied", entity: "seller_bulk", entityId: pv.id, after: result.counts, reason: b.reason, requestId: req.id });
      return result;
    });
  });
}
