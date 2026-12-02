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
  // هویت تجاری: هیچ مقداری ساخته نمی‌شود؛ فقط آنچه مالک وارد و تأیید کند.
  business_legal_name: { label: "نام حقوقی/تجاری", text: 200 },
  business_registration_no: { label: "شمارهٔ ثبت", text: 60 },
  business_national_id: { label: "شناسهٔ ملی / کد اقتصادی", text: 60 },
  business_address: { label: "نشانی قانونی", text: 400 },
  business_phone: { label: "تلفن تماس رسمی", text: 40 },
} as const;
export const BUSINESS_KEYS = ["business_legal_name", "business_registration_no", "business_national_id", "business_address", "business_phone"] as const;
type Key = keyof typeof SETTING_KEYS;
/** زیرساخت لازم برای فروش اشتراک (طرح/صورتحساب دوره‌ای/لغو/تمدید) هنوز ساخته نشده است؛ تا آن زمان فعال‌سازی «on» رد می‌شود و هیچ‌جا اثری ندارد. */
export const SUBSCRIPTION_INFRA = { ready: false, missing: ["subscription_plans", "recurring_billing", "renewal_and_cancellation", "subscription_terms"] } as const;
/** مقدار مؤثرِ فروش اشتراک: همیشه false تا زیرساخت آماده شود، حتی اگر دادهٔ قدیمی «on» داشته باشد. */
export const subscriptionSalesEnabled = async (_q: Queryable): Promise<boolean> => SUBSCRIPTION_INFRA.ready as boolean;
/** تنظیم‌هایی که اثر مالی/حقوقی دارند: پیشنهاد هیچ اثری ندارد و فقط تأیید صریح مدیر (confirm) آن را فعال می‌کند. */
export const FINANCIAL_KEYS: Key[] = ["settlement_hold_days", "deposit_remaining_due_days", "deposit_remaining_grace_days", "deposit_overdue_action", "installation_policy", "installation_price_rial", "installation_terms", "subscription_sales_enabled"];

/** مقدار مؤثر = آخرین نسخهٔ «تأییدشده» که زمان اثرش رسیده است. پیشنهادها و نسخه‌های آیندهٔ تأییدشده مقدار جاری را تغییر نمی‌دهند. */
export async function getSetting(q: Queryable, key: Key, at: Date = new Date()): Promise<string | null> {
  const r = (await q.query<any>("SELECT svalue FROM app_setting_versions WHERE skey = $1 AND status = 'confirmed' AND (effective_from IS NULL OR effective_from <= $2) ORDER BY COALESCE(effective_from, created_at) DESC, version DESC LIMIT 1", [key, at])).rows[0];
  return r ? (r.svalue as string) : null;
}
/** مقدار مؤثر همراه با شمارهٔ نسخه (برای ثبت ردیابی‌پذیر شرایط پذیرفته‌شده)؛ بدون نسخهٔ تأییدشده: { value: null, version: 0 }. */
export async function getSettingRef(q: Queryable, key: Key, at: Date = new Date()): Promise<{ value: string | null; version: number }> {
  const r = (await q.query<any>("SELECT svalue, version FROM app_setting_versions WHERE skey = $1 AND status = 'confirmed' AND (effective_from IS NULL OR effective_from <= $2) ORDER BY COALESCE(effective_from, created_at) DESC, version DESC LIMIT 1", [key, at])).rows[0];
  return r ? { value: r.svalue as string, version: Number(r.version) } : { value: null, version: 0 };
}
export async function getSettingInt(q: Queryable, key: Key, def: number, at?: Date) { const v = await getSetting(q, key, at); const n = v === null ? NaN : Number(v); return Number.isInteger(n) ? n : def; }

