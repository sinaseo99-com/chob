import type { Pool } from "../db/pool.js";
import type { AppConfig } from "../shared/config.js";
import { makeStore } from "../storage/adapter.js";
import { SETTING_KEYS } from "../settings/service.js";

/** وضعیت واقعی آمادگی انتشار: همه از سرور/محیط خوانده می‌شود، نه تیک دستی. وضعیت‌ها: ok | sandbox | blocked | unset | info. نام متغیر محیطی فقط به‌صورت نام می‌آید، هرگز مقدار. */
export type Check = { key: string; label: string; status: "ok" | "sandbox" | "blocked" | "unset" | "info"; detail: string; env?: string };
export async function readiness(pool: Pool, cfg: AppConfig): Promise<{ checks: Check[]; generatedAt: string }> {
  const checks: Check[] = [];
  try { const v = (await pool.query<any>("SELECT VERSION() AS v")).rows[0]; checks.push({ key: "db", label: "پایگاه داده", status: "ok", detail: `اتصال برقرار است (${String(v.v).split("-")[0]}…)` }); }
  catch { checks.push({ key: "db", label: "پایگاه داده", status: "blocked", detail: "اتصال برقرار نیست.", env: "DATABASE_URL" }); }
  const store = makeStore(cfg);
  checks.push(store.kind === "none" ? { key: "storage", label: "فضای ذخیرهٔ خصوصی", status: "blocked", detail: "فضای پایدار تنظیم نشده است؛ آپلود مدارک/رسانه کار نمی‌کند.", env: "S3_* یا STORAGE_DIR" }
    : { key: "storage", label: "فضای ذخیرهٔ خصوصی", status: store.durable ? "ok" : "sandbox", detail: store.durable ? `آداپتر ${store.kind} (پایدار)` : `آداپتر ${store.kind} (موقت؛ برای تولید پایدار نیست)` });
  checks.push({ key: "sms", label: "پیامک", status: cfg.SMS_ADAPTER === "sandbox" ? "sandbox" : "ok", detail: cfg.SMS_ADAPTER === "sandbox" ? "آداپتر sandbox؛ پیامک واقعی ارسال نمی‌شود." : `آداپتر ${cfg.SMS_ADAPTER}`, env: cfg.SMS_ADAPTER === "sandbox" ? "SMS_ADAPTER" : undefined });
  checks.push({ key: "gateway", label: "درگاه پرداخت", status: cfg.PAYMENT_ADAPTER === "sandbox" ? "sandbox" : "ok", detail: cfg.PAYMENT_ADAPTER === "sandbox" ? "آداپتر sandbox؛ هیچ پرداخت واقعی انجام نمی‌شود." : `آداپتر ${cfg.PAYMENT_ADAPTER}`, env: cfg.PAYMENT_ADAPTER === "sandbox" ? "PAYMENT_ADAPTER" : undefined });
  checks.push({ key: "env", label: "محیط اجرا", status: cfg.APP_ENV === "production" ? "ok" : "info", detail: `APP_ENV=${cfg.APP_ENV}` });
  const rows = (await pool.query<any>("SELECT skey, status FROM app_settings")).rows as { skey: string; status: string }[];
  const total = Object.keys(SETTING_KEYS).length, confirmed = rows.filter((r) => r.status === "confirmed").length, proposed = rows.filter((r) => r.status === "proposed").length;
  checks.push({ key: "settings", label: "تنظیمات مالی/سیاستی", status: confirmed === total ? "ok" : "unset", detail: `${confirmed} از ${total} تأییدشده، ${proposed} پیشنهادی، ${total - confirmed - proposed} تنظیم‌نشده (مقدار تأییدنشده اعمال نمی‌شود).` });
  const n = async (sql: string) => Number(((await pool.query<any>(sql)).rows[0] as { n: bigint }).n);
  checks.push({ key: "content", label: "محتوای عمومی", status: "info", detail: `${await n("SELECT COUNT(*) AS n FROM content_articles WHERE status='published'")} مقالهٔ منتشرشده، ${await n("SELECT COUNT(*) AS n FROM content_pages WHERE status='published'")} صفحهٔ منتشرشده، ${await n("SELECT COUNT(*) AS n FROM content_menus")} منوی ذخیره‌شده.` });
  const sellers = await n("SELECT COUNT(*) AS n FROM sellers_sellers WHERE kind = 'platform'").catch(() => -1);
  checks.push({ key: "own_seller", label: "فروشندهٔ خود سایت (own)", status: sellers === 1 ? "ok" : "blocked", detail: sellers === 1 ? "دقیقاً یک فروشندهٔ own وجود دارد." : "وضعیت فروشندهٔ own نامعتبر است." });
  checks.push({ key: "business", label: "هویت حقوقی/تجاری (نام شرکت، شناسه‌ها، نشانی)", status: "unset", detail: "اطلاعات تجاری واقعی هنوز وارد نشده است و ساخته نمی‌شود؛ تا ورود آن‌ها صفحه‌های حقوقی نهایی نیستند." });
  return { checks, generatedAt: new Date().toISOString() };
}
