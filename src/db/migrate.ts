import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Pool } from "./pool.js";

export interface MigrationFile { version: string; name: string; up: string; down: string | null; checksum: string }

const LOCK_KEY = 727_001; // قفل مشورتی: دو فرایند هم‌زمان مهاجرت اجرا نکنند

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

async function ensureTable(pool: Pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
    version text PRIMARY KEY, name text NOT NULL, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
}

export async function status(pool: Pool, dir: string) {
  await ensureTable(pool);
  const { rows } = await pool.query<{ version: string; checksum: string }>("SELECT version, checksum FROM public.schema_migrations ORDER BY version");
  const applied = new Map(rows.map((r) => [r.version, r.checksum]));
  return loadMigrations(dir).map((m) => ({
    version: m.version, name: m.name, hasDown: m.down !== null,
    state: !applied.has(m.version) ? "pending" : applied.get(m.version) === m.checksum ? "applied" : "CHECKSUM_MISMATCH",
  }));
}

/** اعمال مهاجرت‌های جاماندهٔ ‌به‌ترتیب؛ هر مهاجرت در یک تراکنش. فایل اعمال‌شدهٔ تغییرکرده رد می‌شود. */
export async function up(pool: Pool, dir: string): Promise<string[]> {
  await ensureTable(pool);
  const c = await pool.connect();
  const done: string[] = [];
  try {
    await c.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    const { rows } = await c.query<{ version: string; checksum: string }>("SELECT version, checksum FROM public.schema_migrations");
    const applied = new Map(rows.map((r) => [r.version, r.checksum]));
    for (const m of loadMigrations(dir)) {
      const have = applied.get(m.version);
      if (have) {
        if (have !== m.checksum) throw new Error(`مهاجرت ${m.version}_${m.name} پس از اعمال تغییر کرده است`);
        continue;
      }
      await c.query("BEGIN");
      try {
        await c.query(m.up);
        await c.query("INSERT INTO public.schema_migrations(version,name,checksum) VALUES ($1,$2,$3)", [m.version, m.name, m.checksum]);
        await c.query("COMMIT");
        done.push(m.version);
      } catch (e) { await c.query("ROLLBACK"); throw new Error(`مهاجرت ${m.version}_${m.name} ناموفق: ${(e as Error).message}`); }
    }
  } finally {
    await c.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
    c.release();
  }
  return done;
}

/** بازگشت آخرین مهاجرت اعمال‌شده با فایل .down.sql مربوط به آن. */
export async function down(pool: Pool, dir: string): Promise<string | null> {
  await ensureTable(pool);
  const c = await pool.connect();
  try {
    await c.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    const { rows } = await c.query<{ version: string }>("SELECT version FROM public.schema_migrations ORDER BY version DESC LIMIT 1");
    const last = rows[0]?.version;
    if (!last) return null;
    const m = loadMigrations(dir).find((x) => x.version === last);
    if (!m?.down) throw new Error(`مهاجرت ${last} فایل بازگشت ندارد`);
    await c.query("BEGIN");
    try {
      await c.query(m.down);
      await c.query("DELETE FROM public.schema_migrations WHERE version=$1", [last]);
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK"); throw e; }
    return last;
  } finally {
    await c.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
    c.release();
  }
}
