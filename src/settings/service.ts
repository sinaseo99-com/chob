/** تنظیمات نسخه‌دار. مقدار پیش‌فرض صفر/خالی است و هیچ سیاستی اختراع نمی‌شود؛ مقادیر «confirmed» فقط با اقدام صریح مدیر اعمال می‌شوند. */
import { z } from "zod";
import { tx, type Pool, type Queryable } from "../db/pool.js";
import { audit, HttpError, type Principal } from "../iam/service.js";

export const SETTING_KEYS = {
  settlement_hold_days: { label: "مهلت نگهداشت تسویه پس از تحویل (روز)", int: { min: 0, max: 365 } },
  deposit_remaining_due_days: { label: "مهلت پرداخت مانده پس از بیعانه (روز؛ خالی = بدون مهلت)", int: { min: 1, max: 365 } },
  deposit_remaining_grace_days: { label: "مهلت تمدید/تأخیر مجاز پرداخت مانده (روز)", int: { min: 0, max: 365 } },
  deposit_overdue_action: { label: "رسیدگی پس از تأخیر مانده", enum: ["manual_review", "notify_only"] },
  installation_policy: { label: "نصب: روش ارائه", enum: ["not_offered", "inquiry_required", "fixed_price"] },
  installation_price_rial: { label: "نصب: مبلغ ثابت (ریال)", int: { min: 1, max: 10_000_000_000 } },
  installation_terms: { label: "نصب: شرایط (متن نمایش پیش از تعهد خرید)", text: 400 },
  subscription_sales_enabled: { label: "فروش اشتراک فعال است (تأیید مالک لازم)", enum: ["off", "on"] },
} as const;
type Key = keyof typeof SETTING_KEYS;

export async function getSetting(q: Queryable, key: Key): Promise<string | null> {
  const r = (await q.query<any>("SELECT svalue, status, effective_from FROM app_settings WHERE skey = $1", [key])).rows[0];
  if (!r || r.status !== "confirmed") return null; // فقط مقدار تأییدشده اعمال می‌شود
  if (r.effective_from && new Date(r.effective_from).getTime() > Date.now()) return null;
  return r.svalue as string;
}
export async function getSettingInt(q: Queryable, key: Key, def: number) { const v = await getSetting(q, key); const n = v === null ? NaN : Number(v); return Number.isInteger(n) ? n : def; }

const validate = (key: Key, value: string) => {
  const d: any = SETTING_KEYS[key];
  if (d.int) { const n = Number(value); if (!/^\d{1,12}$/.test(value) || n < d.int.min || n > d.int.max) throw new HttpError(400, "validation_error", `مقدار باید عدد صحیح بین ${d.int.min} و ${d.int.max} باشد.`); }
  else if (d.enum) { if (!d.enum.includes(value)) throw new HttpError(400, "validation_error", "مقدار مجاز نیست."); }
  else if (value.length > d.text) throw new HttpError(400, "validation_error", "متن بیش از حد طولانی است.");
};
export async function listSettings(pool: Pool, p: Principal) {
  if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  const rows = new Map((await pool.query<any>("SELECT * FROM app_settings")).rows.map((r) => [r.skey, r]));
  return Object.entries(SETTING_KEYS).map(([k, d]) => { const r = rows.get(k); return { key: k, label: d.label, value: r?.svalue ?? null, status: r?.status ?? "unset", version: r ? Number(r.version) : 0, effectiveFrom: r?.effective_from ?? null }; });
}
export const SettingIn = z.object({ expectedVersion: z.number().int().min(0), value: z.string().trim().max(500), confirm: z.boolean().default(false), effectiveFrom: z.string().datetime({ offset: true }).optional() }).strict();
export async function putSetting(pool: Pool, p: Principal, key: string, body: unknown, requestId?: string) {
  if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  if (!(key in SETTING_KEYS)) throw new HttpError(404, "not_found", "تنظیم پیدا نشد.");
  const k = key as Key; const b = SettingIn.parse(body); validate(k, b.value);
  return tx(pool, async (q) => {
    const cur = (await q.query<any>("SELECT version, svalue, status FROM app_settings WHERE skey = $1 FOR UPDATE", [k])).rows[0];
    const v = cur ? Number(cur.version) : 0; if (v !== b.expectedVersion) throw new HttpError(409, "version_conflict", "این تنظیم در این فاصله تغییر کرده است؛ صفحه را تازه کن.", { currentVersion: v });
    const status = b.confirm ? "confirmed" : "proposed"; const eff = b.effectiveFrom ? b.effectiveFrom.replace("T", " ").replace(/(Z|[+-]\d\d:\d\d)$/, "") : null;
    if (cur) await q.query("UPDATE app_settings SET svalue=$2, status=$3, effective_from=$4, version=version+1, updated_by=$5 WHERE skey=$1", [k, b.value, status, eff, p.userId]);
    else await q.query("INSERT INTO app_settings(skey, svalue, status, effective_from, updated_by) VALUES ($1,$2,$3,$4,$5)", [k, b.value, status, eff, p.userId]);
    await audit(q, { actor: p.userId, action: "setting.changed", entity: "setting", entityId: k, before: cur ? { value: cur.svalue, status: cur.status } : null, after: { value: b.value, status }, requestId });
    return { key: k, value: b.value, status, version: v + 1 };
  });
}
