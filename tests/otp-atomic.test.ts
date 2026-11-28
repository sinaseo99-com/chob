import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
import { buildServer } from "../src/api/server.js";
import { createSmsSender, type SmsSender } from "../src/iam/sms.js";
import { seedDev, SEED_MOBILES as M } from "../src/dev/seed.js";

const ORIGIN = "http://127.0.0.1:3000";
const SECRET = "t".repeat(40);
let db: Awaited<ReturnType<typeof freshDb>>;
const sent: { mobile: string; text: string }[] = [];
const counting: SmsSender = { kind: "counting", async send(mobile, text) { sent.push({ mobile, text }); } };
type App = ReturnType<typeof buildServer>;
const open = (env: Record<string, string> = {}): App => buildServer(db.url, { sms: counting, env: { APP_ENV: "test", AUTH_SECRET: SECRET, OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "100", OTP_MAX_PER_IP: "1000", ...env } });
const req = (app: App, mobile: string, ip = "10.1.1.1") => app.inject({ method: "POST", url: "/api/auth/otp/request", payload: { mobile }, headers: { origin: ORIGIN }, remoteAddress: ip });
const ver = (app: App, mobile: string, code: string, ip = "10.1.1.1") => app.inject({ method: "POST", url: "/api/auth/otp/verify", payload: { mobile, code }, headers: { origin: ORIGIN }, remoteAddress: ip });
const codeOf = (mobile: string) => /(\d{5})/.exec([...sent].reverse().find((s) => s.mobile === mobile)!.text)![1]!;
const count = async (sql: string, p: unknown[] = []) => Number((await db.pool.query<{ n: bigint }>(sql, p)).rows[0]!.n);
const tally = (rs: { statusCode: number }[]) => rs.reduce<Record<number, number>>((a, r) => ((a[r.statusCode] = (a[r.statusCode] ?? 0) + 1), a), {});

beforeAll(async () => { db = await freshDb("otpatomic"); await up(db.pool, join(import.meta.dirname, "../db/migrations")); await seedDev(db.pool); });
afterAll(async () => { await db.drop(); });

describe("درخواست کد: اتمی بودن فاصله و سقف‌ها (هم‌زمان، دو نمونهٔ API)", () => {
  it("۱۲ درخواست هم‌زمان یک شماره با فاصلهٔ ارسال ۶۰ثانیه: فقط یکی پذیرفته می‌شود", async () => {
    const a = open({ OTP_RESEND_SECONDS: "60" }), b = open({ OTP_RESEND_SECONDS: "60" });
    try {
      const mobile = "09128880001"; const before = sent.length;
      const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => req(i % 2 ? a : b, mobile)));
      expect(tally(rs)).toEqual({ 200: 1, 429: 11 });
      expect(rs.filter((r) => r.statusCode === 429).every((r) => r.json().error.code === "otp_too_soon")).toBe(true);
      expect(await count("SELECT COUNT(*) AS n FROM iam_otp_challenges WHERE mobile = $1", [mobile])).toBe(1);
      expect(sent.length - before).toBe(1); // فقط یک پیامک
      expect(await count("SELECT COUNT(*) AS n FROM iam_otp_challenges WHERE mobile = $1 AND consumed_at IS NULL", [mobile])).toBe(1);
    } finally { await a.close(); await b.close(); }
  });
  it("سقف تعداد برای هر شماره: با ۱۰ درخواست هم‌زمان دقیقاً سقف (۳) پذیرفته می‌شود", async () => {
    const a = open({ OTP_MAX_PER_MOBILE: "3" }), b = open({ OTP_MAX_PER_MOBILE: "3" });
    try {
      const mobile = "09128880002";
      const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => req(i % 2 ? a : b, mobile)));
      expect(tally(rs)).toEqual({ 200: 3, 429: 7 });
      expect(await count("SELECT COUNT(*) AS n FROM iam_otp_challenges WHERE mobile = $1", [mobile])).toBe(3);
      expect(await count("SELECT COUNT(*) AS n FROM iam_otp_challenges WHERE mobile = $1 AND consumed_at IS NULL", [mobile])).toBe(1); // همیشه حداکثر یک کد فعال
    } finally { await a.close(); await b.close(); }
  });
  it("سقف IP: شماره‌های مختلف از یک IP هم‌زمان؛ دقیقاً سقف (۴) و IP دیگر آزاد", async () => {
    const a = open({ OTP_MAX_PER_IP: "4" }), b = open({ OTP_MAX_PER_IP: "4" });
    try {
      const rs = await Promise.all(Array.from({ length: 14 }, (_, i) => req(i % 2 ? a : b, `091288801${String(i).padStart(2, "0")}`, "10.9.9.9")));
      expect(tally(rs)).toEqual({ 200: 4, 429: 10 });
      expect(rs.filter((r) => r.statusCode === 429).every((r) => r.json().error.code === "otp_rate_limited")).toBe(true);
      expect((await req(a, "09128880199", "10.9.9.8")).statusCode).toBe(200);
    } finally { await a.close(); await b.close(); }
  });
  it("پس از راه‌اندازی مجدد: فاصلهٔ ارسال و کد فعال در پایگاه داده می‌مانند و نمونهٔ دوم می‌تواند تأیید کند", async () => {
    const mobile = "09128880003";
    const a = open({ OTP_RESEND_SECONDS: "60" });
    expect((await req(a, mobile)).statusCode).toBe(200); const code = codeOf(mobile);
    await a.close(); // «راه‌اندازی مجدد»
    const b = open({ OTP_RESEND_SECONDS: "60" });
    try {
      const again = await req(b, mobile); expect(again.statusCode).toBe(429); expect(again.json().error.code).toBe("otp_too_soon");
      expect((await ver(b, mobile, code)).statusCode).toBe(200); // همان AUTH_SECRET → کد نمونهٔ قبلی معتبر است
    } finally { await b.close(); }
  });
});

