import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PATHS, isSlug } from "../src/platform/paths.js";
describe("قرارداد مسیرهای عمومی", () => {
  it("نسخهٔ API و وب یکسان‌اند و مسیر محصول /p/ است", () => {
    const a = readFileSync(join(import.meta.dirname, "../src/platform/paths.ts"), "utf8").split("\n").slice(1).join("\n");
    const b = readFileSync(join(import.meta.dirname, "../web/src/lib/paths.ts"), "utf8").split("\n").slice(1).join("\n");
    expect(a).toBe(b); expect(PATHS.product("sofa-nava")).toBe("/p/sofa-nava");
  });
  it("نامک فارسی کدگذاری می‌شود؛ نامک خراب رد می‌شود", () => {
    expect(PATHS.product("مبل-نوا")).toBe("/p/" + encodeURIComponent("مبل-نوا")); expect(isSlug("مبل-نوا")).toBe(true);
    for (const bad of ["", "a b", "a/b", "../x", "<x>", "-x", "x".repeat(130)]) expect(isSlug(bad), bad).toBe(false);
  });
});
