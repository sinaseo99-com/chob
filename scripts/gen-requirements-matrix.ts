/**
 * ماتریس معتبر پیشرفت: همان ۱۹۹ نیازمندی و شناسه‌های docs/source/requirements.json.
 * ورودی شواهد: docs/matrix/evidence.json (دسته، محل، آزمون اجراشده، نقص باقی‌مانده). خروجی: docs/matrix/REQUIREMENTS_MATRIX.md و summary.json.
 * فایل‌های محافظت‌شدهٔ docs/REQUIREMENTS_STATUS.md و scripts/gen-requirements-status.ts دست نمی‌خورند.
 * اجرا: pnpm requirements:matrix  |  pnpm requirements:matrix --check (فقط اعتبارسنجی)
 * قواعد: «آزموده» فقط با آزمون ثبت‌شده و بدون نقص؛ وجود API یا صفحهٔ فقط‌خواندنی معیار پذیرش را کامل نمی‌کند؛
 * «وابسته به اتصال خارجی» یعنی در sandbox ساخته/آزموده و پذیرش نهایی نیازمند سرویس واقعی؛ قابلیت پیشنهادی جدید مخرج را عوض نمی‌کند.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
type Req = { id: string; module: string; stage: number; priority: string; requirement: string; acceptance: string };
const CATS = { tested: "آزموده‌شده", built_unaccepted: "ساخته‌شده ولی پذیرش‌نشده", incomplete: "ناقص/انجام‌نشده", external: "وابسته به اتصال خارجی" } as const;
type Cat = keyof typeof CATS;
type Ev = { category: Cat; location: string; tests: string; defect: string };

export function load() {
  const reqs = (JSON.parse(readFileSync(join(root, "docs/source/requirements.json"), "utf8")) as { requirements: Req[] }).requirements;
  const ev = JSON.parse(readFileSync(join(root, "docs/matrix/evidence.json"), "utf8")) as Record<string, Ev>;
  return { reqs, ev };
}
export function validate(reqs: Req[], ev: Record<string, Ev>) {
  const errs: string[] = []; const ids = new Set(reqs.map((r) => r.id));
  if (ids.size !== reqs.length) errs.push("شناسهٔ تکراری در requirements.json");
  if (reqs.length !== 199) errs.push(`شمار نیازمندی‌ها ${reqs.length}؛ باید ۱۹۹ بماند`);
  for (const k of Object.keys(ev)) if (!ids.has(k)) errs.push(`شناسهٔ ناشناخته در شواهد: ${k}`);
  for (const r of reqs) {
    const e = ev[r.id]; if (!e) { errs.push(`${r.id}: شواهد ندارد`); continue; }
    if (!(e.category in CATS)) errs.push(`${r.id}: دستهٔ نامعتبر ${e.category}`);
    if (e.category === "tested" && (!e.tests || e.tests === "—")) errs.push(`${r.id}: آزموده‌شده بدون آزمون ثبت‌شده`);
    if (e.category === "tested" && e.defect) errs.push(`${r.id}: آزموده‌شده با نقص باقی‌مانده (باید ساخته‌شدهٔ پذیرش‌نشده باشد)`);
    if (e.category !== "tested" && !e.defect) errs.push(`${r.id}: ${CATS[e.category]} بدون نقص/محدودیت ثبت‌شده`);
    for (const p of (e.location.match(/(?:src|web|db|docs|scripts|tests)\/[\w./\-\[\]]+\.\w+/g) ?? [])) if (!existsSync(join(root, p))) errs.push(`${r.id}: مسیر موجود نیست: ${p}`);
  }
  return errs;
}
export function summarize(reqs: Req[], ev: Record<string, Ev>) {
  const n = (c: Cat) => reqs.filter((r) => ev[r.id]?.category === c).length;
  const total = reqs.length, counts = { tested: n("tested"), built_unaccepted: n("built_unaccepted"), incomplete: n("incomplete"), external: n("external") };
  const pct = (x: number) => Math.round((x / total) * 1000) / 10;
  return { total, counts, tested_pct: pct(counts.tested), tested_plus_built_pct: pct(counts.tested + counts.built_unaccepted), tested_plus_built_plus_external_pct: pct(counts.tested + counts.built_unaccepted + counts.external) };
}
function render(): string {
  const { reqs, ev } = load(); const s = summarize(reqs, ev); const cell = (t: string) => t.replace(/\|/g, "\\|").replace(/\n/g, " ");
  const byMod = new Map<string, Record<Cat, number>>();
  for (const r of reqs) { const m = byMod.get(r.module) ?? { tested: 0, built_unaccepted: 0, incomplete: 0, external: 0 }; m[ev[r.id]!.category]++; byMod.set(r.module, m); }
  const L: string[] = [];
  L.push("# ماتریس معتبر پیشرفت نیازمندی‌ها", "", "> تولیدشده از `docs/source/requirements.json` و `docs/matrix/evidence.json` با `pnpm requirements:matrix`؛ دستی ویرایش نشود. همان ۱۹۹ شناسه حفظ شده و قابلیت پیشنهادی جدید مخرج را تغییر نمی‌دهد.", "");
  L.push("## خلاصه (شمارش واقعی هر دسته)", "", "| دسته | شمار | درصد از ۱۹۹ |", "|---|---:|---:|");
  for (const c of Object.keys(CATS) as Cat[]) L.push(`| ${CATS[c]} | ${s.counts[c]} | ${Math.round((s.counts[c] / s.total) * 1000) / 10}٪ |`);
  L.push(`| جمع | ${s.total} | ۱۰۰٪ |`, "", `- پیشرفت آزموده‌شده = آزموده ÷ ${s.total} = **${s.tested_pct}٪**`, `- آزموده + ساخته‌ولی‌پذیرش‌نشده = **${s.tested_plus_built_pct}٪** (این ساخته‌شده‌ها هنوز معیار پذیرش را کامل ندارند؛ پیشرفت پذیرفته‌شده نیستند)`, `- با افزودن وابسته‌به‌اتصال‌خارجی (ساخته/آزموده در sandbox) = **${s.tested_plus_built_plus_external_pct}٪**`, "", "تعریف‌ها: «آزموده» = معیار پذیرش کامل با آزمون اجراشده؛ «ساخته ولی پذیرش‌نشده» = پیاده‌سازی هست ولی بخشی از معیار پذیرش آزموده/کامل نیست؛ «ناقص/انجام‌نشده» = پیاده‌سازی نیست یا فقط بخشی/فقط‌خواندنی است؛ «وابسته به اتصال خارجی» = پذیرش نهایی به سرویس واقعی (درگاه، پیامک، ذخیره‌ساز…) نیاز دارد. وجود یک API یا صفحهٔ فقط‌خواندنی کل معیار را کامل نمی‌کند.", "");
  L.push("## به تفکیک ماژول", "", "| ماژول | آزموده | ساخته‌پذیرش‌نشده | ناقص | اتصال خارجی |", "|---|---:|---:|---:|---:|");
  for (const [m, c] of byMod) L.push(`| ${m} | ${c.tested} | ${c.built_unaccepted} | ${c.incomplete} | ${c.external} |`);
  L.push("", "## جدول کامل", "", "| شناسه | ماژول | نیازمندی | معیار پذیرش | دسته | محل پیاده‌سازی | آزمون اجراشده | نقص باقی‌مانده |", "|---|---|---|---|---|---|---|---|");
  for (const r of reqs) { const e = ev[r.id]!; L.push(`| ${r.id} | ${cell(r.module)} | ${cell(r.requirement)} | ${cell(r.acceptance)} | ${CATS[e.category]} | ${cell(e.location)} | ${cell(e.tests)} | ${cell(e.defect || "—")} |`); }
  return L.join("\n") + "\n";
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { reqs, ev } = load(); const errs = validate(reqs, ev);
  if (errs.length) { console.error(errs.join("\n")); process.exit(1); }
  if (process.argv.includes("--check")) { console.log("ماتریس معتبر است", JSON.stringify(summarize(reqs, ev))); process.exit(0); }
  writeFileSync(join(root, "docs/matrix/REQUIREMENTS_MATRIX.md"), render());
  writeFileSync(join(root, "docs/matrix/summary.json"), JSON.stringify(summarize(reqs, ev), null, 1) + "\n");
  console.log("نوشته شد", JSON.stringify(summarize(reqs, ev)));
}