describe("تأیید کد: شمارندهٔ تلاش و مصرف اتمی", () => {
  it("۱۲ تلاش غلط هم‌زمان: شمارنده از سقف نمی‌گذرد و پس از آن کد درست هم رد می‌شود", async () => {
    const a = open(), b = open(); const mobile = "09128880004";
    try {
      await req(a, mobile); const code = codeOf(mobile); const wrong = code === "00000" ? "11111" : "00000";
      const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => ver(i % 2 ? a : b, mobile, wrong)));
      expect(rs.some((r) => r.statusCode === 200)).toBe(false);
      const row = (await db.pool.query<{ attempts: number }>("SELECT attempts FROM iam_otp_challenges WHERE mobile = $1 ORDER BY created_at DESC LIMIT 1", [mobile])).rows[0]!;
      expect(row.attempts).toBe(5); // دقیقاً سقف؛ نه کمتر (شمارش گم‌شده) و نه بیشتر
      expect(await count("SELECT COUNT(*) AS n FROM iam_otp_challenges WHERE mobile = $1 AND consumed_at IS NULL", [mobile])).toBe(0);
      expect((await ver(a, mobile, code)).statusCode).not.toBe(200);
      expect(await count("SELECT COUNT(*) AS n FROM iam_users WHERE mobile = $1", [mobile])).toBe(0);
    } finally { await a.close(); await b.close(); }
  });
  it("رقابت کد درست با رسیدن به سقف: در ۸ دور هرگز بیش از یک ورود و هرگز تلاش بالاتر از سقف", async () => {
    const a = open(), b = open();
    try {
      for (let round = 0; round < 8; round++) {
        const mobile = `091288850${String(round).padStart(2, "0")}`;
        await req(a, mobile); const code = codeOf(mobile); const wrong = code === "00000" ? "11111" : "00000";
        await db.pool.query("UPDATE iam_otp_challenges SET attempts = 3 WHERE mobile = $1", [mobile]); // دو تلاش دیگر تا سقف
        const rs = await Promise.all([ver(a, mobile, wrong), ver(b, mobile, wrong), ver(a, mobile, code), ver(b, mobile, code), ver(a, mobile, wrong), ver(b, mobile, code)]);
        const ok = rs.filter((r) => r.statusCode === 200).length;
        expect(ok).toBeLessThanOrEqual(1);
        const at = (await db.pool.query<{ attempts: number }>("SELECT attempts FROM iam_otp_challenges WHERE mobile = $1", [mobile])).rows[0]!.attempts;
        expect(at).toBeLessThanOrEqual(5);
        expect(await count("SELECT COUNT(*) AS n FROM iam_sessions s JOIN iam_users u ON u.id = s.user_id WHERE u.mobile = $1", [mobile])).toBe(ok);
        expect(await count("SELECT COUNT(*) AS n FROM iam_otp_challenges WHERE mobile = $1 AND consumed_at IS NULL", [mobile])).toBe(0);
      }
    } finally { await a.close(); await b.close(); }
  });
  it("وقتی شمارنده به سقف رسیده، کد درست هم‌زمان با تلاش‌های دیگر هرگز موفق نمی‌شود", async () => {
    const a = open(), b = open(); const mobile = "09128880005";
    try {
      await req(a, mobile); const code = codeOf(mobile);
      await db.pool.query("UPDATE iam_otp_challenges SET attempts = 5 WHERE mobile = $1", [mobile]);
      const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => ver(i % 2 ? a : b, mobile, code)));
      expect(rs.some((r) => r.statusCode === 200)).toBe(false);
      expect(rs.some((r) => r.statusCode === 429)).toBe(true);
    } finally { await a.close(); await b.close(); }
  });
  it("۱۰ تأیید درست هم‌زمان از دو نمونه: دقیقاً یک نشست و یک کاربر", async () => {
    const a = open(), b = open(); const mobile = "09128880006";
    try {
      await req(a, mobile); const code = codeOf(mobile);
      const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => ver(i % 2 ? a : b, mobile, code)));
      expect(tally(rs)[200]).toBe(1);
      expect(await count("SELECT COUNT(*) AS n FROM iam_users WHERE mobile = $1", [mobile])).toBe(1);
      expect(await count("SELECT COUNT(*) AS n FROM iam_sessions s JOIN iam_users u ON u.id = s.user_id WHERE u.mobile = $1", [mobile])).toBe(1);
    } finally { await a.close(); await b.close(); }
  });
  it("کد منقضی با تلاش هم‌زمان پذیرفته نمی‌شود", async () => {
    const a = open(); const mobile = "09128880007";
    try {
      await req(a, mobile); const code = codeOf(mobile);
      await db.pool.query("UPDATE iam_otp_challenges SET expires_at = UTC_TIMESTAMP(6) - INTERVAL 1 SECOND WHERE mobile = $1", [mobile]);
      const rs = await Promise.all(Array.from({ length: 4 }, () => ver(a, mobile, code)));
      expect(rs.every((r) => r.statusCode === 400)).toBe(true);
    } finally { await a.close(); }
  });
});

