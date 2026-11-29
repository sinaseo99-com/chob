/** ساخت embedded (EMBEDDED_API=1، webpack): همان اپ Fastify، یک‌بار در هر instance گرم. هم route هم دسترسی سروری (proxy/SSR) از همین استفاده می‌کنند. */
import { buildServer } from "../../../src/api/server";

type App = ReturnType<typeof buildServer>;
// نمونهٔ Fastify thenable است؛ داخل شیء نگه داشته می‌شود
const g = globalThis as unknown as { __khApp?: Promise<{ app: App }> };
function app() {
  g.__khApp ??= (async () => { const a = buildServer(undefined, { expiryIntervalMs: 0, poolMax: Number(process.env.DB_POOL_MAX ?? 3) }); await a.ready(); return { app: a }; })();
  return g.__khApp;
}
export const embeddedInject = async (o: { method: string; url: string; headers: Record<string, string>; payload?: Buffer }) => {
  const res = await (await app()).app.inject({ method: o.method as never, url: o.url, headers: o.headers, payload: o.payload });
  return { statusCode: res.statusCode, headers: res.headers as Record<string, unknown>, rawPayload: res.rawPayload };
};
