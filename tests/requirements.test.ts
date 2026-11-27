import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadAll, render } from "../scripts/gen-requirements-status.js";

const root = join(import.meta.dirname, "..");
describe("ثبت نیازمندی‌ها", () => {
  it("۱۹۹ شناسهٔ یکتا در منبع هست و هیچ‌کدام در وضعیت‌ها جا نیفتاده", () => {
    const { reqs } = loadAll();
    expect(reqs.length).toBe(199);
    expect(new Set(reqs.map((r) => r.id)).size).toBe(199);
    const md = readFileSync(join(root, "docs/REQUIREMENTS_STATUS.md"), "utf8");
    for (const r of reqs) expect(md).toContain(`| ${r.id} |`);
  });
  it("فایل وضعیت با منبع هم‌خوان و به‌روز است", () => {
    expect(readFileSync(join(root, "docs/REQUIREMENTS_STATUS.md"), "utf8")).toBe(render());
  });
  it("هیچ مورد ضروری به بستهٔ ۷ منتقل نشده؛ فقط ADV-* در بستهٔ ۷ است", () => {
    const { reqs } = loadAll();
    for (const r of reqs) expect(r.stage === 7).toBe(r.id.startsWith("ADV-"));
    expect(reqs.filter((r) => r.stage === 7).length).toBe(6);
  });
});
