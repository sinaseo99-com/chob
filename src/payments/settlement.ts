/**
 * تسویهٔ فروشنده (ADR-034). اصول:
 * - اجازهٔ اجرا (فروشندهٔ فعال + settlement_enabled + پیش‌نیازها) در درخواست، تأیید و پرداخت یکسان کنترل می‌شود.
 * - صلاحیت و مبلغ هر مرسولهٔ داخل درخواست هنگام تأیید و پرداخت دوباره از دادهٔ جاری محاسبه می‌شود؛ هر تغییر ⇒ needs_review با علت.
 * - ترتیب قفل در همهٔ مسیرها: فروشنده ← تسویه ← مرسوله‌ها (به ترتیب id)؛ بازپرداخت سفارش←مرسوله را می‌گیرد و با پرداخت تسویه روی همان مرسوله سریال می‌شود.
 * - مقصد بانکی (شناسهٔ تأیید بانک)، نسخهٔ قرارداد و مهلت نگهداشت هنگام درخواست snapshot می‌شوند.
 * - بازپرداخت پس از پرداخت تسویه: سند تاریخی دست نمی‌خورد؛ مانده طلب منفی = «بدهی فروشنده» که از تسویه‌های بعدی کسر (نگه‌داشته) می‌شود.
 */
import { installationSettlementSnapshot } from "../orders/remaining.js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isDuplicateKey, tx, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";
import { assertSettlementAllowed } from "../sellers/activation.js";
import { getSettingInt } from "../settings/service.js";
import { post, sellerPayable } from "./ledger.js";

const s = (v: unknown) => String(v);
const KEY = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const uuid = (v: string) => { const x = z.string().uuid().safeParse(v); if (!x.success) throw new HttpError(404, "not_found", "پیدا نشد."); return x.data; };

const NET = "(g.paid_rial - g.commission_paid_rial - (g.refunded_rial - g.commission_refunded_rial))";
/** شرط‌های صلاحیت یک مرسوله (جز «در درخواست فعال نبودن»): پرداخت‌شده، تحویل‌شده، لغونشده، مهلت نگهداشت، بدون مرجوعی باز و بدون مغایرت رفع‌نشده. */
const ELIG = (holdParam: string) => `g.payment_status = 'paid' AND g.shipping_status = 'delivered' AND g.fulfillment_status <> 'cancelled'
  AND EXISTS (SELECT 1 FROM ship_shipments sh WHERE sh.group_id = g.id AND sh.status = 'delivered' AND sh.delivered_at <= DATE_SUB(UTC_TIMESTAMP(6), INTERVAL COALESCE(g.hold_days_snapshot, ${holdParam}) DAY))
  AND NOT EXISTS (SELECT 1 FROM ord_returns r WHERE r.group_id = g.id AND r.status IN ('requested','approved','received'))
  AND NOT EXISTS (SELECT 1 FROM ord_notes n WHERE n.group_id = g.id AND n.kind = 'discrepancy' AND NOT EXISTS (SELECT 1 FROM ord_discrepancy_resolutions x WHERE x.note_id = n.id))`;
const NOT_ACTIVE = "NOT EXISTS (SELECT 1 FROM fin_settlement_items i WHERE i.group_id = g.id AND i.active = 1)";

export const holdDays = (q: Queryable) => getSettingInt(q, "settlement_hold_days", 0);

async function termsSnapshot(q: Queryable) {
  const t = (await q.query<any>("SELECT id, body_hash FROM seller_terms_versions WHERE status = 'published' ORDER BY version DESC LIMIT 1")).rows[0];
  return t ? `${t.id}:${t.body_hash}` : null;
}
async function bankVerification(q: Queryable, sellerId: string) {
  const r = (await q.query<any>("SELECT id FROM seller_verifications WHERE seller_id = $1 AND kind = 'bank' AND superseded_at IS NULL AND status = 'approved' ORDER BY created_at DESC LIMIT 1", [sellerId])).rows[0];
  return (r?.id as string | undefined) ?? null;
}

