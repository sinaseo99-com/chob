/**
 * دروازهٔ واحد فعال‌سازی فروش و تسویه. همهٔ مسیرها (تکی، گروهی، قدیمی، جدید) فقط از اینجا می‌گذرند.
 * پذیرش درخواست ≠ عضویت ≠ اجازهٔ فروش (status=active) ≠ اجازهٔ تسویه (settlement_enabled)؛ هرکدام مستقل و با پیش‌نیاز خودش.
 * استعلام رسمی را سیستم انجام نمی‌دهد؛ فقط نتیجه‌ای را که مدیر با مرجع وارد می‌کند، با برچسب «استعلام رسمی (ثبت‌شده توسط مدیر)» نگه می‌دارد.
 */
import { randomUUID } from "node:crypto";
import type { Queryable } from "../db/pool.js";
import { audit, HttpError } from "../iam/service.js";
import { REQUIRED_DOCS } from "../applications/validate.js";

type Row = Record<string, any>;
export interface GateResult { sales: { ok: boolean; reasons: string[] }; settlement: { ok: boolean; reasons: string[] }; exempt: "platform" | "legacy" | null }

export async function evaluateGate(q: Queryable, sellerId: string): Promise<GateResult> {
  const s = (await q.query<Row>("SELECT kind, onboarding_required FROM sellers_sellers WHERE id = $1", [sellerId])).rows[0];
  if (!s) throw new HttpError(404, "not_found", "فروشنده پیدا نشد.");
  if (s.kind === "platform") return { sales: { ok: true, reasons: [] }, settlement: { ok: true, reasons: [] }, exempt: "platform" };
  if (!s.onboarding_required) return { sales: { ok: true, reasons: [] }, settlement: { ok: true, reasons: [] }, exempt: "legacy" }; // پیش از دروازه ساخته شده؛ پرونده ندارد
  const sales: string[] = [];
  const a = (await q.query<Row>("SELECT id, status, entity_type FROM seller_applications WHERE seller_id = $1 ORDER BY created_at DESC LIMIT 1", [sellerId])).rows[0];
  if (!a || a.status !== "approved") sales.push("application_not_approved");
  const cur = async (kind: string) => (await q.query<Row>("SELECT status, method FROM seller_verifications WHERE seller_id = $1 AND kind = $2 AND superseded_at IS NULL ORDER BY created_at DESC LIMIT 1", [sellerId, kind])).rows[0];
  const idv = await cur("identity"); if (!idv) sales.push("identity_not_verified"); else if (idv.status !== "approved") sales.push("identity_rejected");
  if (a) {
    for (const t of REQUIRED_DOCS(a.entity_type)) {
      const ok = (await q.query<Row>("SELECT 1 AS x FROM seller_application_documents WHERE application_id = $1 AND doc_type = $2 AND status = 'accepted' LIMIT 1", [a.id, t])).rows[0];
      if (!ok) sales.push("document_not_accepted:" + t);
    }
    const t = (await q.query<Row>("SELECT id, body_hash FROM seller_terms_versions WHERE status = 'published' ORDER BY version DESC LIMIT 1")).rows[0];
    if (!t) sales.push("terms_not_published");
    else if (!(await q.query<Row>("SELECT 1 AS x FROM seller_terms_acceptances WHERE application_id = $1 AND terms_version_id = $2 AND body_hash = $3", [a.id, t.id, t.body_hash])).rows[0]) sales.push("terms_not_accepted");
  }
  const st: string[] = [...sales]; const bv = await cur("bank"); if (!bv) st.push("bank_not_verified"); else if (bv.status !== "approved") st.push("bank_rejected");
  return { sales: { ok: !sales.length, reasons: sales }, settlement: { ok: !st.length, reasons: st }, exempt: null };
}

export async function assertSalesGate(q: Queryable, sellerId: string) {
  const g = await evaluateGate(q, sellerId); if (!g.sales.ok) throw new HttpError(409, "activation_blocked", "پیش‌نیازهای فعال‌سازی فروش کامل نیست.", { reasons: g.sales.reasons });
}
/** اجازهٔ اجرای عملیات تسویه (درخواست/تأیید/پرداخت): فروشنده باید فعال و مجوز تسویه‌اش روشن باشد؛ سپس پیش‌نیازها.
 *  معافیت فروشندهٔ قدیمی فقط از «پیش‌نیاز»هاست، نه از وضعیت واقعی و مجوز. این کنترل از «پیش‌نیاز روشن‌کردن مجوز» (assertSettlementGate) جداست. */
