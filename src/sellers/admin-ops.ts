/** عملیات مدیر و مالک فروشنده: آمادگی/تاریخچه، تأیید هویت/بانک، بازبینی تک‌تک مدارک، پیش‌فرض‌های سکو، مشخصات کسب‌وکار، آدرس‌ها، تماس، لوگو. */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { tx } from "../db/pool.js";
import { audit, HttpError, type Deps, type Principal } from "../iam/service.js";
import { makeStore } from "../storage/adapter.js";
import { evaluateGate, recordVerification } from "./activation.js";
import { platformDefaults } from "./terms.js";
import { acceptTerms, saveSection, uploadDocument } from "../applications/service.js";

type Row = Record<string, any>;
type G = { needUser: (req: FastifyRequest) => Principal };
const mobileRe = /^09\d{9}$/;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

function sniffImage(b: Buffer): { mime: string; ext: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  return null;
}

export function registerSellerOps(app: FastifyInstance, d: Deps, g: G) {
  const admin = (req: FastifyRequest) => { const p = g.needUser(req); if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); return p; };
  const idp = (req: FastifyRequest, k = "id") => (req.params as Record<string, string>)[k]!;
  const store = () => makeStore(d.cfg);
  /** عضو همان فروشنده (در هر وضعیت، حتی معلق: فرایند پذیرش/اصلاح پیش از فعال‌سازی لازم است). غیرعضو ⇒ ۴۰۴. */
  const needOwner = async (req: FastifyRequest, sellerId: string): Promise<Principal> => {
    const p = g.needUser(req);
    const m = (await d.pool.query<Row>("SELECT 1 AS x FROM sellers_members WHERE seller_id = $1 AND user_id = $2", [sellerId, p.userId])).rows[0];
    if (!m) throw new HttpError(404, "not_found", "پیدا نشد."); return p;
  };

  // ───── آمادگی و تاریخچه (مدیر) ─────
  app.get("/api/admin/sellers/:id/readiness", async (req) => {
    admin(req); const id = idp(req);
    const s = (await d.pool.query<Row>("SELECT id, slug, name, kind, status, version, settlement_enabled, onboarding_required, logo_key FROM sellers_sellers WHERE id = $1", [id])).rows[0];
    if (!s) throw new HttpError(404, "not_found", "پیدا نشد.");
    const gate = await evaluateGate(d.pool, id);
    const ver = (await d.pool.query<Row>("SELECT id, kind, method, status, reference, reason, actor_id, created_at, superseded_at, superseded_reason FROM seller_verifications WHERE seller_id = $1 ORDER BY created_at DESC, id", [id])).rows;
    const app_ = (await d.pool.query<Row>("SELECT id, status, entity_type FROM seller_applications WHERE seller_id = $1 ORDER BY created_at DESC LIMIT 1", [id])).rows[0] ?? null;
    const docs = app_ ? (await d.pool.query<Row>("SELECT id, doc_type, status, review_reason, reviewed_at FROM seller_application_documents WHERE application_id = $1 AND status <> 'superseded' ORDER BY created_at", [app_.id])).rows : [];
    const hist = (await d.pool.query<Row>("SELECT action, actor_id, before_json, after_json, reason, occurred_at AS created_at FROM ops_audit_log WHERE entity = 'seller' AND entity_id = $1 ORDER BY id DESC LIMIT 100", [id])).rows;
    return {
      seller: { id: s.id, slug: s.slug, name: s.name, kind: s.kind, status: s.status, version: s.version, settlementEnabled: !!s.settlement_enabled, onboardingRequired: !!s.onboarding_required },
      gate, application: app_ ? { id: app_.id, status: app_.status, entityType: app_.entity_type } : null,
      documents: docs.map((x) => ({ id: x.id, type: x.doc_type, status: x.status, reason: x.review_reason, reviewedAt: iso(x.reviewed_at) })),
      verifications: ver.map((v) => ({ id: v.id, kind: v.kind, method: v.method, label: v.method === "official_inquiry" ? "استعلام رسمی (نتیجهٔ ثبت‌شده توسط مدیر)" : "بررسی دستی مدیر", status: v.status, reference: v.reference, reason: v.reason, at: iso(v.created_at), current: !v.superseded_at, supersededReason: v.superseded_reason })),
      history: hist.map((h) => ({ action: h.action, actor: h.actor_id, before: h.before_json, after: h.after_json, reason: h.reason, at: iso(h.created_at) })),
    };
  });
  app.post("/api/admin/sellers/:id/verifications", async (req) => {
    const p = admin(req); const b = z.object({ kind: z.enum(["identity", "bank"]), method: z.enum(["manual", "official_inquiry"]), status: z.enum(["approved", "rejected"]), reference: z.string().trim().max(100).optional(), reason: z.string().trim().max(300).optional() }).strict().parse(req.body);
    const id = idp(req);
    const vid = await tx(d.pool, (q) => recordVerification(q, p.userId, id, b, req.id));
    return { id: vid, gate: await evaluateGate(d.pool, id) };
  });
  app.post("/api/admin/seller-applications/:id/documents/:docId/review", async (req) => {
    const p = admin(req); const b = z.object({ decision: z.enum(["accept", "request_fix"]), reason: z.string().trim().max(300).optional() }).strict().parse(req.body);
    if (b.decision === "request_fix" && !b.reason) throw new HttpError(400, "reason_required", "برای درخواست اصلاح، دلیل لازم است.");
    const aid = idp(req), did = idp(req, "docId");
    return tx(d.pool, async (q) => {
      const a = (await q.query<Row>("SELECT id, status FROM seller_applications WHERE id = $1 FOR UPDATE", [aid])).rows[0]; if (!a) throw new HttpError(404, "not_found", "پیدا نشد.");
      if (["draft"].includes(a.status)) throw new HttpError(409, "bad_transition", "پروندهٔ پیش‌نویس هنوز ارسال نشده است.");
      const doc = (await q.query<Row>("SELECT id, doc_type, status FROM seller_application_documents WHERE id = $1 AND application_id = $2 FOR UPDATE", [did, aid])).rows[0]; if (!doc) throw new HttpError(404, "not_found", "مدرک پیدا نشد.");
      if (doc.status === "superseded") throw new HttpError(409, "document_superseded", "این مدرک جایگزین شده است.");
      const to = b.decision === "accept" ? "accepted" : "needs_fix";
      await q.query("UPDATE seller_application_documents SET status = $2, review_reason = $3, reviewed_by = $4, reviewed_at = UTC_TIMESTAMP(6) WHERE id = $1", [did, to, b.reason ?? null, p.userId]);
      await audit(q, { actor: p.userId, action: "seller_application.document_reviewed", entity: "seller_application_document", entityId: did, before: { status: doc.status }, after: { status: to, type: doc.doc_type }, reason: b.reason, requestId: req.id });
      return { document: { id: did, type: doc.doc_type, status: to, reason: b.reason ?? null } };
    });
  });

  // ───── پیش‌فرض‌های سکو (کمیسیون/بیعانه) ─────
  const DEF_KEYS = { commissionBp: "revenue.commission.default_bp", depositBp: "payments.deposit.default_bp" } as const;
  app.get("/api/admin/platform-defaults", async (req) => { admin(req); return { defaults: await platformDefaults(d.pool) }; });
  app.put("/api/admin/platform-defaults", async (req) => {
    const p = admin(req);
    const b = z.object({ commissionBp: z.number().int().min(0).max(10000).optional(), depositBp: z.number().int().min(1).max(10000).optional(), commissionBase: z.enum(["items", "items_shipping"]).optional(), depositBase: z.enum(["total", "items"]).optional(), holdMinutes: z.number().int().min(1).max(10080).optional(), confirmed: z.boolean().default(false), reason: z.string().trim().min(5).max(300) }).strict().parse(req.body);
    if ([b.commissionBp, b.depositBp, b.commissionBase, b.depositBase, b.holdMinutes].every((x) => x === undefined)) throw new HttpError(400, "validation_error", "چیزی برای تغییر نیست.");
    await tx(d.pool, async (q) => {
      const before = await platformDefaults(q);
      for (const [f, key] of Object.entries(DEF_KEYS) as [keyof typeof DEF_KEYS, string][]) {
        const v = b[f]; if (v === undefined) continue;
        await q.query("INSERT INTO config_setting_values(id, setting_key, value, state, set_by, reason) VALUES (UUID(), $1, $2, $3, $4, $5)", [key, String(v), b.confirmed ? "confirmed" : "sample", p.userId, b.reason]);
      }
      const other: [string, unknown][] = [["revenue.commission.base", b.commissionBase], ["payments.deposit.base", b.depositBase], ["orders.reservation.hold_minutes", b.holdMinutes]];
      for (const [key, v] of other) { if (v === undefined) continue; await q.query("INSERT INTO config_setting_values(id, setting_key, value, state, set_by, reason) VALUES (UUID(), $1, $2, $3, $4, $5)", [key, JSON.stringify(v), b.confirmed ? "confirmed" : "sample", p.userId, b.reason]); }
      await audit(q, { actor: p.userId, action: "platform_defaults.updated", entity: "platform_defaults", entityId: "platform", before: { commissionBp: before.commissionBp, depositBp: before.depositBp }, after: { commissionBp: b.commissionBp ?? before.commissionBp, depositBp: b.depositBp ?? before.depositBp, state: b.confirmed ? "confirmed" : "sample", commissionBase: b.commissionBase, depositBase: b.depositBase, holdMinutes: b.holdMinutes }, reason: b.reason, requestId: req.id });
    });
    return { defaults: await platformDefaults(d.pool) };
  });

  // ───── مشخصات کسب‌وکار ─────
  const BP = z.object({ brandName: z.string().trim().max(100).nullable().optional(), legalName: z.string().trim().max(150).nullable().optional(), contactPhone: z.string().trim().max(30).nullable().optional(), contactEmail: z.string().trim().email().max(120).nullable().optional().or(z.literal("")), address: z.string().trim().max(400).nullable().optional(), expectedVersion: z.number().int().min(1), reason: z.string().trim().min(5).max(300) }).strict();
  const bpDto = (r: Row) => ({ brandName: r.brand_name, legalName: r.legal_name, contactPhone: r.contact_phone, contactEmail: r.contact_email, address: r.address, version: r.version, updatedAt: iso(r.updated_at) });
  app.get("/api/admin/business-profile", async (req) => { admin(req); return { profile: bpDto((await d.pool.query<Row>("SELECT * FROM business_profile WHERE id = 1")).rows[0]!) }; });
  app.put("/api/admin/business-profile", async (req) => {
    const p = admin(req); const { expectedVersion, reason, ...f } = BP.parse(req.body);
    return tx(d.pool, async (q) => {
      const cur = (await q.query<Row>("SELECT * FROM business_profile WHERE id = 1 FOR UPDATE")).rows[0]!;
      if (cur.version !== expectedVersion) throw new HttpError(409, "stale_version", "مشخصات در این فاصله تغییر کرده؛ صفحه را تازه کن.", { currentVersion: cur.version });
      const n = (v: string | null | undefined, old: string | null) => (v === undefined ? old : v === "" || v === null ? null : v);
      const next = { brand_name: n(f.brandName, cur.brand_name), legal_name: n(f.legalName, cur.legal_name), contact_phone: n(f.contactPhone, cur.contact_phone), contact_email: n(f.contactEmail, cur.contact_email), address: n(f.address, cur.address) };
      await q.query("UPDATE business_profile SET brand_name=$1, legal_name=$2, contact_phone=$3, contact_email=$4, address=$5, version = version + 1, updated_by = $6 WHERE id = 1", [next.brand_name, next.legal_name, next.contact_phone, next.contact_email, next.address, p.userId]);
      await audit(q, { actor: p.userId, action: "business_profile.updated", entity: "business_profile", entityId: "1", before: bpDto(cur), after: next, reason, requestId: req.id });
      return { profile: bpDto((await q.query<Row>("SELECT * FROM business_profile WHERE id = 1")).rows[0]!) };
    });
  });

  // ───── نشانی‌ها و شخص تماس (مالک فروشنده) ─────
  const Addr = z.object({ province: z.string().trim().min(2).max(60), city: z.string().trim().min(2).max(60), address: z.string().trim().min(5).max(400), postalCode: z.string().regex(/^\d{10}$/).optional(), contactName: z.string().trim().max(100).optional(), contactMobile: z.string().regex(mobileRe).optional() }).strict();
  const KIND = z.enum(["origin", "warehouse", "returns"]);
  app.get("/api/seller/:sellerId/addresses", async (req) => {
    const sid = idp(req, "sellerId"); await needOwner(req, sid);
    const rows = (await d.pool.query<Row>("SELECT kind, province, city, address, postal_code, contact_name, contact_mobile FROM seller_addresses WHERE seller_id = $1", [sid])).rows;
    const c = (await d.pool.query<Row>("SELECT name, role_title, mobile, email FROM seller_contacts WHERE seller_id = $1", [sid])).rows[0] ?? null;
    return { addresses: rows.map((r) => ({ kind: r.kind, province: r.province, city: r.city, address: r.address, postalCode: r.postal_code, contactName: r.contact_name, contactMobile: r.contact_mobile })), contact: c ? { name: c.name, roleTitle: c.role_title, mobile: c.mobile, email: c.email } : null };
  });
  app.put("/api/seller/:sellerId/addresses/:kind", async (req) => {
    const sid = idp(req, "sellerId"); const p = await needOwner(req, sid); const kind = KIND.safeParse(idp(req, "kind")); if (!kind.success) throw new HttpError(404, "not_found", "نوع نشانی نامعتبر.");
    const b = Addr.parse(req.body);
    await tx(d.pool, async (q) => {
      await q.query("INSERT INTO seller_addresses(seller_id, kind, province, city, address, postal_code, contact_name, contact_mobile) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON DUPLICATE KEY UPDATE province=VALUES(province), city=VALUES(city), address=VALUES(address), postal_code=VALUES(postal_code), contact_name=VALUES(contact_name), contact_mobile=VALUES(contact_mobile)", [sid, kind.data, b.province, b.city, b.address, b.postalCode ?? null, b.contactName ?? null, b.contactMobile ?? null]);
      await audit(q, { actor: p.userId, action: "seller.address_saved", entity: "seller", entityId: sid, after: { kind: kind.data, city: b.city }, requestId: req.id });
    });
    return { ok: true };
  });
  app.put("/api/seller/:sellerId/contact", async (req) => {
    const sid = idp(req, "sellerId"); const p = await needOwner(req, sid);
    const b = z.object({ name: z.string().trim().min(2).max(100), roleTitle: z.string().trim().max(60).optional(), mobile: z.string().regex(mobileRe).optional(), email: z.string().trim().email().max(120).optional() }).strict().parse(req.body);
    await tx(d.pool, async (q) => {
      await q.query("INSERT INTO seller_contacts(seller_id, name, role_title, mobile, email) VALUES ($1,$2,$3,$4,$5) ON DUPLICATE KEY UPDATE name=VALUES(name), role_title=VALUES(role_title), mobile=VALUES(mobile), email=VALUES(email)", [sid, b.name, b.roleTitle ?? null, b.mobile ?? null, b.email ?? null]);
      await audit(q, { actor: p.userId, action: "seller.contact_saved", entity: "seller", entityId: sid, requestId: req.id });
    });
    return { ok: true };
  });

  // ───── لوگوی فروشگاه (ناحیهٔ عمومی؛ فقط JPG/PNG با تشخیص از محتوا، ≤۱ مگابایت) ─────
  app.post("/api/seller/:sellerId/logo", { bodyLimit: 2 * 1024 * 1024 }, async (req) => {
    const sid = idp(req, "sellerId"); const p = await needOwner(req, sid);
    const b = z.object({ contentBase64: z.string().min(8).max(1_500_000) }).strict().parse(req.body);
    const buf = Buffer.from(b.contentBase64, "base64"); if (buf.length < 8 || buf.length > 1024 * 1024) throw new HttpError(413, "file_too_large", "حجم لوگو باید حداکثر ۱ مگابایت باشد.");
    const kind = sniffImage(buf); if (!kind) throw new HttpError(415, "file_type_invalid", "لوگو فقط JPG یا PNG باشد.");
    const key = `logo-${sid}-${randomUUID().slice(0, 8)}.${kind.ext}`; const st = store(); await st.put("public", key, buf, kind.mime);
    try {
      const old = await tx(d.pool, async (q) => {
        const cur = (await q.query<Row>("SELECT logo_key FROM sellers_sellers WHERE id = $1 FOR UPDATE", [sid])).rows[0]!;
        await q.query("UPDATE sellers_sellers SET logo_key = $2, logo_mime = $3, version = version + 1 WHERE id = $1", [sid, key, kind.mime]);
        await audit(q, { actor: p.userId, action: "seller.logo_changed", entity: "seller", entityId: sid, requestId: req.id }); return cur.logo_key as string | null;
      });
      if (old) await st.del("public", old).catch(() => undefined);
    } catch (e) { await st.del("public", key).catch(() => undefined); throw e; }
    return { logoUrl: `/api/files/seller-logo/${sid}` };
  });
  app.get("/api/files/seller-logo/:id", async (req, reply) => {
    const r = (await d.pool.query<Row>("SELECT logo_key, logo_mime FROM sellers_sellers WHERE id = $1", [idp(req)])).rows[0];
    if (!r?.logo_key) throw new HttpError(404, "not_found", "لوگویی ثبت نشده است.");
    return reply.header("content-type", r.logo_mime).header("x-content-type-options", "nosniff").header("cache-control", "public, max-age=300").send(await store().get("public", r.logo_key));
  });

  // ───── پس از پذیرش: ویرایش هویت/بانک/مدارک ⇒ تأییدهای وابسته باطل ─────
  app.put("/api/seller/:sellerId/onboarding/sections/:section", async (req) => { const sid = idp(req, "sellerId"); const p = await needOwner(req, sid); return saveSection(d, p, idp(req, "section"), req.body, { sellerId: sid }); });
  app.post("/api/seller/:sellerId/onboarding/terms", async (req) => { const sid = idp(req, "sellerId"); const p = await needOwner(req, sid); return acceptTerms(d, p, req.body, { sellerId: sid }); });
  app.post("/api/seller/:sellerId/onboarding/documents", { bodyLimit: 15 * 1024 * 1024 }, async (req) => { const sid = idp(req, "sellerId"); const p = await needOwner(req, sid); return uploadDocument(d, p, req.body, { sellerId: sid }); });
}
