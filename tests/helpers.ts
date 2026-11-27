import { createPool, type Pool } from "../src/db/pool.js";

/** سرور مدیر (MariaDB یا MySQL): با ADMIN_DATABASE_URL عوض می‌شود. پیش‌فرض MariaDB محلی. */
export const ADMIN = process.env.ADMIN_DATABASE_URL ?? "mysql://root@127.0.0.1:33061/";

/** یک پایگاه داده تازه و تهی برای هر مجموعه آزمون می‌سازد. */
export async function freshDb(name: string): Promise<{ pool: Pool; url: string; drop: () => Promise<void> }> {
  const dbName = `homee_t_${name}`.replace(/[^a-z0-9_]/g, "_");
  const admin = createPool(ADMIN, 2);
  await admin.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
  await admin.query(`CREATE DATABASE \`${dbName}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.end();
  const u = new URL(ADMIN); u.pathname = `/${dbName}`;
  const pool = createPool(u.toString(), 30);
  return {
    pool, url: u.toString(),
    drop: async () => {
      await pool.end();
      const a = createPool(ADMIN, 2); await a.query(`DROP DATABASE IF EXISTS \`${dbName}\``); await a.end();
    },
  };
}