const validate = (key: Key, value: string, confirm = false) => {
  if (key === "subscription_sales_enabled" && value === "on" && confirm) throw new HttpError(409, "infrastructure_missing", "فروش اشتراک هنوز زیرساخت ندارد؛ فعال‌سازی ممکن نیست.", { missing: SUBSCRIPTION_INFRA.missing });
  const d: any = SETTING_KEYS[key];
  if (d.int) { const n = Number(value); if (!/^\d{1,12}$/.test(value) || n < d.int.min || n > d.int.max) throw new HttpError(400, "validation_error", `مقدار باید عدد صحیح بین ${d.int.min} و ${d.int.max} باشد.`); }
  else if (d.enum) { if (!d.enum.includes(value)) throw new HttpError(400, "validation_error", "مقدار مجاز نیست."); }
  else if (value.length > d.text) throw new HttpError(400, "validation_error", "متن بیش از حد طولانی است.");
  else if (value.trim().length < 2) throw new HttpError(400, "validation_error", "متن خالی/بسیار کوتاه پذیرفته نمی‌شود.");
};
export async function listSettings(pool: Pool, p: Principal) {
  if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  const heads = new Map((await pool.query<any>("SELECT skey, version FROM app_settings")).rows.map((r) => [r.skey, Number(r.version)]));
  const vers = (await pool.query<any>("SELECT * FROM app_setting_versions ORDER BY skey, version")).rows;
  const now = Date.now();
  return Object.entries(SETTING_KEYS).map(([k, d]) => {
    const mine = vers.filter((r) => r.skey === k);
    const iso = (r: any) => (r?.effective_from ? new Date(r.effective_from).toISOString() : null);
    const live = mine.filter((r) => r.status === "confirmed" && (!r.effective_from || new Date(r.effective_from).getTime() <= now)).sort((a, b) => (new Date(b.effective_from ?? b.created_at).getTime() - new Date(a.effective_from ?? a.created_at).getTime()) || (b.version - a.version))[0];
    const scheduled = mine.filter((r) => r.status === "confirmed" && r.effective_from && new Date(r.effective_from).getTime() > now).sort((a, b) => new Date(a.effective_from).getTime() - new Date(b.effective_from).getTime());
    const lastProposal = [...mine].reverse().find((r) => r.status === "proposed");
    const pick = (r: any) => (r ? { value: r.svalue as string, version: Number(r.version), effectiveFrom: iso(r) } : null);
    // value/status/effectiveFrom: سازگار با کلاینت‌های قبلی = مقدار مؤثر جاری
    return { key: k, label: d.label, financial: FINANCIAL_KEYS.includes(k as Key), blocked: k === "subscription_sales_enabled" ? { reason: "infrastructure_missing", missing: SUBSCRIPTION_INFRA.missing } : null, value: live?.svalue ?? null, status: live ? "confirmed" : (lastProposal ? "proposed" : "unset"), version: heads.get(k) ?? 0, effectiveFrom: iso(live),
      current: pick(live), proposed: lastProposal && (!live || Number(lastProposal.version) > Number(live.version)) ? pick(lastProposal) : null, scheduled: scheduled.map(pick) };
  });
}
export const SettingIn = z.object({ expectedVersion: z.number().int().min(0), value: z.string().trim().max(500), confirm: z.boolean().default(false), effectiveFrom: z.string().datetime({ offset: true }).optional() }).strict();
export async function putSetting(pool: Pool, p: Principal, key: string, body: unknown, requestId?: string) {
  if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
  if (!(key in SETTING_KEYS)) throw new HttpError(404, "not_found", "تنظیم پیدا نشد.");
  const k = key as Key; const b = SettingIn.parse(body); validate(k, b.value, b.confirm);
  return tx(pool, async (q) => {
    // سطر «سر» قفل همروندی است؛ نسخه‌ها هرگز بازنویسی نمی‌شوند، فقط نسخهٔ تازه اضافه می‌شود.
    let head = (await q.query<any>("SELECT version FROM app_settings WHERE skey = $1 FOR UPDATE", [k])).rows[0];
    if (!head) { await q.query("INSERT INTO app_settings(skey, svalue, status, version, updated_by) VALUES ($1,$2,'proposed',0,$3)", [k, b.value, p.userId]); head = { version: 0 }; }
    const v = Number(head.version); if (v !== b.expectedVersion) throw new HttpError(409, "version_conflict", "این تنظیم در این فاصله تغییر کرده است؛ صفحه را تازه کن.", { currentVersion: v });
    const status = b.confirm ? "confirmed" : "proposed";
    // زمان با offset به لحظهٔ UTC تبدیل می‌شود (نه حذف offset). تأیید بدون زمان = از همین لحظه.
    const eff = b.effectiveFrom ? new Date(b.effectiveFrom) : (b.confirm ? new Date() : null);
    if (eff && Number.isNaN(eff.getTime())) throw new HttpError(400, "validation_error", "زمان اثر معتبر نیست.");
    const before = await getSetting(q, k);
    await q.query("INSERT INTO app_setting_versions(skey, version, svalue, status, effective_from, created_by) VALUES ($1,$2,$3,$4,$5,$6)", [k, v + 1, b.value, status, eff, p.userId]);
    await q.query("UPDATE app_settings SET svalue=$2, status=$3, effective_from=$4, version=$5, updated_by=$6 WHERE skey=$1", [k, b.value, status, eff, v + 1, p.userId]);
    await audit(q, { actor: p.userId, action: "setting.changed", entity: "setting", entityId: k, before: { currentValue: before }, after: { value: b.value, status, effectiveFrom: eff ? eff.toISOString() : null }, requestId });
    return { key: k, value: b.value, status, version: v + 1, effectiveFrom: eff ? eff.toISOString() : null, currentValue: await getSetting(q, k) };
  });
}
