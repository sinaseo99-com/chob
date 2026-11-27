import { afterAll, beforeAll, expect, it } from "vitest";
import { join } from "node:path";
import { freshDb } from "./helpers.js";
import { up } from "../src/db/migrate.js";
import { buildServer } from "../src/api/server.js";

let db: Awaited<ReturnType<typeof freshDb>>;
let app: ReturnType<typeof buildServer>;
beforeAll(async () => {
  db = await freshDb("api");
  await up(db.pool, join(import.meta.dirname, "../db/migrations"));
  process.env.APP_ENV = "test";
  app = buildServer(db.url);
});
afterAll(async () => { await app.close(); await db.drop(); });

it("سلامت و اتصال پایگاه داده", async () => {
  expect((await app.inject("/health")).json().ok).toBe(true);
  expect((await app.inject("/health/db")).json().ok).toBe(true);
});
it("آمادگی انتشار در بسته ۰ مسدود است و علت را می‌گوید", async () => {
  const r = (await app.inject("/ops/launch-readiness")).json();
  expect(r.ready).toBe(false);
  expect(r.blockers.map((b: { key: string }) => b.key)).toContain("brand.name");
});
