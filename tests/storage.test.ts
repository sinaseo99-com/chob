import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/shared/config.js";
import { makeStore } from "../src/storage/adapter.js";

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
});
