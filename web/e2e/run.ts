/* آزمون مرورگر واقعی (Chrome) روی ساخت تولیدی: ریسپانسیو، RTL، کیبورد/فوکوس، حالت‌ها، دسترسی (axe). */
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer, { type Page } from "puppeteer-core";

const PORT = 3199, BASE = `http://127.0.0.1:${PORT}`;
const WIDTHS = [360, 390, 768, 1024, 1440];
const ROUTES = ["/", "/c/sofa", "/p/sample-sofa-1", "/compare?items=sample-sofa-1,sample-table-1", "/panel", "/panel/orders", "/panel/products/new", "/design", "/search?q=%D9%85%DB%8C%D8%B2"];
const results: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => { results.push({ name, ok, detail }); if (!ok) console.log("✗", name, detail); };

async function overflowReport(page: Page) {
  return page.evaluate(() => {
    const vw = window.innerWidth; const bad: string[] = [];
    const scrollsX = (el: Element | null) => { for (; el; el = el.parentElement) { const o = getComputedStyle(el).overflowX; if (o === "auto" || o === "scroll") return true; } return false; };
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect(); if (r.width === 0) continue;
      if ((r.right > vw + 1 || r.left < -1) && !scrollsX(el.parentElement) && getComputedStyle(el).position !== "fixed" && !el.closest("dialog:not([open])")) bad.push(`${el.tagName}.${(el as HTMLElement).className}`);
    }
    return { sw: document.documentElement.scrollWidth, vw, bad: bad.slice(0, 5) };
  });
}
const axeSrc = readFileSync(join(process.cwd(), "node_modules/axe-core/axe.min.js"), "utf8");
async function axe(page: Page) {
  await page.evaluate(axeSrc);
  return page.evaluate(async () => {
    // @ts-expect-error axe injected
    const r = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] });
    return r.violations.map((v: any) => `${v.id}(${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target}`);
  });
}
const active = (page: Page) => page.evaluate(() => { const a = document.activeElement as HTMLElement | null; return { tag: a?.tagName, id: a?.id, text: a?.textContent?.trim().slice(0, 20), inDialog: !!a?.closest("dialog[open]"), outside: !!a && a !== document.body && !a.closest("dialog[open]") }; });

async function keyboardDialog(page: Page, opener: string, name: string) {
  await page.focus(opener);
  const before = await page.evaluate(() => document.activeElement?.textContent?.trim());
  await page.keyboard.press("Enter");
  await new Promise((r) => setTimeout(r, 200));
  const open = await page.evaluate(() => !!document.querySelector("dialog[open]"));
  check(`${name}: باز می‌شود`, open);
  let allIn = true;
  for (let i = 0; i < 12; i++) { await page.keyboard.press("Tab"); if ((await active(page)).outside) allIn = false; /* body = رابط مرورگر؛ مجاز. عنصر صفحه = نشت فوکوس */ }
  check(`${name}: فوکوس به عنصر بیرونِ دیالوگ نشت نمی‌کند (۱۲ Tab)`, allIn);
  await page.keyboard.press("Escape"); await new Promise((r) => setTimeout(r, 200));
  const closed = await page.evaluate(() => !document.querySelector("dialog[open]"));
  check(`${name}: Esc می‌بندد`, closed);
  const after = await page.evaluate(() => document.activeElement?.textContent?.trim());
  check(`${name}: فوکوس به دکمهٔ بازکننده برمی‌گردد`, after === before, `${before} → ${after}`);
}

