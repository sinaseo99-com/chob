/** آداپتر ذخیرهٔ شیء. دو ناحیه: private (مدارک؛ فقط با لینک امضاشدهٔ سروری) و public (رسانهٔ عمومی مثل لوگو).
 *  آداپتر دیسک فقط برای محیط‌های محلی/آزمون مجاز است؛ در تولید بدون آداپتر پایدار، ۵۰۳ storage_unavailable می‌دهد (هرگز بی‌صدا روی دیسک موقت نمی‌نویسد). */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { AppConfig } from "../shared/config.js";
import { isDevLike } from "../shared/config.js";
import { HttpError } from "../iam/service.js";

export type Area = "private" | "public";
export interface ObjectStore { kind: string; durable: boolean; put(area: Area, key: string, data: Buffer, mime: string): Promise<void>; get(area: Area, key: string): Promise<Buffer>; del(area: Area, key: string): Promise<void> }

const SAFE = /^[A-Za-z0-9._-]{1,120}$/;
function diskStore(root: string, durable: boolean): ObjectStore {
  const path = (a: Area, k: string) => { if (!SAFE.test(k)) throw new HttpError(400, "bad_key", "کلید نامعتبر."); return join(root, a, k); };
  return {
    kind: "disk", durable,
    async put(a, k, data) { const p = path(a, k); await mkdir(dirname(p), { recursive: true }); await writeFile(p, data, { mode: 0o600 }); },
    async get(a, k) { return readFile(path(a, k)); },
    async del(a, k) { await rm(path(a, k), { force: true }); },
  };
}
/** Vercel Blob: فقط برای ناحیهٔ public (لوگو/رسانه). مدارک خصوصی روی Blob عمومی ذخیره نمی‌شوند → ۵۰۳ (مسدود تا آداپتر خصوصی تأییدشده). نیازمند BLOB_READ_WRITE_TOKEN؛ بدون توکن آزموده نشده است. */
function blobStore(token: string): ObjectStore {
  const denyPrivate = async () => { throw new HttpError(503, "storage_unavailable", "ذخیرهٔ خصوصی پایدار تنظیم نشده است."); };
  const urls = new Map<string, string>();
  return {
    kind: "vercel-blob", durable: true,
    async put(a, k, data, mime) {
      if (a === "private") return denyPrivate();
      if (!SAFE.test(k)) throw new HttpError(400, "bad_key", "کلید نامعتبر.");
      const { put } = await import("@vercel/blob");
      const r = await put(`public/${k}`, data, { access: "public", contentType: mime, token, addRandomSuffix: false, allowOverwrite: true });
      urls.set(k, r.url);
    },
    async get(a, k) {
      if (a === "private") return denyPrivate();
      const { head } = await import("@vercel/blob");
      const url = urls.get(k) ?? (await head(`public/${k}`, { token })).url;
      const r = await fetch(url); if (!r.ok) throw new HttpError(404, "not_found", "پیدا نشد.");
      return Buffer.from(await r.arrayBuffer());
    },
    async del(a, k) { if (a === "private") return denyPrivate(); const { del } = await import("@vercel/blob"); await del(`public/${k}`, { token }); },
  };
}
export function makeStore(cfg: AppConfig): ObjectStore {
  if (cfg.STORAGE_DIR) return diskStore(cfg.STORAGE_DIR, !isDevLike(cfg)); // مسیر صریح (مثلاً دیسک پایدار/volume)
  if (process.env.BLOB_READ_WRITE_TOKEN && !isDevLike(cfg)) return blobStore(process.env.BLOB_READ_WRITE_TOKEN);
  if (isDevLike(cfg)) return diskStore(join(tmpdir(), "khanehara-storage"), false);
  const unavailable = async () => { throw new HttpError(503, "storage_unavailable", "فضای ذخیرهٔ پایدار تنظیم نشده است."); };
  return { kind: "none", durable: false, put: unavailable as never, get: unavailable as never, del: unavailable as never };
}
