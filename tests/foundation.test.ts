import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { freshDb } from "./helpers.js";
import { down, status, up } from "../src/db/migrate.js";
import { loadConfig } from "../src/shared/config.js";

const DIR = join(import.meta.dirname, "../db/migrations");
let db: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => { db = await freshDb("foundation"); });
afterAll(async () => { await db.drop(); });

describe("مهاجرت‌ها (OPS-02)", () => {
  it("اعمال، تکرارِ بی‌اثر، بازگشت و اعمال دوباره", async () => {
    expect(await up(db.pool, DIR)).toEqual(["0001"]);
    expect(await up(db.pool, DIR)).toEqual([]); // idempotent
    expect((await status(db.pool, DIR))[0]?.state).toBe("applied");
    expect(await down(db.pool, DIR)).toBe("0001");
    const { rows } = await db.pool.query("SELECT count(*)::int n FROM pg_namespace WHERE nspname IN ('catalog','orders','finance')");
    expect(rows[0].n).toBe(0);
    expect(await up(db.pool, DIR)).toEqual(["0001"]);
  });
  it("فایل مهاجرتِ اعمال‌شده که تغییر کند رد می‌شود", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "mig-"));
    for (const f of readdirSync(DIR)) copyFileSync(join(DIR, f), join(tmp, f));
    writeFileSync(join(tmp, "0001_foundation.up.sql"), readFileSync(join(DIR, "0001_foundation.up.sql"), "utf8") + "\n-- tamper");
    await expect(up(db.pool, tmp)).rejects.toThrow(/تغییر کرده/);
    expect((await status(db.pool, tmp))[0]?.state).toBe("CHECKSUM_MISMATCH");
  });
});

describe("تنظیمات قابل پیکربندی", () => {
  it("مقدار تعیین‌نشده مانع آمادگی انتشار است؛ نمونه هم تأییدشده حساب نمی‌شود", async () => {
    const before = (await db.pool.query("SELECT key, problem FROM config.launch_blockers()")).rows;
    expect(before.find((r) => r.key === "brand.name")?.problem).toBe("missing");
    expect(before.find((r) => r.key === "platform.timezone")).toBeUndefined(); // تأییدشده
    await db.pool.query(`INSERT INTO config.setting_values(key,value,state,set_by) VALUES ('revenue.commission.default_bp','1000','sample','test')`);
    const after = (await db.pool.query("SELECT key, problem FROM config.launch_blockers()")).rows;
    expect(after.find((r) => r.key === "revenue.commission.default_bp")?.problem).toBe("sample");
  });
  it("تنظیمات و لاگ تغییرات فقط‌افزودنی‌اند", async () => {
    await expect(db.pool.query("UPDATE config.setting_values SET value='1'")).rejects.toThrow(/فقط‌افزودنی/);
    await db.pool.query(`INSERT INTO ops.audit_log(actor_type,action,entity) VALUES ('system','t','x')`);
    await expect(db.pool.query("DELETE FROM ops.audit_log")).rejects.toThrow(/فقط‌افزودنی/);
  });
  it("مقدار مؤثر آخرین نسخهٔ لازم‌الاجراست و نسخهٔ آینده اثر نمی‌گذارد", async () => {
    await db.pool.query(`INSERT INTO config.setting_values(key,value,state,set_by,effective_from) VALUES ('revenue.commission.default_bp','800','sample','test', clock_timestamp())`);
    await db.pool.query(`INSERT INTO config.setting_values(key,value,state,set_by,effective_from) VALUES ('revenue.commission.default_bp','700','sample','test', now() + interval '1 day')`);
    const r = await db.pool.query("SELECT value FROM config.effective_value('revenue.commission.default_bp')");
    expect(r.rows[0].value).toBe(800);
  });
});

describe("پیکربندی محیط (OPS-01)", () => {
  it("در production آداپتر sandbox و پایگاه محلی رد می‌شود", () => {
    expect(() => loadConfig({ APP_ENV: "production", PAYMENT_ADAPTER: "sandbox", SMS_ADAPTER: "x", DATABASE_URL: "postgres://h/db" } as never)).toThrow(/sandbox/);
    expect(() => loadConfig({ APP_ENV: "production", PAYMENT_ADAPTER: "real", SMS_ADAPTER: "real" } as never)).toThrow(/محلی/);
    expect(loadConfig({ APP_ENV: "development" } as never).PAYMENT_ADAPTER).toBe("sandbox");
  });
});
