/** آداپتر ذخیرهٔ شیء. دو ناحیه: private (مدارک؛ فقط با لینک امضاشدهٔ سروری) و public (رسانهٔ عمومی مثل لوگو).
 *  آداپتر دیسک فقط برای محیط‌های محلی/آزمون مجاز است؛ در تولید بدون آداپتر پایدار، ۵۰۳ storage_unavailable می‌دهد (هرگز بی‌صدا روی دیسک موقت نمی‌نویسد). */
import { createHash, createHmac } from "node:crypto";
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
/** آداپتر سازگار با S3 (path-style، امضای SigV4) برای هر دو ناحیه؛ باکت باید خصوصی باشد (هیچ URL عمومی ساخته نمی‌شود، همه‌چیز از مسیر API سروری).
 *  تنظیم فقط سمت سرور: S3_ENDPOINT، S3_BUCKET، S3_REGION، S3_ACCESS_KEY_ID، S3_SECRET_ACCESS_KEY. اتصال واقعی بدون اعتبارنامه آزموده نمی‌شود؛ قرارداد با سرور S3 جعلی آزموده شده است. */
export interface S3Opts { endpoint: string; bucket: string; region: string; accessKeyId: string; secretAccessKey: string; now?: () => Date }
const sha = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
const hmac = (k: string | Buffer, d: string) => createHmac("sha256", k).update(d).digest();
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
export function s3Store(o: S3Opts): ObjectStore {
  const base = new URL(o.endpoint);
  async function call(method: "PUT" | "GET" | "DELETE", a: Area, k: string, body?: Buffer, mime?: string) {
    if (!SAFE.test(k)) throw new HttpError(400, "bad_key", "کلید نامعتبر.");
    const t = (o.now?.() ?? new Date()).toISOString().replace(/[:-]|\.\d{3}/g, ""); const day = t.slice(0, 8);
    const path = `/${enc(o.bucket)}/${a}/${enc(k)}`; const payload = sha(body ?? "");
    const hdrs: Record<string, string> = { host: base.host, "x-amz-content-sha256": payload, "x-amz-date": t };
    if (mime) hdrs["content-type"] = mime;
    const names = Object.keys(hdrs).sort(); const signed = names.join(";");
    const canon = [method, path, "", names.map((n) => `${n}:${hdrs[n]}\n`).join(""), signed, payload].join("\n");
    const scope = `${day}/${o.region}/s3/aws4_request`;
    const sts = ["AWS4-HMAC-SHA256", t, scope, sha(canon)].join("\n");
    const key = hmac(hmac(hmac(hmac("AWS4" + o.secretAccessKey, day), o.region), "s3"), "aws4_request");
    const auth = `AWS4-HMAC-SHA256 Credential=${o.accessKeyId}/${scope}, SignedHeaders=${signed}, Signature=${createHmac("sha256", key).update(sts).digest("hex")}`;
    let r: Response;
    try { r = await fetch(base.origin + path, { method, headers: { ...hdrs, authorization: auth }, body: body ? new Uint8Array(body) : undefined, signal: AbortSignal.timeout(10_000) }); }
    catch { throw new HttpError(503, "storage_unavailable", "ذخیره‌ساز در دسترس نیست."); }
    return r;
  }
  return {
    kind: "s3", durable: true,
    async put(a, k, data, mime) { const r = await call("PUT", a, k, data, mime); if (!r.ok) throw new HttpError(503, "storage_unavailable", "ذخیرهٔ فایل ناموفق بود."); },
    async get(a, k) { const r = await call("GET", a, k); if (r.status === 404) throw new HttpError(404, "not_found", "پیدا نشد."); if (!r.ok) throw new HttpError(503, "storage_unavailable", "خواندن فایل ناموفق بود."); return Buffer.from(await r.arrayBuffer()); },
    async del(a, k) { const r = await call("DELETE", a, k); if (!r.ok && r.status !== 404) throw new HttpError(503, "storage_unavailable", "حذف فایل ناموفق بود."); },
  };
}
const s3FromEnv = (): ObjectStore | null => {
  const e = process.env; if (!e.S3_ENDPOINT || !e.S3_BUCKET || !e.S3_ACCESS_KEY_ID || !e.S3_SECRET_ACCESS_KEY) return null;
  return s3Store({ endpoint: e.S3_ENDPOINT, bucket: e.S3_BUCKET, region: e.S3_REGION ?? "auto", accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY });
};
export function makeStore(cfg: AppConfig): ObjectStore {
  const s3 = s3FromEnv(); if (s3 && !cfg.STORAGE_DIR) return s3;
  if (cfg.STORAGE_DIR) return diskStore(cfg.STORAGE_DIR, !isDevLike(cfg)); // مسیر صریح (مثلاً دیسک پایدار/volume)
  if (process.env.BLOB_READ_WRITE_TOKEN && !isDevLike(cfg)) return blobStore(process.env.BLOB_READ_WRITE_TOKEN);
  if (isDevLike(cfg)) return diskStore(join(tmpdir(), "khanehara-storage"), false);
  const unavailable = async () => { throw new HttpError(503, "storage_unavailable", "فضای ذخیرهٔ پایدار تنظیم نشده است."); };
  return { kind: "none", durable: false, put: unavailable as never, get: unavailable as never, del: unavailable as never };
}
