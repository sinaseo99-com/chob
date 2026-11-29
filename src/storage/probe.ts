/** آزمون‌های جداگانهٔ ذخیره‌ساز برای هر ناحیه (public/private): پیکربندی، اتصال و خواندن/نوشتن واقعی، هرکدام وضعیت مستقل.
 *  Blob عمومی «فضای خصوصی» نیست: برای private همیشه unsupported. هیچ مقدار محرمانه‌ای در خروجی نمی‌آید. */
import { randomBytes, randomUUID } from "node:crypto";
import type { Area, ObjectStore } from "./adapter.js";

export type StepState = "ok" | "failed" | "not_run" | "unsupported";
export type Step = { state: StepState; detail: string };
export type AreaReport = { area: Area; adapter: string; durable: boolean; configured: Step; connection: Step; readWrite: Step; testedAt: string | null };

const last = new Map<string, AreaReport>();
const errInfo = (e: unknown) => { const x = e as { code?: string; name?: string; status?: number; message?: string }; return x?.code ?? x?.name ?? (x?.status ? "http_" + x.status : "error"); };
const isMissing = (e: unknown) => { const x = e as { code?: string; name?: string; status?: number }; return x?.status === 404 || x?.code === "not_found" || x?.code === "ENOENT" || x?.name === "BlobNotFoundError"; };

export function configuredStep(store: ObjectStore, area: Area): Step {
  if (store.kind === "none") return { state: "unsupported", detail: "هیچ آداپتر ذخیره‌سازی تنظیم نشده است." };
  if (store.kind === "vercel-blob" && area === "private") return { state: "unsupported", detail: "Vercel Blob عمومی است و فضای خصوصی نیست؛ مدارک روی آن ذخیره نمی‌شوند." };
  return { state: "ok", detail: `آداپتر ${store.kind}${store.durable ? " (پایدار)" : " (موقت؛ برای تولید پایدار نیست)"}` };
}
export async function testArea(store: ObjectStore, area: Area, run: boolean): Promise<AreaReport> {
  const configured = configuredStep(store, area);
  const rep: AreaReport = { area, adapter: store.kind, durable: store.durable, configured, connection: { state: "not_run", detail: "آزموده نشده است." }, readWrite: { state: "not_run", detail: "آزموده نشده است." }, testedAt: null };
  if (configured.state !== "ok") { rep.connection = { state: "unsupported", detail: "بدون آداپتر معتبر آزمونی ممکن نیست." }; rep.readWrite = { ...rep.connection }; return rep; }
  if (!run) return last.get(`${store.kind}:${area}`) ?? rep;
  rep.testedAt = new Date().toISOString();
  try { await store.get(area, "healthcheck-" + randomUUID()); rep.connection = { state: "ok", detail: "ذخیره‌ساز پاسخ داد." }; }
  catch (e) { rep.connection = isMissing(e) ? { state: "ok", detail: "ذخیره‌ساز پاسخ داد (کلید آزمایشی وجود ندارد؛ انتظار می‌رفت)." } : { state: "failed", detail: "اتصال ناموفق: " + errInfo(e) }; }
  if (rep.connection.state !== "ok") { rep.readWrite = { state: "not_run", detail: "پس از اتصال موفق اجرا می‌شود." }; last.set(`${store.kind}:${area}`, rep); return rep; }
  const key = "healthcheck-" + randomUUID(), data = randomBytes(32);
  try {
    await store.put(area, key, data, "application/octet-stream");
    const back = await store.get(area, key);
    rep.readWrite = Buffer.compare(back, data) === 0 ? { state: "ok", detail: "نوشتن، خواندن و مقایسهٔ محتوا موفق." } : { state: "failed", detail: "محتوای خوانده‌شده با نوشته‌شده یکی نیست." };
  } catch (e) { rep.readWrite = { state: "failed", detail: "نوشتن/خواندن ناموفق: " + errInfo(e) }; }
  finally { await store.del(area, key).catch(() => { if (rep.readWrite.state === "ok") rep.readWrite = { state: "failed", detail: "حذف فایل آزمایشی ناموفق بود." }; }); }
  last.set(`${store.kind}:${area}`, rep); return rep;
}
