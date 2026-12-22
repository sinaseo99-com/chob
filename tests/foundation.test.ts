import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { freshDb } from "./helpers.js";
import { parseJson } from "../src/db/pool.js";
import { down, status, up } from "../src/db/migrate.js";
import { loadConfig } from "../src/shared/config.js";

const DIR = join(import.meta.dirname, "../db/migrations");
let db: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => { db = await freshDb("foundation"); });
afterAll(async () => { await db.drop(); });

describe("مهاجرت‌ها (OPS-02)", () => {
  it("اعمال، تکرارِ بی‌اثر، بازگشت و اعمال دوباره", async () => {
    expect(await up(db.pool, DIR)).toEqual(["0001", "0002", "0003", "0004", "0005", "0006", "0007", "0008", "0009", "0010", "0011", "0012", "0013", "0014", "0015", "0016", "0017", "0018", "0019", "0020", "0021", "0022", "0023", "0024", "0025", "0026", "0027"]);
    expect(await up(db.pool, DIR)).toEqual([]); // idempotent
    expect((await status(db.pool, DIR))[0]?.state).toBe("applied");
    expect(await down(db.pool, DIR)).toBe("0027"); expect(await down(db.pool, DIR)).toBe("0026"); expect(await down(db.pool, DIR)).toBe("0025"); // بازگشت
    expect(await down(db.pool, DIR)).toBe("0024"); expect(await down(db.pool, DIR)).toBe("0023"); expect(await down(db.pool, DIR)).toBe("0022");
    expect(await down(db.pool, DIR)).toBe("0021");
    expect(await down(db.pool, DIR)).toBe("0020");
    expect(await down(db.pool, DIR)).toBe("0019");
    expect(await down(db.pool, DIR)).toBe("0018");
    expect(await down(db.pool, DIR)).toBe("0017");
    expect(await down(db.pool, DIR)).toBe("0016");
    expect(await down(db.pool, DIR)).toBe("0015");
    expect(await down(db.pool, DIR)).toBe("0014");
    expect(await down(db.pool, DIR)).toBe("0013");
    expect(await down(db.pool, DIR)).toBe("0012");
    expect(await down(db.pool, DIR)).toBe("0011");
    expect(await down(db.pool, DIR)).toBe("0010");
    expect(await down(db.pool, DIR)).toBe("0009");
    expect(await down(db.pool, DIR)).toBe("0008");
    expect(await down(db.pool, DIR)).toBe("0007");
    expect(await down(db.pool, DIR)).toBe("0006");
    expect(await down(db.pool, DIR)).toBe("0005");
    expect(await down(db.pool, DIR)).toBe("0004");
    expect(await down(db.pool, DIR)).toBe("0003");
    expect(await down(db.pool, DIR)).toBe("0002");
    expect(await down(db.pool, DIR)).toBe("0001");
    const { rows } = await db.pool.query("SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name LIKE 'config\\_%'");
    expect(rows[0].n).toBe(0n); // جدول‌های config حذف شده‌اند
    expect(await up(db.pool, DIR)).toEqual(["0001", "0002", "0003", "0004", "0005", "0006", "0007", "0008", "0009", "0010", "0011", "0012", "0013", "0014", "0015", "0016", "0017", "0018", "0019", "0020", "0021", "0022", "0023", "0024", "0025", "0026", "0027"]);
  });
  it("بازگشت 0017 با دادهٔ فارسی: محتوا حفظ می‌شود، نامک غیر ASCII به x-<شناسه> می‌رود و اعمال دوباره بی‌خطاست", async () => {
    const id = "11111111-2222-3333-4444-555555555555";
    await db.pool.query("INSERT INTO content_articles(id, slug, title, body, created_by) VALUES ($1,$2,$3,$4,$1)", [id, "مبل-راحتی", "عنوان", ""]);
    await db.pool.query("INSERT INTO seo_redirects(id, from_path, to_path, created_by) VALUES ($1,$2,$3,$1)", [id, "/blog/مبل-راحتی", "/blog/x"]);
    expect(await down(db.pool, DIR)).toBe("0027"); expect(await down(db.pool, DIR)).toBe("0026"); expect(await down(db.pool, DIR)).toBe("0025"); expect(await down(db.pool, DIR)).toBe("0024"); expect(await down(db.pool, DIR)).toBe("0023"); expect(await down(db.pool, DIR)).toBe("0022"); expect(await down(db.pool, DIR)).toBe("0021"); expect(await down(db.pool, DIR)).toBe("0020"); expect(await down(db.pool, DIR)).toBe("0019"); expect(await down(db.pool, DIR)).toBe("0018"); expect(await down(db.pool, DIR)).toBe("0017");
    expect((await db.pool.query("SELECT slug, title FROM content_articles WHERE id = $1", [id])).rows[0]).toMatchObject({ slug: "x-11111111", title: "عنوان" });
    expect(Number((await db.pool.query("SELECT COUNT(*) n FROM seo_redirects"))[ "rows" ][0].n)).toBe(0);
    expect(await up(db.pool, DIR)).toEqual(["0017", "0018", "0019", "0020", "0021", "0022", "0023", "0024", "0025", "0026", "0027"]);
    await db.pool.query("DELETE FROM content_articles WHERE id = $1", [id]);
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
    const before = (await db.pool.query("SELECT setting_key AS `key`, problem FROM config_launch_blockers")).rows;
    expect(before.find((r) => r.key === "brand.name")?.problem).toBe("missing");
    expect(before.find((r) => r.key === "platform.timezone")).toBeUndefined(); // تأییدشده
    await db.pool.query(`INSERT INTO config_setting_values(id,setting_key,value,state,set_by) VALUES (UUID(),'revenue.commission.default_bp','1000','sample','test')`);
    const after = (await db.pool.query("SELECT setting_key AS `key`, problem FROM config_launch_blockers")).rows;
    expect(after.find((r) => r.key === "revenue.commission.default_bp")?.problem).toBe("sample");
  });
  it("تنظیمات و لاگ تغییرات فقط‌افزودنی‌اند", async () => {
    await expect(db.pool.query("UPDATE config_setting_values SET value='1'")).rejects.toThrow(/فقط‌افزودنی/);
    await db.pool.query(`INSERT INTO ops_audit_log(actor_type,action,entity) VALUES ('system','t','x')`);
    await expect(db.pool.query("DELETE FROM ops_audit_log")).rejects.toThrow(/فقط‌افزودنی/);
  });
  it("مقدار مؤثر آخرین نسخهٔ لازم‌الاجراست و نسخهٔ آینده اثر نمی‌گذارد", async () => {
    await db.pool.query(`INSERT INTO config_setting_values(id,setting_key,value,state,set_by,effective_from) VALUES (UUID(),'revenue.commission.default_bp','800','sample','test', NOW(6))`);
    await db.pool.query(`INSERT INTO config_setting_values(id,setting_key,value,state,set_by,effective_from) VALUES (UUID(),'revenue.commission.default_bp','700','sample','test', NOW(6) + INTERVAL 1 DAY)`);
    const r = await db.pool.query("SELECT value FROM config_effective_values WHERE setting_key='revenue.commission.default_bp' AND scope_type='platform'");
    expect(parseJson(r.rows[0].value)).toBe(800);
  });
});

describe("پیکربندی محیط (OPS-01)", () => {
  it("در production آداپتر sandbox و پایگاه محلی رد می‌شود", () => {
    expect(() => loadConfig({ APP_ENV: "production", AUTH_SECRET: "k".repeat(40), PAYMENT_ADAPTER: "sandbox", SMS_ADAPTER: "x", DATABASE_URL: "mysql://h/db" } as never)).toThrow(/sandbox/);
    expect(() => loadConfig({ APP_ENV: "production", AUTH_SECRET: "k".repeat(40), PAYMENT_ADAPTER: "real", SMS_ADAPTER: "real" } as never)).toThrow(/محلی/);
    expect(loadConfig({ APP_ENV: "development" } as never).PAYMENT_ADAPTER).toBe("sandbox");
  });
});
