import Fastify from "fastify";
import { randomBytes, randomUUID } from "node:crypto";
import { loadConfig, isDevLike, type AppConfig } from "../shared/config.js";
import { createPool } from "../db/pool.js";
import { registerApi } from "../iam/routes.js";
import { SandboxSms, type SmsSender } from "../iam/sms.js";

export interface ServerOptions { env?: Record<string, string>; sms?: SmsSender }

export function buildServer(databaseUrl?: string, opts: ServerOptions = {}) {
  const cfg: AppConfig = loadConfig({ ...process.env, ...(databaseUrl ? { DATABASE_URL: databaseUrl } : {}), ...(opts.env ?? {}) });
  // کلید نشست: در dev/test بدون AUTH_SECRET یک کلید موقت هر فرایند ساخته می‌شود (نشست‌ها با راه‌اندازی دوباره باطل می‌شوند)
  const secret = cfg.AUTH_SECRET ?? (isDevLike(cfg) ? randomBytes(32).toString("hex") : "");
  const pool = createPool(cfg.DATABASE_URL, 10);
  const app = Fastify({
    logger: cfg.APP_ENV === "test" ? false : { redact: ["req.headers.cookie", "req.headers.authorization"] },
    genReqId: () => randomUUID(), trustProxy: cfg.TRUST_PROXY === "1", bodyLimit: 64 * 1024,
  });

  app.get("/health", async () => ({ ok: true, env: cfg.APP_ENV }));
  app.get("/health/db", async (_req, reply) => {
    try { await pool.query("SELECT 1"); return { ok: true }; } catch { return reply.code(503).send({ ok: false }); }
  });
  // آمادگی انتشار: تنظیم‌های تعیین‌نشده/نمونه مانع‌اند
  app.get("/ops/launch-readiness", async () => {
    const { rows } = await pool.query<{ setting_key: string; problem: string }>("SELECT setting_key, problem FROM config_launch_blockers ORDER BY setting_key");
    return { ready: rows.length === 0, blockers: rows.map((r) => ({ key: r.setting_key, problem: r.problem })) };
  });
  registerApi(app, { pool, cfg, secret, sms: opts.sms ?? new SandboxSms() });
  app.addHook("onClose", async () => { await pool.end(); });
  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cfg = loadConfig();
  await buildServer().listen({ port: cfg.API_PORT, host: "127.0.0.1" });
}