export async function settlementPreview(q: Queryable, sellerId: string) {
  let allowed = true; let blockers: string[] = [];
  try { await assertSettlementAllowed(q, sellerId); } catch (e) { allowed = false; const he = e as HttpError; blockers = (he.extra as any)?.reasons ?? [he.code ?? "blocked"]; }
  const hold = await holdDays(q);
  const base = `FROM orders_groups g WHERE g.seller_id = $1 AND g.payment_status IN ('paid') AND g.fulfillment_status <> 'cancelled' AND ${NOT_ACTIVE}`;
  const all = (await q.query<any>(`SELECT g.id, g.number, g.order_id, COALESCE(g.hold_days_snapshot, $2) AS hold_used, g.hold_terms_ref, ${NET} AS net, (${ELIG("$2")}) AS ok ${base} ORDER BY g.number`, [sellerId, hold])).rows;
  const groups = all.filter((r) => Number(r.ok) === 1 && BigInt(r.net) > 0n);
  const eligible = groups.reduce((n, r) => n + BigInt(r.net), 0n);
  const held = all.filter((r) => Number(r.ok) !== 1 && BigInt(r.net) > 0n).reduce((n, r) => n + BigInt(r.net), 0n);
  const payable = await sellerPayable(q, sellerId);
  const inFlight = BigInt((await q.query<{ n: bigint | null }>("SELECT COALESCE(SUM(amount_rial),0) AS n FROM fin_settlements WHERE seller_id = $1 AND status IN ('requested','approved')", [sellerId])).rows[0]!.n ?? 0n);
  const paidOut = BigInt((await q.query<{ n: bigint | null }>("SELECT COALESCE(SUM(amount_rial),0) AS n FROM fin_settlements WHERE seller_id = $1 AND status = 'paid'", [sellerId])).rows[0]!.n ?? 0n);
  const free = payable - inFlight; const settleable = !allowed ? 0n : eligible < (free > 0n ? free : 0n) ? eligible : (free > 0n ? free : 0n);
  return { dryRun: true, settlementAllowed: allowed, blockers, holdDays: hold,
    sellerPayable: s(payable), held: s(held), eligible: s(eligible), settleable: s(settleable), inFlight: s(inFlight), paidOut: s(paidOut), debt: s(payable < 0n ? -payable : 0n),
    groups: groups.map((r) => ({ id: r.id, number: r.number, orderId: r.order_id, net: s(r.net), holdDays: Number(r.hold_used), holdTerms: r.hold_terms_ref ?? "live" })) };
}
const dto = (r: any) => ({ id: r.id, sellerId: r.seller_id, status: r.status, amount: s(r.amount_rial), requestedBy: r.requested_by, reviewedBy: r.reviewed_by, rejectReason: r.reject_reason, staleReason: r.stale_reason, payoutRef: r.payout_ref, paidAt: r.paid_at, createdAt: r.created_at, bankVerificationId: r.bank_verification_id, termsSnapshot: r.terms_snapshot, holdDaysSnapshot: r.hold_days_snapshot, installationSnapshot: r.installation_snapshot ? JSON.parse(r.installation_snapshot) : null });

/** جزئیات یک تسویه با ردیف‌های مرسوله؛ فروشنده فقط تسویهٔ خودش (وگرنه ۴۰۴). */
export async function settlementDetail(pool: Pool, p: { isAdmin: boolean; sellerIds: string[] }, id: string) {
  const st = (await pool.query<any>("SELECT * FROM fin_settlements WHERE id = $1", [uuid(id)])).rows[0];
  if (!st || (!p.isAdmin && !p.sellerIds.includes(st.seller_id))) throw new HttpError(404, "not_found", "تسویه پیدا نشد.");
  const items = (await pool.query<any>("SELECT i.group_id, i.amount_rial, i.active, i.hold_days_applied, i.hold_terms_ref, g.number AS group_number, o.number AS order_number FROM fin_settlement_items i JOIN orders_groups g ON g.id = i.group_id JOIN orders_orders o ON o.id = g.order_id WHERE i.settlement_id = $1 ORDER BY g.number", [st.id])).rows
    .map((r) => ({ groupId: r.group_id, group: r.group_number, order: r.order_number, amount: s(r.amount_rial), active: !!r.active, holdDays: r.hold_days_applied === null ? null : Number(r.hold_days_applied), holdTerms: r.hold_terms_ref ?? null }));
  const seller = (await pool.query<any>("SELECT name, slug FROM sellers_sellers WHERE id = $1", [st.seller_id])).rows[0];
  return { settlement: { ...dto(st), sellerName: seller?.name ?? "", sellerSlug: seller?.slug ?? "" }, items };
}

