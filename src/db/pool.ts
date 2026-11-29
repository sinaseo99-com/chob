/**
 * لایهٔ دسترسی به MariaDB/MySQL (ADR-015). رابط عمداً شبیه pg است تا منطق دامنه ساده بماند:
 * query(sql, params) با جای‌نگهدار $1..$n (قابل تکرار)، خروجی {rows, rowCount}.
 * - BIGINT/DECIMALِ صحیح همیشه BigInt برمی‌گردد (پول هرگز شناور نمی‌شود)؛ INT عدد معمولی است.
 * - پارامتر bigint به‌صورت لفظ عددی در SQL می‌رود (نه رشته) تا مقایسه/جمع دقیق بماند.
 * - نشست: UTC، READ COMMITTED، حالت strict.
 */
import mysql from "mysql2/promise";

export interface Result<T> { rows: T[]; rowCount: number }
export interface Queryable { query<T = any>(sql: string, params?: unknown[]): Promise<Result<T>> }
export interface Client extends Queryable { release(): void }
export interface Pool extends Queryable { connect(): Promise<Client>; end(): Promise<void> }

const SESSION_INIT = [
  "SET time_zone = '+00:00'",
  "SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED",
  "SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'",
  "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci",
];

function lit(v: unknown): unknown {
  if (typeof v === "bigint") return { toSqlString: () => v.toString() };
  if (typeof v === "boolean") return v ? 1 : 0;
  return v;
}
/** $1..$n → ? (با تکرار پارامتر در صورت استفادهٔ چندباره) */
export function toPositional(sql: string, params: unknown[] = []): { sql: string; params: unknown[] } {
  if (!/\$\d/.test(sql)) return { sql, params: params.map(lit) };
  const out: unknown[] = [];
  const text = sql.replace(/\$(\d+)/g, (_m, n: string) => { out.push(lit(params[Number(n) - 1])); return "?"; });
  return { sql: text, params: out };
}

async function run<T>(q: { query: (sql: string, p?: unknown[]) => Promise<any> }, sql: string, params?: unknown[]): Promise<Result<T>> {
  const p = toPositional(sql, params);
  const [res] = await q.query(p.sql, p.params);
  if (Array.isArray(res)) return { rows: res as T[], rowCount: res.length };
  return { rows: [], rowCount: (res as { affectedRows?: number }).affectedRows ?? 0 };
}

export function createPool(url: string, max = 20): Pool {
  const raw = mysql.createPool({
    uri: url, connectionLimit: max, timezone: "Z", charset: "utf8mb4_unicode_ci", enableKeepAlive: true, multipleStatements: false,
    // بی‌سرور: اتصال‌های بیکار زود بسته شوند و اتصال کند سریع خطا بدهد؛ TLS فقط با DB_SSL=1 و بررسی گواهی به‌طور پیش‌فرض روشن (DB_SSL_INSECURE=1 فقط برای آزمایش)
    connectTimeout: 8000, maxIdle: Math.min(max, 2), idleTimeout: 20000, queueLimit: 200,
    ...(process.env.DB_SSL === "1" ? { ssl: { rejectUnauthorized: process.env.DB_SSL_INSECURE !== "1", minVersion: "TLSv1.2" as const } } : {}),
    typeCast(field, next) {
      if (field.type === "LONGLONG") { const s = field.string(); return s === null ? null : BigInt(s); }
      if (field.type === "NEWDECIMAL") { const s = field.string(); return s === null ? null : /^-?\d+$/.test(s) ? BigInt(s) : s; }
      if (field.type === "TINY" && field.length === 1) { const s = field.string(); return s === null ? null : s !== "0"; }
      return next();
    },
  });
  raw.pool.on("connection", (conn) => { for (const s of SESSION_INIT) conn.query(s); });
  return {
    query: (sql, params) => run(raw, sql, params),
    async connect() {
      const c = await raw.getConnection();
      return { query: (sql, params) => run(c, sql, params), release: () => c.release() };
    },
    end: () => raw.end(),
  };
}

/** خطاهای قابل تکرار تراکنش: بن‌بست (1213) و انتظار قفل (1205). */
export const isRetryable = (e: unknown) => { const n = (e as { errno?: number })?.errno; return n === 1213 || n === 1205; };
export const isDuplicateKey = (e: unknown) => (e as { errno?: number })?.errno === 1062;
export const dbMessage = (e: unknown) => (e as { sqlMessage?: string })?.sqlMessage ?? (e as Error)?.message ?? "";

/** JSON در MySQL شیء و در MariaDB رشته برمی‌گردد؛ یکسان‌سازی. */
export const parseJson = <T = unknown>(v: unknown): T => (typeof v === "string" ? (JSON.parse(v) as T) : (v as T));

export async function tx<T>(pool: Pool, fn: (c: Client) => Promise<T>, retries = 4): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const c = await pool.connect();
    try {
      await c.query("START TRANSACTION");
      const r = await fn(c);
      await c.query("COMMIT");
      return r;
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      if (isRetryable(e) && attempt < retries) { await new Promise((r) => setTimeout(r, 5 + Math.random() * 25 * (attempt + 1))); continue; }
      throw e;
    } finally { c.release(); }
  }
}
