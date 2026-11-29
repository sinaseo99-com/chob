/**
 * ورودی API هم‌مبدأ روی Vercel Functions (فقط وقتی EMBEDDED_API=1؛ next.config مسیر /api/* را به اینجا بازنویسی می‌کند).
 * همان اپ Fastify با app.inject اجرا می‌شود؛ بدون نیاز به سرور جداگانه. نمونهٔ اپ برای هر instance گرم یک‌بار ساخته می‌شود.
 * اتصال پایگاه‌داده: DATABASE_URL (MySQL/MariaDB بیرونی) و حداکثر اتصال کم (DB_POOL_MAX، پیش‌فرض ۳) برای محیط serverless.
 */
import { buildServer } from "../../../../../src/api/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// نمونهٔ Fastify thenable است؛ برای جلوگیری از resolve ناخواسته داخل شیء نگه داشته می‌شود
type Holder = { app: ReturnType<typeof buildServer> };
const g = globalThis as unknown as { __khApp?: Promise<Holder> };
function app(): Promise<Holder> {
  g.__khApp ??= (async () => { const a = buildServer(undefined, { expiryIntervalMs: 0, poolMax: Number(process.env.DB_POOL_MAX ?? 3) }); await a.ready(); return { app: a }; })();
  return g.__khApp;
}

async function handle(req: Request): Promise<Response> {
  if (process.env.EMBEDDED_API !== "1") return Response.json({ error: { code: "not_found", message: "پیدا نشد." } }, { status: 404 });
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/embedded-api/, "/api") + url.search;
  const headers: Record<string, string> = {};
  req.headers.forEach((v, k) => { headers[k] = v; });
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.from(await req.arrayBuffer());
  let res;
  try { res = await (await app()).app.inject({ method: req.method as never, url: path, headers, payload: body }); }
  catch { return Response.json({ error: { code: "api_unavailable", message: "سرویس در دسترس نیست." } }, { status: 503 }); }
  const out = new Headers();
  for (const [k, v] of Object.entries(res.headers)) {
    if (v === undefined || k === "content-length" || k === "transfer-encoding" || k === "connection") continue;
    if (Array.isArray(v)) v.forEach((x) => out.append(k, x)); else out.set(k, String(v));
  }
  return new Response(res.rawPayload.length ? new Uint8Array(res.rawPayload) : null, { status: res.statusCode, headers: out });
}
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE, handle as HEAD, handle as OPTIONS };
