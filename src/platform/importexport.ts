/** برون‌بری و درون‌ریزی فهرست قیمت/موجودی فروشنده با CSV. درون‌ریزی دو مرحله دارد: پیش‌نمایش (اعتبارسنجی + اثر + گزارش خطا؛ ذخیره می‌شود) و اعمال
 *  (همان طرح ذخیره‌شده، با بازبررسی موجودی/قیمت جاری؛ اگر از زمان پیش‌نمایش چیزی تغییر کرده، آن ردیف رد و گزارش می‌شود). اعمال دوباره = بی‌اثر. */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { tx, type Pool } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";
import * as stock from "../inventory/stock.js";

const MAX_ROWS = 500;
const needSeller = (p: Principal, sid: string) => { if (!p.sellerIds.includes(sid)) throw new HttpError(403, "forbidden", "دسترسی ندارید."); };
const csvCell = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; // جلوگیری از تزریق فرمول
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false; const t = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((x) => x.trim() !== "")) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}
const faDigits = (s: string) => s.replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c))).replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).trim();
const HEAD = ["sku", "product_slug", "name", "price_rial", "on_hand"];
export async function exportCsv(pool: Pool, p: Principal, sellerId: string) {
  needSeller(p, sellerId);
  const rows = (await pool.query<any>("SELECT v.sku, p.slug, v.name, COALESCE(v.price_rial, p.price_rial) AS price, i.on_hand FROM catalog_variants v JOIN catalog_products p ON p.id = v.product_id JOIN inventory_stock i ON i.variant_id = v.id WHERE v.seller_id = $1 AND v.status = 'active' ORDER BY p.slug, v.position, v.sku", [sellerId])).rows;
  return "\uFEFF" + [HEAD.join(","), ...rows.map((r) => [r.sku, r.slug, r.name, String(r.price), r.on_hand].map(csvCell).join(","))].join("\r\n") + "\r\n";
}
interface Change { variantId: string; sku: string; line: number; priceFrom: string; priceTo: string | null; onHandFrom: number; onHandTo: number | null }
export async function preview(pool: Pool, p: Principal, sellerId: string, body: unknown, requestId?: string) {
  needSeller(p, sellerId); const b = z.object({ csv: z.string().min(5).max(400_000) }).strict().parse(body);
  const rows = parseCsv(b.csv); const head = rows.shift()!.map((h) => h.trim().toLowerCase());
  const need = ["sku"]; for (const h of need) if (!head.includes(h)) throw new HttpError(422, "csv_header", "ستون sku در سطر اول لازم است.");
  const allowed = new Set(HEAD); const unknown = head.filter((h) => !allowed.has(h)); if (unknown.length) throw new HttpError(422, "csv_header", `ستون ناشناخته: ${unknown.join("، ")}`);
  if (!head.includes("price_rial") && !head.includes("on_hand")) throw new HttpError(422, "csv_header", "حداقل یکی از ستون‌های price_rial یا on_hand لازم است.");
  if (rows.length > MAX_ROWS) throw new HttpError(413, "too_many_rows", `حداکثر ${MAX_ROWS} ردیف مجاز است.`);
  const col = (r: string[], n: string) => { const i = head.indexOf(n); return i < 0 ? undefined : faDigits(r[i] ?? ""); };
  const errors: { line: number; sku?: string; message: string }[] = []; const changes: Change[] = []; let unchanged = 0; const seen = new Set<string>();
  const vs = new Map((await pool.query<any>("SELECT v.id, v.sku, COALESCE(v.price_rial, p.price_rial) AS price, i.on_hand, i.reserved FROM catalog_variants v JOIN catalog_products p ON p.id = v.product_id JOIN inventory_stock i ON i.variant_id = v.id WHERE v.seller_id = $1 AND v.status = 'active'", [sellerId])).rows.map((r) => [r.sku as string, r]));
  rows.forEach((r, idx) => {
    const line = idx + 2; const sku = col(r, "sku") ?? ""; const err = (m: string) => errors.push({ line, sku: sku || undefined, message: m });
    if (!sku) return err("sku خالی است.");
    if (seen.has(sku)) return err("sku تکراری در فایل."); seen.add(sku);
    const v = vs.get(sku); if (!v) return err("این sku در فروشگاه شما وجود ندارد.");
    const ps = col(r, "price_rial"), os = col(r, "on_hand"); let priceTo: string | null = null, onTo: number | null = null; let bad = false;
    if (ps !== undefined && ps !== "") { if (!/^[1-9]\d{0,14}$/.test(ps)) { err("قیمت باید ریال صحیح مثبت باشد."); bad = true; } else priceTo = ps; }
    if (os !== undefined && os !== "") { if (!/^\d{1,7}$/.test(os) || Number(os) > stock.MAX_STOCK) { err("موجودی باید عدد صحیح بین ۰ و ۱٬۰۰۰٬۰۰۰ باشد."); bad = true; } else if (Number(os) < Number(v.reserved)) { err(`موجودی نمی‌تواند کمتر از رزرو جاری (${v.reserved}) باشد.`); bad = true; } else onTo = Number(os); }
    if (bad) return;
    const priceChanged = priceTo !== null && priceTo !== String(v.price), onChanged = onTo !== null && onTo !== Number(v.on_hand);
    if (!priceChanged && !onChanged) { unchanged++; return; }
    changes.push({ variantId: v.id, sku, line, priceFrom: String(v.price), priceTo: priceChanged ? priceTo : null, onHandFrom: Number(v.on_hand), onHandTo: onChanged ? onTo : null });
  });
  const id = randomUUID();
  await pool.query("INSERT INTO imp_jobs(id, seller_id, kind, plan, errors, created_by) VALUES ($1,$2,'price_stock',$3,$4,$5)", [id, sellerId, JSON.stringify(changes), JSON.stringify(errors), p.userId]);
  void requestId;
  return { id, totalRows: rows.length, valid: changes.length + unchanged, changed: changes.length, unchanged, errorCount: errors.length, errors, impact: { priceChanges: changes.filter((c) => c.priceTo).length, stockChanges: changes.filter((c) => c.onHandTo !== null).length }, changes };
}
export async function apply(pool: Pool, p: Principal, sellerId: string, jobId: string, body: unknown, requestId?: string) {
  needSeller(p, sellerId); const b = z.object({ skipInvalid: z.boolean().default(false) }).strict().parse(body ?? {});
  if (!z.string().uuid().safeParse(jobId).success) throw new HttpError(404, "not_found", "پیدا نشد.");
  return tx(pool, async (q) => {
    const job = (await q.query<any>("SELECT * FROM imp_jobs WHERE id = $1 AND seller_id = $2 FOR UPDATE", [jobId, sellerId])).rows[0]; if (!job) throw new HttpError(404, "not_found", "پیدا نشد.");
    if (job.status === "applied") { const r = job.result ? JSON.parse(job.result) : { applied: Number(job.applied_n), skipped: [] }; return { id: jobId, status: "applied", applied: r.applied as number, skipped: r.skipped as { sku: string; message: string }[], replayed: true }; }
    const errors = JSON.parse(job.errors) as unknown[]; if (errors.length && !b.skipInvalid) throw new HttpError(409, "has_errors", "فایل خطا دارد؛ ابتدا اصلاح کنید یا ردیف‌های نامعتبر را صریحاً نادیده بگیرید.", { errorCount: errors.length });
    const plan = JSON.parse(job.plan) as Change[]; let n = 0; const skipped: { sku: string; message: string }[] = [];
    for (const c of plan) {
      // هر ردیف: همه یا هیچ (savepoint). هر خطا/ناسازگاری، همهٔ اثرهای همان ردیف را (قیمت، نسخه، موجودی، دفتر حرکت) برمی‌گرداند.
      await q.query("SAVEPOINT imp_row");
      const reject = async (message: string) => { await q.query("ROLLBACK TO SAVEPOINT imp_row"); await q.query("RELEASE SAVEPOINT imp_row"); skipped.push({ sku: c.sku, message }); };
      try {
        const cur = (await q.query<any>("SELECT v.product_id, v.status AS vstatus, p.status AS pstatus, COALESCE(v.price_rial, p.price_rial) AS price, i.on_hand, i.reserved FROM catalog_variants v JOIN catalog_products p ON p.id = v.product_id JOIN inventory_stock i ON i.variant_id = v.id WHERE v.id = $1 AND v.seller_id = $2 AND p.seller_id = $2 FOR UPDATE", [c.variantId, sellerId])).rows[0];
        if (!cur) { await reject("تنوع دیگر وجود ندارد یا متعلق به این فروشگاه نیست."); continue; }
        if (cur.vstatus !== "active" || cur.pstatus === "archived") { await reject("تنوع یا محصول دیگر فعال نیست."); continue; }
        if (String(cur.price) !== c.priceFrom || Number(cur.on_hand) !== c.onHandFrom) { await reject("از زمان پیش‌نمایش تغییر کرده است؛ دوباره پیش‌نمایش بگیرید."); continue; }
        if (c.onHandTo !== null && c.onHandTo < Number(cur.reserved)) { await reject(`موجودی پیشنهادی کمتر از رزرو جاری (${cur.reserved}) است.`); continue; }
        if (c.priceTo) { await q.query("UPDATE catalog_variants SET price_rial = $2 WHERE id = $1", [c.variantId, c.priceTo]); await q.query("UPDATE catalog_products SET version = version + 1 WHERE id = $1", [cur.product_id]); }
        if (c.onHandTo !== null) await stock.setOnHand(q, c.variantId, c.onHandTo, { actor: p.userId, reason: "درون‌ریزی CSV", ref: `import:${jobId}` });
        await q.query("RELEASE SAVEPOINT imp_row"); n++;
      } catch (e) {
        if (e instanceof stock.StockError) { await reject(e.message); continue; }
        throw e; // خطای غیرمنتظره: کل تراکنش برمی‌گردد
      }
    }
    const result = { applied: n, skipped };
    await q.query("UPDATE imp_jobs SET status = 'applied', applied_n = $2, result = $3, applied_at = CURRENT_TIMESTAMP(6) WHERE id = $1", [jobId, n, JSON.stringify(result)]);
    await audit(q, { actor: p.userId, action: "import.applied", entity: "import", entityId: jobId, after: { applied: n, skipped: skipped.length }, requestId });
    return { id: jobId, status: "applied", ...result, replayed: false };
  });
}
