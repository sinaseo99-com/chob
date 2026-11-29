import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/shared/config.js";
import { createServer } from "node:http";
import { createHash, createHmac } from "node:crypto";
import { makeStore, s3Store } from "../src/storage/adapter.js";

const base = { DATABASE_URL: "mysql://x@127.0.0.1/x", AUTH_SECRET: "s".repeat(40) };
afterEach(() => { delete process.env.BLOB_READ_WRITE_TOKEN; });

describe("storage adapter", () => {
  it("production without durable storage refuses (503) instead of writing to temp disk", async () => {
    const st = makeStore(loadConfig({ ...base, APP_ENV: "staging" }));
    expect(st.durable).toBe(false);
    await expect(st.put("private", "a.pdf", Buffer.from("x"), "application/pdf")).rejects.toMatchObject({ status: 503, code: "storage_unavailable" });
  });
  it("blob adapter never stores private documents on public blobs", async () => {
    process.env.BLOB_READ_WRITE_TOKEN = "test-token-not-real";
    const st = makeStore(loadConfig({ ...base, APP_ENV: "staging" }));
    expect(st.kind).toBe("vercel-blob");
    await expect(st.put("private", "a.pdf", Buffer.from("x"), "application/pdf")).rejects.toMatchObject({ status: 503 });
    await expect(st.get("private", "a.pdf")).rejects.toMatchObject({ status: 503 });
  });
  it("disk adapter round-trips with explicit STORAGE_DIR and rejects unsafe keys", async () => {
    const dir = await mkdtemp(join(tmpdir(), "st-"));
    const st = makeStore(loadConfig({ ...base, APP_ENV: "staging", STORAGE_DIR: dir }));
    await st.put("public", "logo.png", Buffer.from("abc"), "image/png");
    expect((await st.get("public", "logo.png")).toString()).toBe("abc");
    expect((await readFile(join(dir, "public", "logo.png"))).length).toBe(3);
    await expect(st.put("public", "../x", Buffer.from("x"), "x/y")).rejects.toMatchObject({ status: 400 });
  });

  describe("s3 adapter (قرارداد با سرور S3 جعلی؛ اتصال واقعی بدون اعتبارنامه آزموده نشده)", () => {
    const AK = "AKIATESTNOTREAL", SK = "secret-not-real-for-test";
    const objects = new Map<string, Buffer>(); let sigFailures = 0; const seen: string[] = [];
    const srv = createServer((req, res) => {
      const chunks: Buffer[] = []; req.on("data", (c) => chunks.push(c)); req.on("end", () => {
        const body = Buffer.concat(chunks); const h = req.headers; const auth = String(h.authorization ?? "");
        const m = /Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request, SignedHeaders=([^,]+), Signature=([0-9a-f]{64})/.exec(auth);
        const sha = (x: string | Buffer) => createHash("sha256").update(x).digest("hex");
        let ok = false;
        if (m && m[1] === AK && h["x-amz-content-sha256"] === sha(body)) {
          const names = m[4]!.split(";"); const canon = [req.method, req.url!.split("?")[0], "", names.map((n) => `${n}:${h[n]}\n`).join(""), m[4], sha(body)].join("\n");
          const hm = (k: string | Buffer, d: string) => createHmac("sha256", k).update(d).digest();
          const key = hm(hm(hm(hm("AWS4" + SK, m[2]!), m[3]!), "s3"), "aws4_request");
          const sig = createHmac("sha256", key).update(["AWS4-HMAC-SHA256", String(h["x-amz-date"]), `${m[2]}/${m[3]}/s3/aws4_request`, sha(canon)].join("\n")).digest("hex");
          ok = sig === m[5];
        }
        if (!ok) { sigFailures++; res.statusCode = 403; return res.end(); }
        seen.push(`${req.method} ${req.url}`);
        if (req.method === "PUT") { objects.set(req.url!, body); res.statusCode = 200; return res.end(); }
        if (req.method === "DELETE") { objects.delete(req.url!); res.statusCode = 204; return res.end(); }
        const o = objects.get(req.url!); if (!o) { res.statusCode = 404; return res.end(); } res.statusCode = 200; res.end(o);
      });
    });
    let endpoint = "";
    beforeAll(async () => { await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r)); endpoint = `http://127.0.0.1:${(srv.address() as { port: number }).port}`; });
    afterAll(() => { srv.close(); });
    it("هر دو ناحیه: put/get/del با امضای معتبر؛ ناحیه‌ها جدا؛ کلید ناامن رد", async () => {
      const st = s3Store({ endpoint, bucket: "bkt", region: "auto", accessKeyId: AK, secretAccessKey: SK });
      expect(st.kind).toBe("s3"); expect(st.durable).toBe(true);
      await st.put("private", "doc.pdf", Buffer.from("PDF!"), "application/pdf");
      await st.put("public", "doc.pdf", Buffer.from("PUB"), "image/png");
      expect((await st.get("private", "doc.pdf")).toString()).toBe("PDF!");
      expect((await st.get("public", "doc.pdf")).toString()).toBe("PUB");
      await st.del("private", "doc.pdf");
      await expect(st.get("private", "doc.pdf")).rejects.toMatchObject({ status: 404 });
      await st.del("private", "doc.pdf"); // حذف تکراری بی‌خطا (idempotent)
      await expect(st.put("private", "../x", Buffer.from("x"), "x/y")).rejects.toMatchObject({ status: 400 });
      expect(sigFailures).toBe(0); expect(seen.every((x) => x.includes("/bkt/"))).toBe(true);
    });
    it("اعتبارنامهٔ نادرست ۵۰۳ می‌دهد (نه موفقیت بی‌صدا)؛ سرور خاموش هم ۵۰۳", async () => {
      const bad = s3Store({ endpoint, bucket: "bkt", region: "auto", accessKeyId: AK, secretAccessKey: "wrong" });
      await expect(bad.put("private", "a.pdf", Buffer.from("x"), "application/pdf")).rejects.toMatchObject({ status: 503, code: "storage_unavailable" });
      const down = s3Store({ endpoint: "http://127.0.0.1:1", bucket: "bkt", region: "auto", accessKeyId: AK, secretAccessKey: SK });
      await expect(down.get("private", "a.pdf")).rejects.toMatchObject({ status: 503 });
    });
    it("makeStore با متغیرهای S3 سمت سرور آداپتر s3 می‌سازد و بدون آن‌ها رفتار قبلی حفظ می‌شود", async () => {
      Object.assign(process.env, { S3_ENDPOINT: endpoint, S3_BUCKET: "bkt", S3_ACCESS_KEY_ID: AK, S3_SECRET_ACCESS_KEY: SK });
      try { expect(makeStore(loadConfig({ ...base, APP_ENV: "staging" })).kind).toBe("s3"); }
      finally { for (const k of ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) delete process.env[k]; }
      expect(makeStore(loadConfig({ ...base, APP_ENV: "staging" })).kind).toBe("none");
    });
  });
});