export async function requestSettlement(pool: Pool, p: Principal, sellerId: string, body: unknown, requestId?: string) {
  const b = z.object({ idempotencyKey: KEY }).strict().parse(body);
  const dup = (await pool.query<any>("SELECT * FROM fin_settlements WHERE seller_id = $1 AND idempotency_key = $2", [sellerId, b.idempotencyKey])).rows[0];
  if (dup) return { settlement: dto(dup), replayed: true };
  try {
    return await tx(pool, async (q) => {
      await q.query("SELECT id FROM sellers_sellers WHERE id = $1 FOR UPDATE", [sellerId]); // سریال‌سازی با تأیید/پرداخت/تغییر مجوز همان فروشنده
      await assertSettlementAllowed(q, sellerId);
      const pv = await settlementPreview(q, sellerId);
      let cap = BigInt(pv.settleable); const chosen: { id: string; net: bigint; hold: number; ref: string }[] = [];
      for (const g of pv.groups) { const n = BigInt(g.net); if (n <= cap) { chosen.push({ id: g.id, net: n, hold: g.holdDays, ref: g.holdTerms }); cap -= n; } }
      const amount = chosen.reduce((n, x) => n + x.net, 0n);
      if (amount <= 0n) throw new HttpError(409, "nothing_settleable", "مبلغی برای تسویه آماده نیست.");
      const id = randomUUID();
      await q.query("INSERT INTO fin_settlements(id, seller_id, amount_rial, idempotency_key, requested_by, bank_verification_id, terms_snapshot, hold_days_snapshot, installation_snapshot) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [id, sellerId, amount, b.idempotencyKey, p.userId, await bankVerification(q, sellerId), await termsSnapshot(q), pv.holdDays, await installationSettlementSnapshot(q, chosen.map((c) => c.id))]);
      for (const c of chosen) await q.query("INSERT INTO fin_settlement_items(settlement_id, group_id, amount_rial, active, hold_days_applied, hold_terms_ref) VALUES ($1,$2,$3,1,$4,$5)", [id, c.id, c.net, c.hold, c.ref]);
      await audit(q, { actor: p.userId, action: "settlement.requested", entity: "settlement", entityId: id, after: { seller: sellerId, amount: s(amount), groups: chosen.length }, requestId });
      return { settlement: dto((await q.query<any>("SELECT * FROM fin_settlements WHERE id = $1", [id])).rows[0]), replayed: false };
    });
  } catch (e) { if (isDuplicateKey(e)) { const d = (await pool.query<any>("SELECT * FROM fin_settlements WHERE seller_id = $1 AND idempotency_key = $2", [sellerId, b.idempotencyKey])).rows[0]; if (d) return { settlement: dto(d), replayed: true }; throw new HttpError(409, "request_in_progress", "درخواست هم‌زمان دیگری در جریان است."); } throw e; }
}
export async function listSettlements(pool: Pool, filter: { sellerId?: string; status?: string }) {
  const w: string[] = [], a: unknown[] = [];
  if (filter.sellerId) { a.push(filter.sellerId); w.push(`seller_id = $${a.length}`); }
  if (filter.status) { if (!["requested", "approved", "rejected", "paid", "needs_review"].includes(filter.status)) throw new HttpError(400, "validation_error", "وضعیت نامعتبر است."); a.push(filter.status); w.push(`status = $${a.length}`); }
  return (await pool.query<any>(`SELECT * FROM fin_settlements ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY created_at DESC, id LIMIT 200`, a)).rows.map(dto);
}

/** بازبینی مرسوله‌های داخل درخواست با دادهٔ جاری؛ علت اولین مغایرت یا null. مرسوله‌ها به ترتیب id قفل می‌شوند. */
async function staleReason(q: Queryable, st: any, items: any[]): Promise<string | null> {
  const hold = st.hold_days_snapshot ?? (await holdDays(q));
  for (const it of [...items].sort((a, b) => (a.group_id < b.group_id ? -1 : 1))) {
    const g = (await q.query<any>(`SELECT g.id, g.number, ${NET} AS net, (${ELIG("$2")}) AS ok FROM orders_groups g WHERE g.id = $1 FOR UPDATE`, [it.group_id, hold])).rows[0];
    if (!g) return "group_missing";
    if (Number(g.ok) !== 1) return `group_not_eligible:${g.number}`;
    if (BigInt(g.net) !== BigInt(it.amount_rial)) return `amount_changed:${g.number}`;
  }
  const bank = await bankVerification(q, st.seller_id); if ((bank ?? null) !== (st.bank_verification_id ?? null)) return "bank_changed";
  if ((await termsSnapshot(q)) !== (st.terms_snapshot ?? null) && st.terms_snapshot) return "terms_changed";
  return null;
}

export async function reviewSettlement(pool: Pool, p: Principal, id: string, action: "approve" | "reject" | "pay", body: unknown, requestId?: string) {
  const b = z.object({ reason: z.string().trim().min(5).max(300).optional(), payoutRef: z.string().trim().min(3).max(80).optional() }).strict().parse(body ?? {});
  const first = (await pool.query<any>("SELECT seller_id FROM fin_settlements WHERE id = $1", [uuid(id)])).rows[0];
  if (!first) throw new HttpError(404, "not_found", "تسویه پیدا نشد.");
  const out = await tx(pool, async (q) => {
    await q.query("SELECT id FROM sellers_sellers WHERE id = $1 FOR UPDATE", [first.seller_id]); // ترتیب ثابت: فروشنده ← تسویه ← مرسوله‌ها
    const st = (await q.query<any>("SELECT * FROM fin_settlements WHERE id = $1 FOR UPDATE", [id])).rows[0]!;
    const items = (await q.query<any>("SELECT group_id, amount_rial FROM fin_settlement_items WHERE settlement_id = $1", [st.id])).rows;
    if (action === "reject") {
      if (st.status !== "requested" && st.status !== "approved" && st.status !== "needs_review") throw new HttpError(409, "bad_state", "این تسویه قابل رد نیست.");
      if (!b.reason) throw new HttpError(400, "reason_required", "برای رد، دلیل لازم است.");
      await q.query("UPDATE fin_settlements SET status = 'rejected', reviewed_by = $2, reviewed_at = UTC_TIMESTAMP(6), reject_reason = $3 WHERE id = $1", [st.id, p.userId, b.reason]);
      await q.query("UPDATE fin_settlement_items SET active = NULL WHERE settlement_id = $1", [st.id]);
    } else {
      if (action === "approve") {
        if (st.status !== "requested") throw new HttpError(409, "bad_state", "فقط درخواست‌های بازِ تسویه تأیید می‌شوند.");
        if (st.requested_by === p.userId) throw new HttpError(409, "self_review", "درخواست‌دهنده نمی‌تواند تسویهٔ خودش را تأیید کند.");
      } else {
        if (st.status !== "approved") throw new HttpError(409, "bad_state", "فقط تسویهٔ تأییدشده پرداخت می‌شود.");
        if (!b.payoutRef) throw new HttpError(400, "reference_required", "شمارهٔ مرجع پرداخت (آزمایشی) لازم است.");
      }
      await assertSettlementAllowed(q, st.seller_id);
      const why = await staleReason(q, st, items);
      if (why) { // درخواست قدیمی به بازبینی برمی‌گردد (و مرسوله‌ها آزاد می‌شوند)؛ نتیجه پس از commit به‌صورت خطا اعلام می‌شود
        await q.query("UPDATE fin_settlements SET status = 'needs_review', stale_reason = $2 WHERE id = $1", [st.id, why]);
        await q.query("UPDATE fin_settlement_items SET active = NULL WHERE settlement_id = $1", [st.id]);
        await audit(q, { actor: p.userId, action: "settlement.stale", entity: "settlement", entityId: st.id, after: { reason: why, attempted: action }, requestId });
        return { stale: why };
      }
      const amount = BigInt(st.amount_rial);
      if (action === "approve") await q.query("UPDATE fin_settlements SET status = 'approved', reviewed_by = $2, reviewed_at = UTC_TIMESTAMP(6) WHERE id = $1", [st.id, p.userId]);
      else {
        if ((await sellerPayable(q, st.seller_id)) < amount) throw new HttpError(409, "insufficient_payable", "مانده طلب فروشنده از مبلغ تسویه کمتر است (بازپرداخت پس از درخواست).");
        await post(q, "payout", st.id, "تسویهٔ آزمایشی فروشنده (sandbox، بدون وجه واقعی)", [{ account: "seller_payable", sellerId: st.seller_id, debit: amount }, { account: "gateway_funds", credit: amount }]);
        await q.query("UPDATE fin_settlements SET status = 'paid', paid_at = UTC_TIMESTAMP(6), payout_ref = $2 WHERE id = $1", [st.id, b.payoutRef]);
      }
    }
    await audit(q, { actor: p.userId, action: "settlement." + action, entity: "settlement", entityId: st.id, after: { amount: s(st.amount_rial), groups: items.length }, reason: b.reason, requestId });
    return { settlement: dto((await q.query<any>("SELECT * FROM fin_settlements WHERE id = $1", [st.id])).rows[0]) };
  });
  if ("stale" in out) throw new HttpError(409, "settlement_stale", "مبلغ یا صلاحیت این تسویه تغییر کرده است؛ درخواست به بازبینی برگشت.", { reason: out.stale });
  return out;
}
