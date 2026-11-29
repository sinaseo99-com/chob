import type { Pool } from "../db/pool.js";
import type { AppConfig } from "../shared/config.js";
import { makeStore } from "../storage/adapter.js";
import { SETTING_KEYS, BUSINESS_KEYS, getSetting } from "../settings/service.js";
import { testArea } from "../storage/probe.js";

/** وضعیت واقعی آمادگی انتشار: همه از سرور/محیط خوانده می‌شود، نه تیک دستی. وضعیت‌ها: ok | sandbox | blocked | unset | info. نام متغیر محیطی فقط به‌صورت نام می‌آید، هرگز مقدار. */
export type Check = { key: string; label: string; status: "ok" | "sandbox" | "blocked" | "unset" | "info"; detail: string; env?: string; steps?: Record<string, { state: string; detail: string }>; testedAt?: string | null };
export async function readiness(pool: Pool, cfg: AppConfig): Promise<{ checks: Check[]; generatedAt: string }> {
  const checks: Check[] = [];
  try { const v = (await pool.query<any>("SELECT VERSION() AS v")).rows[0]; checks.push({ key: "db", label: "پایگاه داده", status: "ok", detail: `اتصال برقرار است (${String(v.v).split("-")[0]}…)` }); }
  catch { checks.push({ key: "db", label: "پایگاه داده", status: "blocked", detail: "اتصال برقرار نیست.", env: "DATABASE_URL" }); }
  const store = makeStore(cfg);
  for (const area of ["private", "public"] as const) {
    const r = await testArea(store, area, false);
    const label = area === "private" ? "فضای ذخیرهٔ خصوصی (مدارک)" : "فضای ذخیرهٔ عمومی (رسانه/لوگو)";
    const st = r.configured.state === "unsupported" ? "blocked" : r.connection.state === "failed" || r.readWrite.state === "failed" ? "blocked"
      : r.connection.state === "ok" && r.readWrite.state === "ok" ? (r.durable ? "ok" : "sandbox") : "info";
    checks.push({ key: area === "private" ? "storage_private" : "storage_public", label, status: st, detail: r.configured.state === "unsupported" ? r.configured.detail : `پیکربندی: ${r.configured.detail}${r.testedAt ? "" : " — اتصال و خواندن/نوشتن هنوز آزموده نشده (دکمهٔ «اجرای آزمون»)."}`,
      steps: { configured: r.configured, connection: r.connection, readWrite: r.readWrite }, testedAt: r.testedAt, env: r.configured.state === "unsupported" ? (area === "private" ? "S3_* یا STORAGE_DIR" : "S3_*، STORAGE_DIR یا BLOB_READ_WRITE_TOKEN") : undefined });
  }
  checks.push({ key: "sms", label: "پیامک", status: cfg.SMS_ADAPTER === "sandbox" ? "sandbox" : "ok", detail: cfg.SMS_ADAPTER === "sandbox" ? "آداپتر sandbox؛ پیامک واقعی ارسال نمی‌شود." : `آداپتر ${cfg.SMS_ADAPTER}`, env: cfg.SMS_ADAPTER === "sandbox" ? "SMS_ADAPTER" : undefined });
  checks.push({ key: "gateway", label: "درگاه پرداخت", status: cfg.PAYMENT_ADAPTER === "sandbox" ? "sandbox" : "ok", detail: cfg.PAYMENT_ADAPTER === "sandbox" ? "آداپتر sandbox؛ هیچ پرداخت واقعی انجام نمی‌شود." : `آداپتر ${cfg.PAYMENT_ADAPTER}`, env: cfg.PAYMENT_ADAPTER === "sandbox" ? "PAYMENT_ADAPTER" : undefined });
  checks.push({ key: "env", label: "محیط اجرا", status: cfg.APP_ENV === "production" ? "ok" : "info", detail: `APP_ENV=${cfg.APP_ENV}` });
  const policyKeys = Object.keys(SETTING_KEYS).filter((k) => !(BUSINESS_KEYS as readonly string[]).includes(k));
  const cur = async (k: string) => (await getSetting(pool, k as never));
  const curVals = await Promise.all(Object.keys(SETTING_KEYS).map(async (k) => [k, await cur(k)] as const)); const have = new Map(curVals);
  const policyOk = policyKeys.filter((k) => have.get(k) !== null).length;
  checks.push({ key: "settings", label: "تنظیمات مالی/سیاستی", status: policyOk === policyKeys.length ? "ok" : "unset", detail: `${policyOk} از ${policyKeys.length} دارای مقدار تأییدشدهٔ مؤثر؛ مقدار تأییدنشده یا زمان‌بندی‌شدهٔ آینده اعمال نمی‌شود.` });
  const n = async (sql: string) => Number(((await pool.query<any>(sql)).rows[0] as { n: bigint }).n);
  checks.push({ key: "content", label: "محتوای عمومی", status: "info", detail: `${await n("SELECT COUNT(*) AS n FROM content_articles WHERE status='published'")} مقالهٔ منتشرشده، ${await n("SELECT COUNT(*) AS n FROM content_pages WHERE status='published'")} صفحهٔ منتشرشده، ${await n("SELECT COUNT(*) AS n FROM content_menus")} منوی ذخیره‌شده.` });
  const sellers = await n("SELECT COUNT(*) AS n FROM sellers_sellers WHERE kind = 'platform'").catch(() => -1);
  checks.push({ key: "own_seller", label: "فروشندهٔ خود سایت (own)", status: sellers === 1 ? "ok" : "blocked", detail: sellers === 1 ? "دقیقاً یک فروشندهٔ own وجود دارد." : "وضعیت فروشندهٔ own نامعتبر است." });
  const missing = BUSINESS_KEYS.filter((k) => have.get(k) === null);
  checks.push({ key: "business", label: "هویت حقوقی/تجاری (نام شرکت، شناسه‌ها، نشانی)", status: missing.length === 0 ? "ok" : "unset",
    detail: missing.length === 0 ? "همهٔ موارد از تنظیمات تأییدشده خوانده شد." : `${BUSINESS_KEYS.length - missing.length} از ${BUSINESS_KEYS.length} مورد تأییدشده؛ ناقص: ${missing.map((k) => SETTING_KEYS[k].label).join("، ")}. مقدار ساخته نمی‌شود؛ تا تکمیل، صفحه‌های حقوقی نهایی نیستند.` });
  return { checks, generatedAt: new Date().toISOString() };
}

/** آزمون واقعی اتصال و خواندن/نوشتن برای هر دو ناحیه؛ فقط با درخواست صریح مدیر اجرا می‌شود (فایل آزمایشی ساخته و حذف می‌شود). */
export async function storageTest(cfg: AppConfig) { const store = makeStore(cfg); return { adapter: store.kind, areas: [await testArea(store, "private", true), await testArea(store, "public", true)] }; }
