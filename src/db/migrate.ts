import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Pool } from "./pool.js";

export interface MigrationFile { version: string; name: string; up: string; down: string | null; checksum: string }

const LOCK_NAME = "homee_migrate"; // قفل نام‌دار: دو فرایند هم‌زمان مهاجرت اجرا نکنند

/** جداکنندهٔ دستورها در فایل SQL: خطی که فقط `--//` باشد (بدنهٔ trigger شامل ; است). */
export const splitStatements = (sql: string) => sql.split(/^--\/\/[ \t]*$/m).map((s) => s.trim()).filter((s) => s && !/^(--[^\n]*\n?)+$/.test(s));

export function loadMigrations(dir: string): MigrationFile[] {
  const files = readdirSync(dir).filter((f) => /^\d{4}_.+\.up\.sql$/.test(f)).sort();
  return files.map((f) => {
    const base = f.replace(/\.up\.sql$/, "");
    const [version, ...rest] = base.split("_");
    const up = readFileSync(join(dir, f), "utf8");
    let down: string | null = null;
    try { down = readFileSync(join(dir, `${base}.down.sql`), "utf8"); } catch { /* بدون بازگشت */ }
    return { version: version!, name: rest.join("_"), up, down, checksum: createHash("sha256").update(up).digest("hex") };
  });
}

const TABLE = "schema_migrations";
async function ensureTable(pool: Pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS ${TABLE} (
    version VARCHAR(10) NOT NULL PRIMARY KEY, name VARCHAR(200) NOT NULL, checksum CHAR(64) NOT NULL,
    state VARCHAR(10) NOT NULL DEFAULT 'running', applied_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

export async function status(pool: Pool, dir: string) {
  await ensureTable(pool);
  const { rows } = await pool.query<{ version: string; checksum: string; state: string }>(`SELECT version, checksum, state FROM ${TABLE} ORDER BY version`);
  const applied = new Map(rows.map((r) => [r.version, r]));
  return loadMigrations(dir).map((m) => {
    const a = applied.get(m.version);
    return { version: m.version, name: m.name, hasDown: m.down !== null,
      state: !a ? "pending" : a.state !== "applied" ? `INCOMPLETE(${a.state})` : a.checksum === m.checksum ? "applied" : "CHECKSUM_MISMATCH" };
  });
}

async function withLock<T>(pool: Pool, fn: () => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    const got = await c.query<{ g: bigint | null }>("SELECT GET_LOCK($1, 30) AS g", [LOCK_NAME]);
    if (Number(got.rows[0]?.g) !== 1) throw new Error("قفل مهاجرت گرفته نشد؛ فرایند دیگری در حال مهاجرت است");
    return await fn();
  } finally {
    await c.query("SELECT RELEASE_LOCK($1)", [LOCK_NAME]).catch(() => {});
    c.release();
  }
}

/**
 * اعمال مهاجرت‌های جاماندهٔ به‌ترتیب. تفاوت با PostgreSQL: DDL در MySQL/MariaDB تراکنشی نیست (commit ضمنی)؛
 * پس هر مهاجرت با وضعیت «running» ثبت و پس از پایان «applied» می‌شود. اگر وسط کار قطع شود، اجرای بعدی
 * متوقف می‌شود و باید `down` (idempotent: DROP … IF EXISTS) و سپس `up` اجرا شود.
 */
export async function up(pool: Pool, dir: string): Promise<string[]> {
  await ensureTable(pool);
  const done: string[] = [];
  await withLock(pool, async () => {
    const { rows } = await pool.query<{ version: string; checksum: string; state: string }>(`SELECT version, checksum, state FROM ${TABLE}`);
    const applied = new Map(rows.map((r) => [r.version, r]));
    for (const m of loadMigrations(dir)) {
      const have = applied.get(m.version);
      if (have) {
        if (have.state !== "applied") throw new Error(`مهاجرت ${m.version}_${m.name} ناتمام مانده (${have.state}): ابتدا down سپس up`);
        if (have.checksum !== m.checksum) throw new Error(`مهاجرت ${m.version}_${m.name} پس از اعمال تغییر کرده است`);
        continue;
      }
      await pool.query(`INSERT INTO ${TABLE}(version,name,checksum,state) VALUES ($1,$2,$3,'running')`, [m.version, m.name, m.checksum]);
      try {
        for (const stmt of splitStatements(m.up)) await pool.query(stmt);
        await pool.query(`UPDATE ${TABLE} SET state='applied' WHERE version=$1`, [m.version]);
        done.push(m.version);
      } catch (e) {
        await pool.query(`UPDATE ${TABLE} SET state='failed' WHERE version=$1`, [m.version]);
        throw new Error(`مهاجرت ${m.version}_${m.name} ناموفق: ${(e as Error).message}`);
      }
    }
  });
  return done;
}

/** بازگشت آخرین مهاجرت با فایل .down.sql (همهٔ دستورها idempotent). */
export async function down(pool: Pool, dir: string): Promise<string | null> {
  await ensureTable(pool);
  return withLock(pool, async () => {
    const { rows } = await pool.query<{ version: string }>(`SELECT version FROM ${TABLE} ORDER BY version DESC LIMIT 1`);
    const last = rows[0]?.version;
    if (!last) return null;
    const m = loadMigrations(dir).find((x) => x.version === last);
    if (!m?.down) throw new Error(`مهاجرت ${last} فایل بازگشت ندارد`);
    for (const stmt of splitStatements(m.down)) await pool.query(stmt);
    await pool.query(`DELETE FROM ${TABLE} WHERE version=$1`, [last]);
    return last;
  });
}