(async () => {
  const srv = spawn("node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", String(PORT)], { stdio: "ignore" });
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }
    const page = await browser.newPage(); await page.evaluateOnNewDocument("window.__name = (f) => f"); mkdirSync("e2e/out", { recursive: true });

    // ۱) RTL و فونت
    await page.setViewport({ width: 390, height: 800 }); await page.goto(BASE);
    const root = await page.evaluate(() => ({ dir: document.documentElement.dir, lang: document.documentElement.lang, font: document.fonts.check("16px Vazirmatn") }));
    check("RTL: dir=rtl و lang=fa", root.dir === "rtl" && root.lang === "fa", JSON.stringify(root));
    check("فونت Vazirmatn بارگذاری می‌شود", root.font);

    // ۲) عدم اسکرول افقی در ۵ عرض × همهٔ مسیرها (DSN-06)
    for (const w of WIDTHS) for (const route of ROUTES) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" });
      const o = await overflowReport(page);
      check(`بدون سرریز افقی ${w}px ${route}`, o.sw <= o.vw && o.bad.length === 0, JSON.stringify(o));
    }
    // اسکرین‌شات‌ها
    for (const [w, r, f] of [[390, "/", "home-390"], [1440, "/", "home-1440"], [390, "/c/sofa", "category-390"], [1440, "/p/sample-sofa-1", "product-1440"], [390, "/p/sample-sofa-1", "product-390"], [1440, "/panel/orders", "panel-1440"]] as const) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + r, { waitUntil: "networkidle0" }); await page.screenshot({ path: `e2e/out/${f}.png`, fullPage: true });
    }

    // ۳) axe روی همهٔ مسیرها در ۳۹۰ و ۱۴۴۰
    for (const w of [390, 1440]) for (const route of ROUTES) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" });
      const v = await axe(page); check(`axe ${w}px ${route}`, v.length === 0, v.join(" | "));
    }

    // ۴) کیبورد/فوکوس (DSN-08)
    await page.setViewport({ width: 390, height: 800 });
    await page.goto(BASE + "/", { waitUntil: "networkidle0" }); await keyboardDialog(page, ".menu-toggle", "منوی موبایل");
    await page.goto(BASE + "/c/sofa", { waitUntil: "networkidle0" }); await keyboardDialog(page, ".filter-toggle button", "کشوی فیلتر");
    await page.goto(BASE + "/p/sample-sofa-1", { waitUntil: "networkidle0" }); await keyboardDialog(page, ".gallery-main button", "بزرگ‌نمایی گالری");
    await page.goto(BASE + "/p/sample-sofa-1", { waitUntil: "networkidle0" });
    const modalBtn = await page.evaluateHandle(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("شرایط مرجوعی"))!);
    await (modalBtn as any).evaluate((b: HTMLElement) => b.id = "ret-btn"); await keyboardDialog(page, "#ret-btn", "مودال مرجوعی");

    // ۵) تنوع (DSN-04) و گالری (DSN-03)
    await page.goto(BASE + "/p/sample-sofa-1", { waitUntil: "networkidle0" });
    const dis = await page.evaluate(() => [...document.querySelectorAll<HTMLInputElement>("input[name=variant]")].map((i) => ({ d: i.disabled, t: i.parentElement?.textContent?.trim() })));
    check("تنوع ناموجود غیرفعال و با متن «ناموجود»", dis.some((x) => x.d && x.t?.includes("ناموجود")), JSON.stringify(dis));
    const p1 = await page.evaluate(() => document.querySelector("[aria-live=polite]")?.textContent);
    await page.evaluate(() => (document.querySelectorAll<HTMLInputElement>("input[name=variant]")[1])!.click());
    const p2 = await page.evaluate(() => document.querySelector("[aria-live=polite]")?.textContent);
    check("انتخاب تنوع قیمت/وضعیت را عوض می‌کند", p1 !== p2 && !!p2?.includes("تنها"), `${p1} → ${p2}`);
    await page.click(".thumb:nth-child(2)");
    const alt = await page.evaluate(() => document.querySelector(".gallery-main img")?.getAttribute("alt"));
    check("بندانگشتی تصویر اصلی (و alt) را عوض می‌کند", alt === "نمای جانبی", String(alt));

    // ۶) تصاویر: ابعاد و alt و lazy (DSN-10)
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    const imgs = await page.evaluate(() => [...document.querySelectorAll("img")].map((i) => ({ w: i.getAttribute("width"), h: i.getAttribute("height"), alt: i.hasAttribute("alt"), lazy: i.loading })));
    check("همهٔ تصاویر width/height/alt دارند", imgs.every((i) => i.w && i.h && i.alt));
    check("تصاویر پایین صفحه lazy هستند", imgs.slice(2).every((i) => i.lazy === "lazy") && imgs.length > 2);

    // ۷) حالت‌های خالی/خطا/۴۰۴/بارگذاری (DSN-09)
    await page.goto(BASE + "/c/sofa?city=" + encodeURIComponent("شیراز"), { waitUntil: "networkidle0" });
    check("حالت خالی با اقدام اصلاحی", await page.evaluate(() => !!document.querySelector(".state") && !!document.querySelector(".state a")));
    await page.goto(BASE + "/c/sofa?fail=1", { waitUntil: "networkidle0" });
    const err = await page.evaluate(() => ({ t: document.querySelector("[role=alert]")?.textContent ?? "", b: !!document.querySelector("[role=alert] button") }));
    check("حالت خطا: علت + اقدام + تلاش دوباره", err.t.includes("احتمالاً") && err.t.includes("دوباره") && err.b, err.t.slice(0, 60));
    const nf = await page.goto(BASE + "/nope"); check("۴۰۴ با صفحهٔ راهنما و کد ۴۰۴", nf?.status() === 404 && (await page.content()).includes("صفحه پیدا نشد"));
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    await page.evaluate(() => { (window as any).next.router.push("/c/sofa?slow=1"); });
    let sawSk = false; for (let i = 0; i < 12 && !sawSk; i++) { await new Promise((r) => setTimeout(r, 100)); sawSk = await page.evaluate(() => !!document.querySelector("[aria-busy=true]")); }
    check("حالت بارگذاری (اسکلت) دیده می‌شود", sawSk);

    // ۸) فرم: حفظ مقادیر و خطا (DSN-09)
    await page.setViewport({ width: 390, height: 800 }); await page.goto(BASE + "/panel/products/new", { waitUntil: "networkidle0" });
    await page.type("#title", "ab"); await page.type("#price", "abc"); await page.type("#note", "یادداشت من");
    await page.click("button[type=submit]"); await page.waitForSelector("[role=alert]");
    const f = await page.evaluate(() => ({ title: (document.querySelector("#title") as HTMLInputElement).value, note: (document.querySelector("#note") as HTMLTextAreaElement).value, inv: document.querySelector("#title")?.getAttribute("aria-invalid"), err: document.querySelector("#price-e")?.textContent }));
    check("فرم: مقادیر پس از خطا حفظ می‌شوند", f.title === "ab" && f.note === "یادداشت من", JSON.stringify(f));
    check("فرم: aria-invalid و پیام خطای مرتبط", f.inv === "true" && !!f.err);

    // ۸.۵) قالب یکسان کارت در همهٔ صفحات (DSN-02) و جهت متن لاتین/عدد (DSN-07)
    const sigs: string[] = [];
    for (const r of ["/", "/c/sofa", "/search?q=%D9%85%DB%8C%D8%B2"]) {
      await page.goto(BASE + r, { waitUntil: "networkidle0" });
      sigs.push(await page.evaluate(() => { const c = document.querySelector(".card")!; return [...c.querySelectorAll(".card-media img, .card-title, .card-meta, .price")].map((e) => e.className || e.tagName).join(">"); }));
    }
    check("ترتیب اجزای کارت (تصویر←عنوان←فروشنده←قیمت←تحویل) در همهٔ صفحات یکسان است", new Set(sigs).size === 1 && sigs[0]!.split(">").length === 5, sigs.join(" | "));
    await page.goto(BASE + "/p/sample-sofa-1", { waitUntil: "networkidle0" });
    const bidi = await page.evaluate(() => [...document.querySelectorAll("bdi.ltr")].map((e) => ({ t: e.textContent, d: getComputedStyle(e).direction, u: getComputedStyle(e).unicodeBidi })));
    check("SKU و تلفن لاتین: direction=ltr و isolate", bidi.length >= 2 && bidi.every((b) => b.d === "ltr" && b.u === "isolate"), JSON.stringify(bidi));
    check("قیمت داخل bdi جداسازی‌شده است", await page.evaluate(() => [...document.querySelectorAll(".price bdi")].every((e) => getComputedStyle(e).unicodeBidi === "isolate")));

    // ۹) فوکوس قابل‌مشاهده روی کارت (تک توقف)
    await page.goto(BASE + "/c/sofa", { waitUntil: "networkidle0" });
    await page.keyboard.press("Tab"); const first = await page.evaluate(() => document.activeElement?.textContent);
    check("لینک «رفتن به محتوا» اولین توقف Tab است", !!first?.includes("رفتن به محتوای اصلی"));
  } finally { await browser.close(); srv.kill(); }

  // ۱۰) بررسی ایستا: رنگ خام خارج از tokens.css نیست (DSN-01)
  const files: string[] = []; const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
  walk("src");
  const offenders = files.filter((f) => /\.(css|tsx)$/.test(f) && !f.endsWith("tokens.css") && /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(readFileSync(f, "utf8")));
  check("هیچ رنگ خامی خارج از tokens.css نیست", offenders.length === 0, offenders.join(","));

  const fail = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fail.length}/${results.length} بررسی موفق`);
  fail.forEach((f) => console.log("  ✗", f.name, f.detail));
  process.exit(fail.length ? 1 : 0);
})();
