import pg from "pg";
import { createPool, type Pool } from "../src/db/pool.js";

const ADMIN = process.env.ADMIN_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/postgres";
const base = new URL(process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/homee_test");

/** یک پایگاه داده تازه و تهی برای هر مجموعه آزمون می‌سازد. */
export async function freshDb(name: string): Promise<{ pool: Pool; url: string; drop: () => Promise<void> }> {
  const dbName = `homee_t_${name}`.replace(/[^a-z0-9_]/g, "_");
  const admin = new pg.Client({ connectionString: ADMIN });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${dbName}`);
  await admin.end();
  const u = new URL(base); u.pathname = `/${dbName}`;
  const pool = createPool(u.toString(), 30);
  return {
    pool, url: u.toString(),
    drop: async () => {
      await pool.end();
      const a = new pg.Client({ connectionString: ADMIN }); await a.connect();
      await a.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`); await a.end();
    },
  };
}