export async function assertSettlementAllowed(q: Queryable, sellerId: string) {
  const s = (await q.query<Row>("SELECT status, settlement_enabled FROM sellers_sellers WHERE id = $1", [sellerId])).rows[0];
  if (!s) throw new HttpError(404, "not_found", "فروشنده پیدا نشد.");
  if (s.status !== "active") throw new HttpError(409, "seller_not_active", "فروشنده فعال نیست؛ تسویه انجام نمی‌شود.");
  if (!s.settlement_enabled) throw new HttpError(409, "settlement_disabled", "مجوز تسویهٔ این فروشنده خاموش است.");
  await assertSettlementGate(q, sellerId);
}
export async function assertSettlementGate(q: Queryable, sellerId: string) {
  const g = await evaluateGate(q, sellerId); if (!g.settlement.ok) throw new HttpError(409, "settlement_blocked", "پیش‌نیازهای فعال‌سازی تسویه کامل نیست.", { reasons: g.settlement.reasons });
}

export async function recordVerification(q: Queryable, actor: string, sellerId: string, v: { kind: "identity" | "bank"; method: "manual" | "official_inquiry"; status: "approved" | "rejected"; reference?: string; reason?: string }, requestId?: string) {
  if (v.method === "official_inquiry" && !v.reference?.trim()) throw new HttpError(400, "reference_required", "برای استعلام رسمی، شمارهٔ پیگیری/مرجع نتیجه لازم است.");
  if (v.status === "rejected" && !v.reason?.trim()) throw new HttpError(400, "reason_required", "برای رد، دلیل لازم است.");
  const sel = (await q.query<Row>("SELECT id, onboarding_required FROM sellers_sellers WHERE id = $1 FOR UPDATE", [sellerId])).rows[0];
  if (!sel) throw new HttpError(404, "not_found", "فروشنده پیدا نشد.");
  await q.query("UPDATE seller_verifications SET superseded_at = UTC_TIMESTAMP(6), superseded_reason = 'replaced' WHERE seller_id = $1 AND kind = $2 AND superseded_at IS NULL", [sellerId, v.kind]);
  const id = randomUUID();
  await q.query("INSERT INTO seller_verifications(id, seller_id, kind, method, status, reference, reason, actor_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [id, sellerId, v.kind, v.method, v.status, v.reference?.trim() ?? null, v.reason?.trim() ?? null, actor]);
  if (v.status === "rejected") await closeSales(q, actor, sellerId, "verification_rejected:" + v.kind, v.kind === "bank" ? "settlement" : "all", requestId);
  await audit(q, { actor, action: "seller.verification_recorded", entity: "seller", entityId: sellerId, after: { kind: v.kind, method: v.method, status: v.status, reference: v.reference ?? null }, reason: v.reason, requestId });
  return id;
}

/** تغییر هویت/بانک/مدرک مؤثر: تأیید وابسته باطل می‌شود و فروش/تسویه تا تأیید دوباره بسته است. */
export async function invalidateDependent(q: Queryable, actor: string, sellerId: string, what: "identity" | "bank" | "document", why: string, requestId?: string) {
  const s = (await q.query<Row>("SELECT onboarding_required FROM sellers_sellers WHERE id = $1 FOR UPDATE", [sellerId])).rows[0]; if (!s?.onboarding_required) return;
  if (what !== "document") await q.query("UPDATE seller_verifications SET superseded_at = UTC_TIMESTAMP(6), superseded_reason = $3 WHERE seller_id = $1 AND kind = $2 AND superseded_at IS NULL", [sellerId, what, "changed:" + why]);
  await closeSales(q, actor, sellerId, "dependent_changed:" + what, what === "bank" ? "settlement" : "all", requestId);
}
async function closeSales(q: Queryable, actor: string, sellerId: string, why: string, scope: "all" | "settlement", requestId?: string) {
  const cur = (await q.query<Row>("SELECT status, settlement_enabled FROM sellers_sellers WHERE id = $1", [sellerId])).rows[0]!;
  const nextStatus = scope === "all" ? "suspended" : cur.status;
  if (cur.status === nextStatus && !cur.settlement_enabled) return;
  await q.query("UPDATE sellers_sellers SET status = $2, settlement_enabled = 0, version = version + 1 WHERE id = $1", [sellerId, nextStatus]);
  await audit(q, { actor, action: "seller.activation_revoked", entity: "seller", entityId: sellerId, before: { status: cur.status, settlementEnabled: !!cur.settlement_enabled }, after: { status: nextStatus, settlementEnabled: false }, reason: why, requestId });
}
