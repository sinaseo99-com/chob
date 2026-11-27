import Fastify from "fastify";
import { randomUUID } from "node:crypto";
import { loadConfig } from "../shared/config.js";
import { createPool } from "../db/pool.js";

export function buildServer(databaseUrl = loadConfig().DATABASE_URL) {
  const cfg = loadConfig();
  const pool = createPool(databaseUrl, 5);
  const app = Fastify({ logger: cfg.APP_ENV !== "test", genReqId: () => randomUUID() });

  app.get("/health", async () => ({ ok: true, env: cfg.APP_ENV }));
  app.get("/health/db", async (_req, reply) => {
    try { await pool.query("SELECT 1"); return { ok: true }; } catch { return reply.code(503).send({ ok: false }); }
  });
  // آمادگی انتشار: تنظیم‌های تعیین‌نشده/نمونه مانع‌اند (در بسته ۰ بدیهی است که مسدود است)
  app.get("/ops/launch-readiness", async () => {
    const { rows } = await pool.query<{ setting_key: string; problem: string }>("SELECT setting_key, problem FROM config_launch_blockers ORDER BY setting_key");
    return { ready: rows.length === 0, blockers: rows.map((r) => ({ key: r.setting_key, problem: r.problem })) };
  });
  app.addHook("onClose", async () => { await pool.end(); });
  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cfg = loadConfig();
  await buildServer().listen({ port: cfg.API_PORT, host: "127.0.0.1" });
}
