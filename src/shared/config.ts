import { z } from "zod";

const Env = z.object({
  APP_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  DATABASE_URL: z.string().default("mysql://root@127.0.0.1:33061/homee_dev"),
  API_PORT: z.coerce.number().int().default(4000),
  PAYMENT_ADAPTER: z.string().default("sandbox"),
  SMS_ADAPTER: z.string().default("sandbox"),
  /** کلید HMAC برای هش نشست و کد ورود. در staging/production اجباری و حداقل ۳۲ نویسه؛ هرگز در مخزن نیست. */
  AUTH_SECRET: z.string().min(32).optional(),
  PII_KEY: z.string().regex(/^[0-9a-f]{64}$/).optional(), // کلید AES-256 دادهٔ حساس (۶۴ هگز)؛ در staging/production لازم
  STORAGE_DIR: z.string().optional(), // ریشهٔ storage خصوصی مدارک (آداپتر دیسک)؛ مسیر واقعی تولید باید storage پایدار باشد
  /** کد ورود ثابت؛ فقط در development/test مجاز است (در غیر این صورت راه‌اندازی رد می‌شود). */
  OTP_FIXED_CODE: z.string().regex(/^\d{5}$/).optional(),
  /** مبدأهای مجاز برای درخواست‌های تغییردهنده (Origin)، جداشده با ویرگول. */
  ALLOWED_ORIGINS: z.string().default("http://127.0.0.1:3000,http://localhost:3000"),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(168),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(120),
  OTP_RESEND_SECONDS: z.coerce.number().int().min(0).default(60),
  OTP_MAX_PER_MOBILE: z.coerce.number().int().positive().default(3),
  OTP_MAX_PER_IP: z.coerce.number().int().positive().default(20),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  /** فقط وقتی پشت پروکسیِ قابل‌اعتماد (Next) هستیم X-Forwarded-For معتبر است. */
  TRUST_PROXY: z.enum(["0", "1"]).default("0"),
});
export type AppConfig = z.infer<typeof Env>;

export const isDevLike = (c: Pick<AppConfig, "APP_ENV">) => c.APP_ENV === "development" || c.APP_ENV === "test";

/** OPS-01: کلید/آداپتر/کد آزمایشی هرگز با تولید اشتباه نشود. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const c = Env.parse(env);
  if (c.OTP_FIXED_CODE && !isDevLike(c)) throw new Error("OTP_FIXED_CODE فقط در development و test مجاز است");
  if (!isDevLike(c) && !c.AUTH_SECRET) throw new Error("در staging/production مقدار AUTH_SECRET (حداقل ۳۲ نویسه) لازم است");
  if (c.APP_ENV === "production") {
    const bad = [c.PAYMENT_ADAPTER, c.SMS_ADAPTER].filter((a) => a === "sandbox");
    if (bad.length) throw new Error("در محیط production آداپتر sandbox مجاز نیست");
    if (/127\.0\.0\.1|localhost/.test(c.DATABASE_URL)) throw new Error("در محیط production نشانی پایگاه داده محلی مجاز نیست");
  }
  return c;
}
