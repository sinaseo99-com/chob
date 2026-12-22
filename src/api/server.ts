import { processOverdueRemaining } from "../orders/remaining.js";
import { renewDue } from "../platform/subscriptions.js";
import Fastify from "fastify";
import { randomBytes, randomUUID } from "node:crypto";
import { loadConfig, isDevLike, type AppConfig } from "../shared/config.js";
import { createPool } from "../db/pool.js";
import { registerApi } from "../iam/routes.js";
import { expireStaleOrders } from "../orders/service.js";
import { publishDue } from "../content/service.js";
import { reconcileOpenPayments } from "../payments/service.js";
import { platformDefaults } from "../sellers/terms.js";
import { timingSafeEqual } from "node:crypto";
import { createSmsSender, type SmsSender } from "../iam/sms.js";

export interface ServerOptions { env?: Record<string, string>; sms?: SmsSender; /** فاصلهٔ job انقضای رزرو (ms)؛ ۰ = خاموش. پیش‌فرض: ۶۰ ثانیه، و در محیط test خاموش. */ expiryIntervalMs?: number; /** حداکثر اتصال استخر (serverless: کم) */ poolMax?: number }

export function buildServer(databaseUrl?: string, opts: ServerOptions = {}) {
  const cfg: AppConfig = loadConfig({ ...process.env, ...(databaseUrl ? { DATABASE_URL: databaseUrl } : {}), ...(opts.env ?? {}) });
  // کلید نشست: در dev/test بدون AUTH_SECRET یک کلید موقت هر فرایند ساخته می‌شود (نشست‌ها با راه‌اندازی دوباره باطل می‌شوند)
  const secret = cfg.AUTH_SECRET ?? (isDevLike(cfg) ? randomBytes(32).toString("hex") : "");
  // آداپتر پیامک پیش از ساخت اتصال‌ها انتخاب می‌شود تا خطا راه‌اندازی را بدون نشت منبع متوقف کند
  const sms = opts.sms ?? createSmsSender(cfg.SMS_ADAPTER);
  const pool = createPool(cfg.DATABASE_URL, opts.poolMax ?? 10);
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
    // محصول نمونه که منتشر شده باشد (دادهٔ واقعی نیست) هم مانع انتشار است
    const sample = Number((await pool.query<{ n: bigint }>("SELECT COUNT(*) AS n FROM catalog_products WHERE is_sample = 1 AND status = 'published'")).rows[0]!.n);
    const defs = await platformDefaults(pool);
    const blockers = [...rows.map((r) => ({ key: r.setting_key, problem: r.problem })), ...defs.basisProblems.map((k) => ({ key: k, problem: "invalid" })), ...(sample ? [{ key: "catalog.sample_products", problem: "sample" }] : [])];
    return { ready: blockers.length === 0, blockers };
  });
  // job انقضا برای اجرای زمان‌بندی‌شده بیرونی (Vercel Cron/cron سیستم)؛ بدون CRON_SECRET وجود ندارد (۴۰۴).
  // هر فراخوانی batch محدود و idempotent است؛ اجرای هم‌زمان چند نمونه با قفل ردیف در expireStaleOrders ایمن است.
  const cronSecret = opts.env?.CRON_SECRET ?? process.env.CRON_SECRET ?? "";
  const cronHandler = async (req: { headers: Record<string, unknown> }, reply: { code: (n: number) => { send: (b: unknown) => unknown } }) => {
    const got = Buffer.from(String(req.headers.authorization ?? "")), want = Buffer.from(`Bearer ${cronSecret}`);
    if (!cronSecret) return reply.code(404).send({ error: { code: "not_found", message: "پیدا نشد." } });
    if (got.length !== want.length || !timingSafeEqual(got, want)) return reply.code(401).send({ error: { code: "unauthenticated", message: "مجاز نیست." } });
    // ابتدا پرداخت‌های باز تطبیق داده می‌شوند (تا سفارشِ در حال پرداخت اشتباهاً منقضی نشود) و سپس رزروهای سررسیدشده
    const payments = await reconcileOpenPayments(pool, cfg, { limit: 100 }).catch(() => ({ error: true }));
    const content = await publishDue(pool).catch(() => ({ error: true }));
    const remaining = await processOverdueRemaining(pool).catch(() => ({ error: true }));
    const subscriptions = await renewDue(pool).catch(() => ({ error: true })); // sandbox: بدون هیچ پرداخت واقعی
    return { ok: true, payments, content, remaining, subscriptions, ...(await expireStaleOrders(pool, { limit: 200 })) };
  };
  app.get("/api/internal/jobs/expire-orders", cronHandler as never);
  registerApi(app, { pool, cfg, secret, sms });
  const every = opts.expiryIntervalMs ?? (cfg.APP_ENV === "test" ? 0 : 60_000);
  let timer: NodeJS.Timeout | undefined;
  if (every > 0) { timer = setInterval(() => { reconcileOpenPayments(pool, cfg).then(() => expireStaleOrders(pool)).then(() => publishDue(pool)).then(() => processOverdueRemaining(pool)).then(() => renewDue(pool)).catch((e) => app.log.error({ err: e }, "order expiry failed")); }, every); timer.unref(); }
  app.addHook("onClose", async () => { if (timer) clearInterval(timer); await pool.end(); });
  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cfg = loadConfig();
  await buildServer().listen({ port: cfg.API_PORT, host: "127.0.0.1" });
}
