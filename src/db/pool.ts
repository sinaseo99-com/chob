import pg from "pg";

// bigint پایگاه داده (int8) به‌صورت BigInt خوانده می‌شود تا پول هرگز به عدد شناور تبدیل نشود.
pg.types.setTypeParser(20, (v) => BigInt(v));

export const createPool = (connectionString: string, max = 20) => new pg.Pool({ connectionString, max });
export type Pool = pg.Pool;
export type Client = pg.PoolClient;

export async function tx<T>(pool: Pool, fn: (c: Client) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
