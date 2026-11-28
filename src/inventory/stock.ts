/**
 * هستهٔ موجودی (ارتقای ADR-005 از spike به ماژول): همهٔ تغییرها با یک UPDATE شرطی اتمی انجام می‌شود؛
 * شرط (موجودی کافی/رزرو کافی) داخل خود دستور است نه «اول بخوان، بعد بنویس»، پس رقابت هم‌زمان نمی‌تواند موجودی را منفی کند.
 * هر تغییر یک ردیف در دفتر فقط‌افزودنی inventory_movements دارد. باید داخل تراکنش فراخوانی شود.
 */
import type { Queryable } from "../db/pool.js";

export class StockError extends Error { constructor(public code: "insufficient" | "below_reserved" | "over_max" | "not_found", message: string) { super(message); } }
export const MAX_STOCK = 1_000_000;
interface Meta { reason?: string; ref?: string | null; actor?: string | null }

async function ledger(q: Queryable, variantId: string, kind: string, delta: number, m: Meta) {
  const r = (await q.query<{ on_hand: number; reserved: number }>("SELECT on_hand, reserved FROM inventory_stock WHERE variant_id = $1", [variantId])).rows[0]!;
  await q.query("INSERT INTO inventory_movements(variant_id, kind, delta, on_hand_after, reserved_after, reason, ref, actor_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
    [variantId, kind, delta, r.on_hand, r.reserved, (m.reason ?? "").slice(0, 120), m.ref ?? null, m.actor ?? null]);
  return r;
}

export async function createStock(q: Queryable, variantId: string, onHand: number, m: Meta = {}) {
  if (onHand < 0 || onHand > MAX_STOCK) throw new StockError("over_max", "موجودی خارج از بازه است.");
  await q.query("INSERT INTO inventory_stock(variant_id, on_hand, reserved) VALUES ($1,$2,0)", [variantId, onHand]);
  await ledger(q, variantId, "initial", onHand, { reason: "موجودی اولیه", ...m });
}

/** تغییر نسبی موجودی فیزیکی. شرط: نتیجه کمتر از رزرو نشود و از سقف نگذرد. */
export async function adjust(q: Queryable, variantId: string, delta: number, m: Meta = {}) {
  if (!Number.isInteger(delta) || delta === 0) throw new StockError("insufficient", "مقدار تغییر معتبر نیست.");
  const u = await q.query("UPDATE inventory_stock SET on_hand = on_hand + $2, updated_at = UTC_TIMESTAMP(6) WHERE variant_id = $1 AND on_hand + $2 >= reserved AND on_hand + $2 <= $3", [variantId, delta, MAX_STOCK]);
  if (u.rowCount !== 1) {
    const ex = (await q.query("SELECT 1 FROM inventory_stock WHERE variant_id = $1", [variantId])).rowCount;
    throw new StockError(!ex ? "not_found" : delta < 0 ? "below_reserved" : "over_max", !ex ? "موجودی یافت نشد." : delta < 0 ? "موجودی کمتر از مقدار رزروشده یا موجود نمی‌شود." : "موجودی از سقف مجاز بیشتر می‌شود.");
  }
  return ledger(q, variantId, "adjust", delta, m);
}

/** تعیین مقدار مطلق موجودی (فرم محصول): ردیف قفل می‌شود و تفاوت به adjust اتمی می‌رود. */
export async function setOnHand(q: Queryable, variantId: string, target: number, m: Meta = {}) {
  if (!Number.isInteger(target) || target < 0 || target > MAX_STOCK) throw new StockError("over_max", "موجودی خارج از بازه است.");
  const cur = (await q.query<{ on_hand: number }>("SELECT on_hand FROM inventory_stock WHERE variant_id = $1 FOR UPDATE", [variantId])).rows[0];
  if (!cur) throw new StockError("not_found", "موجودی یافت نشد.");
  if (cur.on_hand === target) return;
  await adjust(q, variantId, target - cur.on_hand, { reason: "تنظیم موجودی", ...m });
}

/** رزرو برای سفارش: فقط اگر موجودیِ آزاد کافی باشد. */
export async function reserve(q: Queryable, variantId: string, qty: number, m: Meta = {}) {
  if (!Number.isInteger(qty) || qty <= 0) throw new StockError("insufficient", "تعداد معتبر نیست.");
  const u = await q.query("UPDATE inventory_stock SET reserved = reserved + $2, updated_at = UTC_TIMESTAMP(6) WHERE variant_id = $1 AND reserved + $2 <= on_hand", [variantId, qty]);
  if (u.rowCount !== 1) throw new StockError("insufficient", "موجودی کافی نیست.");
  return ledger(q, variantId, "reserve", qty, m);
}
export async function release(q: Queryable, variantId: string, qty: number, m: Meta = {}) {
  const u = await q.query("UPDATE inventory_stock SET reserved = reserved - $2, updated_at = UTC_TIMESTAMP(6) WHERE variant_id = $1 AND reserved >= $2", [variantId, qty]);
  if (u.rowCount !== 1) throw new StockError("insufficient", "رزرو کافی برای آزادسازی نیست.");
  return ledger(q, variantId, "release", -qty, m);
}
/** تحویل/خروج قطعی: هم رزرو و هم موجودی فیزیکی کم می‌شود. */
export async function fulfil(q: Queryable, variantId: string, qty: number, m: Meta = {}) {
  const u = await q.query("UPDATE inventory_stock SET reserved = reserved - $2, on_hand = on_hand - $2, updated_at = UTC_TIMESTAMP(6) WHERE variant_id = $1 AND reserved >= $2", [variantId, qty]);
  if (u.rowCount !== 1) throw new StockError("insufficient", "رزرو کافی برای خروج نیست.");
  return ledger(q, variantId, "fulfil", -qty, m);
}
