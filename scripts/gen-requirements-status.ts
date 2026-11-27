/**
 * تولید docs/REQUIREMENTS_STATUS.md از docs/source/requirements.json و scripts/requirements-evidence.json.
 * استفاده: pnpm requirements:status  |  pnpm requirements:check (فقط بررسی هم‌خوانی، بدون نوشتن)
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
type Req = { id: string; module: string; role: string; stage: number; priority: string; requirement: string; acceptance: string; status: string };
type Ev = { status?: string; progress: string; location: string; evidence: string; remaining: string };

export function loadAll() {
  const src = JSON.parse(readFileSync(join(root, "docs/source/requirements.json"), "utf8")) as { requirements: Req[] };
  const ev = JSON.parse(readFileSync(join(root, "scripts/requirements-evidence.json"), "utf8")) as Record<string, Ev | string>;
  return { reqs: src.requirements, ev: ev as Record<string, Ev> };
}

const PKG_DEPS: Record<number, string> = { 1: "۰", 2: "۰، ۱", 3: "۲", 4: "۲، ۳", 5: "۳، ۴", 6: "۲ تا ۵ (ممیزی)", 7: "۰ تا ۶ بازبینی‌شده" };
/** اتصال بیرونی که پذیرش نهایی به آن وابسته است (وضعیت نهایی مجاز: «نیازمند اتصال بیرونی»). */
const EXTERNAL = new Set(["PAY-03", "PAY-04", "PAY-06", "PAY-07", "INT-01", "INT-02", "INT-03", "INT-04", "MKT-06", "MKT-07", "FIN-07", "FIN-08", "ADV-05", "SEC-04", "ACC-01", "SEO-12", "OPS-04"]);
/** پیش‌نیاز ترتیبی ثبت‌شده؛ شناسه جابه‌جا نشده است (docs/DECISIONS.md ADR-011). */
const ORDER_NOTES: Record<string, string> = {
  "CMS-07": "ساخت قرارداد بلوک و محافظ در بسته ۲؛ اتصال به سبد/پرداخت واقعی پس از بسته ۴",
  "BLG-05": "قیمت از کاتالوگ (بسته ۲)؛ موجودی زنده پس از بسته ۳",
  "SEL-07": "اسکلت در بسته ۲؛ داده سفارش/موجودی/مالی/اشتراک با بسته‌های ۳ تا ۵ وصل می‌شود؛ پذیرش کامل پس از بسته ۵",
  "SEL-08": "شاخص‌ها به سفارش واقعی (بسته ۴) وابسته‌اند",
  "SEL-09": "تعیین تکلیف سفارش و مالی به بسته‌های ۴ و ۵ وابسته است",
  "SEL-10": "هزینه و مقصد به حمل (بسته ۴) وابسته‌اند",
  "SEL-11": "تنظیم در بسته ۲؛ اجرا در سبد/API با PAY-11 در بسته ۴",
  "PAY-04": "ثبت مالی حداقلی دفتر (FIN-04) در بسته ۴ لازم است؛ تکمیل گزارش و تسویه در بسته ۵",
  "ACC-07": "برچسب خرید تأییدشده به تحویل واقعی (بسته ۴) وابسته است",
  "SUB-01": "پرداخت اشتراک از درگاه بسته ۴ استفاده می‌کند",
  "OPS-09": "تفکیک مسئول در زیرسفارش با SHP-07 در بسته ۴ ساخته می‌شود؛ ممیزی در بسته ۶",
};
const EARLY: Record<string, string> = {
  "سئو": "فیلدهای slug/متا/canonical از بسته ۲ ساخته می‌شوند؛ پذیرش کامل در بسته ۶",
  "امنیت و دسترسی": "نقش و دسترسی سطح رکورد از بسته ۲؛ ممیزی کامل در بسته ۶",
  "بهره‌برداری": "محیط و مهاجرت در بسته ۰؛ پذیرش کامل در بسته ۶",
  "یکپارچه‌سازی": "آداپتر هر سرویس هنگام نیاز بسته مربوط ساخته می‌شود؛ پذیرش کامل در بسته ۶",
  "بازاریابی": "سهم یارانه در مدل مالی از بسته ۴؛ پنل و پذیرش در بسته ۶",
  "تحلیل و گزارش": "رویدادها از بسته ۴ ثبت می‌شوند؛ گزارش و پذیرش در بسته ۶",
};