describe("انتخاب صریح آداپتر پیامک", () => {
  it("sandbox معتبر است؛ real و ناشناخته راه‌اندازی را متوقف می‌کنند و جایگزین پنهان نمی‌شود", () => {
    expect(createSmsSender("sandbox").kind).toBe("sandbox");
    expect(() => createSmsSender("real")).toThrow(/real.*پیاده/);
    expect(() => createSmsSender("kavenegar")).toThrow(/ناشناخته/);
    expect(() => buildServer(db.url, { env: { APP_ENV: "test", SMS_ADAPTER: "real" } })).toThrow(/real/);
    expect(() => buildServer(db.url, { env: { APP_ENV: "test", SMS_ADAPTER: "oops" } })).toThrow(/ناشناخته/);
    expect(() => buildServer(db.url, { env: { APP_ENV: "production", AUTH_SECRET: SECRET, SMS_ADAPTER: "real", PAYMENT_ADAPTER: "real", DATABASE_URL: "mysql://u@db.example/x" } })).toThrow(/real/);
  });
  it("بدون تنظیم صریح، پیش‌فرض sandbox است و پیامک ثبت می‌شود؛ تزریق صریح در آزمون همچنان ممکن است", async () => {
    const app = buildServer(db.url, { env: { APP_ENV: "test", OTP_RESEND_SECONDS: "0" } });
    try { expect((await req(app, "09128880008")).statusCode).toBe(200); } finally { await app.close(); }
  });
});

describe("قید فروشگاه پلتفرم در پایگاه داده (NULL پذیرفته نمی‌شود)", () => {
  it("تغییر کمیسیون یا اشتراک «own» به NULL/مقدار دیگر رد می‌شود و ردیف دست‌نخورده می‌ماند", async () => {
    for (const set of ["commission_bp = NULL", "commission_bp = 5", "subscription_state = 'none'", "subscription_state = 'active'", "commission_bp = NULL, subscription_state = 'exempt'"])
      await expect(db.pool.query(`UPDATE sellers_sellers SET ${set} WHERE slug = 'own'`), set).rejects.toThrow();
    const r = (await db.pool.query<{ commission_bp: number; subscription_state: string }>("SELECT commission_bp, subscription_state FROM sellers_sellers WHERE slug = 'own'")).rows[0]!;
    expect(r).toEqual({ commission_bp: 0, subscription_state: "exempt" });
  });
  it("قید جدید در فرهنگ‌داده صریحاً IS NOT NULL دارد و قید قدیمی حذف شده است", async () => {
    const r = await db.pool.query<{ name: string; clause: string }>("SELECT constraint_name AS name, check_clause AS clause FROM information_schema.check_constraints WHERE constraint_schema = DATABASE() AND constraint_name LIKE 'chk_sellers_platform%'");
    expect(r.rows.map((x) => x.name)).toEqual(["chk_sellers_platform_terms_v2"]);
    expect(r.rows[0]!.clause.toLowerCase()).toContain("is not null");
  });
  it("فروشندهٔ عادی همچنان NULL (پیش‌فرض پلتفرم) و صفر اختصاصی را می‌پذیرد", async () => {
    await db.pool.query("UPDATE sellers_sellers SET commission_bp = NULL WHERE slug = 'arman'");
    await db.pool.query("UPDATE sellers_sellers SET commission_bp = 0 WHERE slug = 'arman'");
    await db.pool.query("UPDATE sellers_sellers SET commission_bp = 800 WHERE slug = 'arman'");
  });
});
