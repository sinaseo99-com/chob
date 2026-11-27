import { normalizeFa } from "./fa";
/** تحلیل سئو و خوانایی (هم‌ارز چراغ‌های یوست). قواعد ساده و شفاف‌اند؛ تعداد حروف جای پیکسل (تقریبی) است. */
export type Check = { id: string; label: string; status: "good" | "ok" | "bad"; tip: string };
export type SeoInput = { title: string; seoTitle: string; metaDescription: string; slug: string; keyword: string; body: string; imageAlts?: string[]; internalLinks?: number; externalLinks?: number };
const words = (s: string) => s.split(/[\s،؛:.!؟?()«»"]+/).filter(Boolean);
const has = (hay: string, needle: string) => needle !== "" && normalizeFa(hay).includes(normalizeFa(needle));
const c = (id: string, label: string, ok: boolean, tip: string, mid = false): Check => ({ id, label, status: ok ? "good" : mid ? "ok" : "bad", tip });
export function analyzeSeo(i: SeoInput): Check[] {
  const k = i.keyword.trim(); const text = i.body; const w = words(text).length; const first = text.split(/\n+/)[0] ?? "";
  const kw = k ? words(normalizeFa(text)).filter((x) => normalizeFa(k).split(" ").includes(x)).length : 0;
  const dens = w && k ? (kw / w) * 100 : 0;
  const out: Check[] = [];
  out.push(c("kw", "کلیدواژهٔ کانونی", !!k, "یک کلیدواژهٔ کانونی تعیین کنید تا تحلیل کامل شود."));
  if (k) {
    out.push(c("kw-title", "کلیدواژه در عنوان سئو", has(i.seoTitle || i.title, k), "کلیدواژه را در عنوان سئو بیاورید (ترجیحاً ابتدای آن)."));
    out.push(c("kw-meta", "کلیدواژه در توضیح متا", has(i.metaDescription, k), "کلیدواژه را در توضیح متا بیاورید."));
    out.push(c("kw-slug", "کلیدواژه در نشانی", has(i.slug.replace(/-/g, " "), k), "نشانی (slug) می‌تواند کلیدواژه را داشته باشد؛ در فارسی slug لاتین هم رایج است.", true));
    out.push(c("kw-intro", "کلیدواژه در پاراگراف نخست", has(first, k), "کلیدواژه را در همان ابتدای متن بیاورید."));
    out.push(c("kw-dens", `تراکم کلیدواژه (${dens.toFixed(1)}٪)`, dens >= 0.5 && dens <= 3, "تراکم مناسب حدود ۰٫۵ تا ۳ درصد است؛ تکرار بیش از حد ممنوع.", dens > 0));
    out.push(c("kw-alt", "کلیدواژه در متن جایگزین تصویر", (i.imageAlts ?? []).some((a) => has(a, k)), "دست‌کم یک تصویر با alt حاوی کلیدواژه بگذارید.", true));
  }
  const tl = (i.seoTitle || i.title).length; out.push(c("title-len", `طول عنوان سئو (${tl} نویسه)`, tl >= 30 && tl <= 60, "عنوان بین ۳۰ تا ۶۰ نویسه خوب است.", tl > 0));
  const ml = i.metaDescription.length; out.push(c("meta-len", `طول توضیح متا (${ml} نویسه)`, ml >= 120 && ml <= 160, "توضیح متا بین ۱۲۰ تا ۱۶۰ نویسه خوب است.", ml > 0));
  out.push(c("len", `طول متن (${w} کلمه)`, w >= 300, "برای صفحه‌های محتوایی دست‌کم ۳۰۰ کلمه مناسب است؛ برای محصول ۱۵۰ کلمه کافی است.", w >= 100));
  out.push(c("int", "پیوند داخلی", (i.internalLinks ?? 0) > 0, "دست‌کم یک پیوند به صفحهٔ مرتبط دیگر بدهید.", true));
  out.push(c("ext", "پیوند خارجی", (i.externalLinks ?? 0) > 0, "در صورت لزوم به منبع معتبر پیوند دهید.", true));
  return out;
}
const TRANSITIONS = ["اما", "ولی", "بنابراین", "همچنین", "زیرا", "چون", "علاوه", "در نتیجه", "برای مثال", "سپس", "هم‌چنین", "درحالی", "با این حال", "در عوض"];
export function analyzeReadability(body: string): Check[] {
  const paras = body.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const sents = body.split(/[.!؟?]+/).map((x) => x.trim()).filter(Boolean);
  const long = sents.filter((s) => words(s).length > 20).length; const longPct = sents.length ? (long / sents.length) * 100 : 0;
  const trans = sents.filter((s) => TRANSITIONS.some((t) => s.includes(t))).length; const tPct = sents.length ? (trans / sents.length) * 100 : 0;
  const longPara = paras.filter((p) => words(p).length > 150).length;
  return [
    c("sent", `جمله‌های بلند (${Math.round(longPct)}٪ بیش از ۲۰ کلمه)`, longPct <= 25, "کمتر از ۲۵٪ جمله‌ها باید بیش از ۲۰ کلمه باشند.", longPct <= 40),
    c("trans", `کلمه‌های ربط (${Math.round(tPct)}٪ جمله‌ها)`, tPct >= 20, "دست‌کم ۲۰٪ جمله‌ها از کلمهٔ ربط (اما، بنابراین، همچنین…) استفاده کنند.", tPct >= 10),
    c("para", `پاراگراف‌های بلند (${longPara})`, longPara === 0, "پاراگراف‌ها را کمتر از ۱۵۰ کلمه نگه دارید."),
    c("heads", "تعداد پاراگراف", paras.length >= 3, "متن را به چند پاراگراف تقسیم کنید.", paras.length >= 2),
  ];
}
export const overall = (cs: Check[]): "good" | "ok" | "bad" => (cs.some((x) => x.status === "bad") ? (cs.filter((x) => x.status === "bad").length > 2 ? "bad" : "ok") : cs.some((x) => x.status === "ok") ? "ok" : "good");
