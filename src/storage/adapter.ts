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
export function makeStore(cfg: AppConfig): ObjectStore {
  if (cfg.STORAGE_DIR) return diskStore(cfg.STORAGE_DIR, !isDevLike(cfg)); // مسیر صریح (مثلاً دیسک پایدار/volume)
  if (isDevLike(cfg)) return diskStore(join(tmpdir(), "khanehara-storage"), false);
  const unavailable = () => { throw new HttpError(503, "storage_unavailable", "فضای ذخیرهٔ پایدار تنظیم نشده است."); };
  return { kind: "none", durable: false, put: unavailable as never, get: unavailable as never, del: unavailable as never };
}
