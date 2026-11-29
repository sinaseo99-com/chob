import "server-only";
import { embeddedInject } from "@embedded-app";

/**
 * تنها راه دسترسی سروریِ برنامهٔ وب به API (proxy.ts، SSR کاتالوگ و ...).
 * - embedded (EMBEDDED_API=1): فراخوانی درون‌فرایندی همان Fastify؛ بدون شبکه، بدون حلقهٔ درخواست و بدون اعتماد به هدر Host.
 * - عادی: مقصد فقط از تنظیم سروری API_ORIGIN/API_PORT است (هرگز از Host یا ورودی کاربر). روی Vercel بدون این تنظیم، API «در دسترس نیست» است
 *   و به localhost پیش‌فرض داده نمی‌شود. کوکی فقط به همین API فرستاده می‌شود.
 */
export const apiConfigured = () => process.env.EMBEDDED_API === "1" || !!process.env.API_ORIGIN || !!process.env.API_PORT || process.env.VERCEL !== "1";
const origin = () => process.env.API_ORIGIN ?? `http://127.0.0.1:${process.env.API_PORT ?? "4000"}`;
export interface ApiRes { status: number; json: <T = unknown>() => Promise<T>; headers: Headers }

export async function apiFetch(path: string, o: { cookie?: string | null; method?: string; timeoutMs?: number } = {}): Promise<ApiRes> {
  if (!path.startsWith("/api/")) throw new Error("bad_api_path");
  if (process.env.EMBEDDED_API === "1") {
    if (!embeddedInject) throw new Error("embedded_unavailable");
    const r = await embeddedInject({ method: o.method ?? "GET", url: path, headers: o.cookie ? { cookie: o.cookie } : {} });
    const h = new Headers(); for (const [k, v] of Object.entries(r.headers)) if (v !== undefined) h.set(k, Array.isArray(v) ? v.join(", ") : String(v));
    return { status: r.statusCode, headers: h, json: async <T,>() => JSON.parse(r.rawPayload.toString("utf8")) as T };
  }
  if (!apiConfigured()) throw new Error("api_not_configured");
  const r = await fetch(origin() + path, { method: o.method ?? "GET", headers: o.cookie ? { cookie: o.cookie } : {}, cache: "no-store", signal: AbortSignal.timeout(o.timeoutMs ?? 4000) });
  return { status: r.status, headers: r.headers, json: <T,>() => r.json() as Promise<T> };
}