export function render(): string {
  const { reqs, ev } = loadAll();
  const unknown = Object.keys(ev).filter((k) => !k.startsWith("_") && !reqs.some((r) => r.id === k));
  if (unknown.length) throw new Error(`شناسه ناشناخته در شواهد: ${unknown.join(", ")}`);
  const ids = new Set(reqs.map((r) => r.id));
  if (ids.size !== reqs.length) throw new Error("شناسه تکراری در JSON");
  const rows = reqs.map((r) => {
    const e = ev[r.id];
    const dep = [`بسته‌های پیش‌نیاز: ${PKG_DEPS[r.stage] ?? "-"}`, ORDER_NOTES[r.id], EARLY[r.module], EXTERNAL.has(r.id) ? "پذیرش نهایی نیازمند اتصال/آزمون بیرونی" : undefined, e?.remaining ? `باقی‌مانده: ${e.remaining}` : undefined].filter(Boolean).join("؛ ");
    const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
    return `| ${r.id} | ${r.module} | ${r.stage} | ${e?.status ?? "تکمیل‌نشده"} | ${e?.progress ?? "—"} | ${cell(e?.location ?? "—")} | ${cell(e?.evidence ?? "—")} | ${cell(dep)} |`;
  });
  const withEv = reqs.filter((r) => ev[r.id]).length;
  const tested = reqs.filter((r) => ev[r.id]?.status === "آزموده‌شده").length;
  const byStage = [...new Set(reqs.map((r) => r.stage))].sort().map((s) => `بسته ${s}: ${reqs.filter((r) => r.stage === s).length}`).join(" · ");
  return `# وضعیت نیازمندی‌ها (تولیدشده — دستی ویرایش نشود)

> منبع: \`docs/source/requirements.json\` + شواهد \`scripts/requirements-evidence.json\`. بازتولید: \`pnpm requirements:status\`.
> آخرین به‌روزرسانی: پایان بسته ۱.

## واژگان وضعیت
- **تکمیل‌نشده**: معیار پذیرش به‌طور کامل ساخته و آزموده نشده است.
- **آزموده‌شده**: معیار پذیرش در دامنهٔ بستهٔ مالک با آزمون اجراشده تأیید شده؛ ستون «وابستگی» می‌گوید چه چیزی باید در بستهٔ بعد دوباره آزموده شود.
- **ساخته‌شده**: کد وجود دارد ولی آزمون پذیرش کامل نشده. **آزموده‌شده**: معیار پذیرش با آزمون اجراشده تأیید شده. **نیازمند اتصال بیرونی**: منطق ساخته/آزموده با آداپتر آزمایشی، ولی اتصال واقعی (درگاه، پیامک، ...) آزموده نشده.
- ستون «پیشرفت» فقط ردیف‌هایی را علامت می‌زند که نمونه فنی یا پایهٔ آزموده‌شده دارند. این‌ها **تکمیل نیستند**؛ طرح روی جدول‌های اصلی در بسته مربوط ساخته می‌شود.

## خلاصه
- کل: ${reqs.length} نیازمندی (${byStage})
- آزموده‌شده: ${tested} · تکمیل‌نشده: ${reqs.length - tested} · نیازمند اتصال بیرونی: 0
- دارای نمونه فنی/پایهٔ آزموده‌شده (بسته ۰ و ۱): ${withEv} (جزئیات در جدول)
- شناسه‌ای حذف یا به بسته دیگر منتقل نشده است. پیش‌نیازهای ترتیبی در ستون آخر و ADR-011 ثبت شده‌اند.

## جدول

| شناسه | ماژول | بسته | وضعیت | پیشرفت | محل پیاده‌سازی | شواهد بررسی | وابستگی باقی‌مانده |
|---|---|---|---|---|---|---|---|
${rows.join("\n")}
`;
}

const out = join(root, "docs/REQUIREMENTS_STATUS.md");
if (import.meta.url === `file://${process.argv[1]}`) {
  const text = render();
  if (process.argv.includes("--check")) {
    if (!existsSync(out) || readFileSync(out, "utf8") !== text) { console.error("docs/REQUIREMENTS_STATUS.md با منبع هم‌خوان نیست؛ pnpm requirements:status را اجرا کنید"); process.exit(1); }
    console.log("REQUIREMENTS_STATUS.md هم‌خوان است");
  } else { writeFileSync(out, text); console.log(`نوشته شد: ${out}`); }
}
