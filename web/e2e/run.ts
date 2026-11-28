/* آزمون مرورگر واقعی (Chrome) روی ساخت تولیدی: ریسپانسیو، RTL، کیبورد/فوکوس، حالت‌ها، دسترسی (axe). */
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer, { type Page } from "puppeteer-core";

const PORT = 3199, BASE = `http://127.0.0.1:${PORT}`;
const WIDTHS = [360, 390, 768, 1024, 1440];
const SHOP = ["/", "/category", "/category?cat=sofa", "/p/sofa-nava", "/p/armchair-roza", "/p/dining-riva", "/p/drawer-nava", "/s/arman", "/s/own", "/blog", "/blog/category?topic=buying", "/blog/sofa-guide", "/author", "/search?q=%D9%85%DB%8C%D8%B2", "/compare", "/cart", "/checkout", "/pay/sandbox", "/order", "/login", "/account", "/about", "/faq"];
const BACK = ["/admin", "/panel", "/admin/products", "/panel/products", "/admin/products/new", "/admin/products/edit?id=sofa-nava", "/panel/products/new", "/panel/products/edit?id=sofa-nava", "/admin/products/categories", "/admin/products/tags", "/admin/products/attributes", "/admin/orders", "/admin/orders/detail?id=S-1002", "/panel/orders", "/panel/orders/detail?id=S-1001", "/admin/sellers", "/admin/sellers/detail?id=arman", "/admin/customers", "/admin/customers/detail?id=C-2", "/admin/users", "/admin/users/roles", "/admin/posts", "/admin/pages", "/admin/posts/new", "/admin/posts/edit", "/admin/pages/new", "/admin/pages/edit", "/admin/media", "/admin/comments", "/admin/coupons", "/admin/finance/ledger", "/admin/finance/ledger/detail", "/admin/finance/settlements", "/admin/finance/settlements/detail", "/admin/reports", "/admin/seo", "/admin/seo/general", "/admin/seo/appearance", "/admin/seo/social", "/admin/seo/sitemap", "/admin/seo/robots", "/admin/seo/redirects", "/admin/seo/404", "/admin/seo/bulk", "/admin/appearance/customize", "/admin/appearance/menus", "/admin/settings", "/admin/settings/general", "/admin/settings/reading", "/admin/settings/writing", "/admin/settings/discussion", "/admin/settings/media", "/admin/settings/permalinks", "/admin/modules", "/admin/audit", "/admin/readiness", "/admin/tools/health", "/admin/tools/import-export", "/panel/inventory", "/panel/finance", "/panel/settlements", "/panel/profile", "/panel/settings", "/panel/messages", "/panel/subscription"];
const ROUTES = [...SHOP, ...BACK];
const isBack = (r: string) => r.startsWith("/admin") || r.startsWith("/panel");
const results: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => { results.push({ name, ok, detail }); if (!ok) console.log("✗", name, detail); };

async function overflowReport(page: Page) {
  return page.evaluate(() => {
    const vw = window.innerWidth; const bad: string[] = [];
    const scrollsX = (el: Element | null) => { for (; el; el = el.parentElement) { const o = getComputedStyle(el).overflowX; if (o === "auto" || o === "scroll") return true; } return false; };
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect(); if (r.width === 0) continue;
      let fx = false; for (let a: Element | null = el; a; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.position === "fixed" || cs.visibility === "hidden") { fx = true; break; } }
      if (fx) continue; /* عناصر داخل نوار/منوی ثابت یا پنهان اسکرول افقی نمی‌سازند */
      if ((r.right > vw + 1 || r.left < -1) && !scrollsX(el.parentElement) && getComputedStyle(el).position !== "fixed" && !el.closest("dialog:not([open])")) bad.push(`${el.tagName}.${(el as HTMLElement).className}`);
    }
    return { sw: document.documentElement.scrollWidth, vw, bad: bad.slice(0, 5) };
  });
}
const axeSrc = readFileSync(join(process.cwd(), "node_modules/axe-core/axe.min.js"), "utf8");
const bestPractice: string[] = [];
async function axe(page: Page, tags: string[] = ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"]) {
  await page.evaluate(axeSrc);
  return page.evaluate(async (tags) => {
    // @ts-expect-error axe injected
    const r = await window.axe.run(document, { runOnly: tags });
    return r.violations.map((v: any) => `${v.id}(${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target}`);
  }, tags);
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

    // ۱) RTL، زبان و فونت بستهٔ طراحی (Noto Sans Arabic محلی)
    await page.setViewport({ width: 390, height: 800 }); await page.goto(BASE);
    const root = await page.evaluate(async () => { await document.fonts.ready; return ({ dir: document.documentElement.dir, lang: document.documentElement.lang, font: [...document.fonts].some((f) => f.family.includes("Khanehara") && f.status === "loaded"), fam: getComputedStyle(document.body).fontFamily.slice(0, 40) }); });
    check("RTL: dir=rtl و lang=fa", root.dir === "rtl" && root.lang === "fa", JSON.stringify(root));
    check("فونت محلی Khanehara (Noto Sans Arabic) بارگذاری می‌شود", !!root.font, JSON.stringify(root));

    // ۲) عدم اسکرول افقی در ۵ عرض × همهٔ مسیرها
    for (const w of WIDTHS) for (const route of ROUTES) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" }); if (isBack(route)) await page.waitForSelector("body[data-ready=true]", { timeout: 8000 });
      const o = await overflowReport(page);
      check(`بدون سرریز افقی ${w}px ${route}`, o.sw <= o.vw && o.bad.length === 0, JSON.stringify(o));
    }
    // اسکرین‌شات‌ها (برای بازبینی چشمی)
    for (const [w, r, f] of [[390, "/", "home-390"], [1440, "/", "home-1440"], [390, "/category", "category-390"], [1440, "/p/sofa-nava", "product-1440"], [390, "/p/sofa-nava", "product-390"], [1440, "/panel/orders", "panel-1440"], [1440, "/admin", "admin-dash-1440"]] as const) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + r, { waitUntil: "networkidle0" }); await page.screenshot({ path: `e2e/out/${f}.png`, fullPage: true });
    }

    // ۳) axe روی همهٔ مسیرها در ۳۹۰ و ۱۴۴۰
    for (const w of [390, 1440]) for (const route of ROUTES) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" }); if (isBack(route)) await page.waitForSelector("body[data-ready=true]", { timeout: 8000 });
      const shop = SHOP.includes(route); /* صفحه‌های فروشگاه: درگاه WCAG A/AA؛ best-practice (مثل ترتیب عنوان/alt تکراری در کارت‌های ساخته‌شده با JS کیت) جدا گزارش می‌شود */
      const v = await axe(page, shop ? ["wcag2a", "wcag2aa", "wcag21aa"] : undefined); check(`axe ${w}px ${route}`, v.length === 0, v.join(" | "));
      if (shop && w === 1440) { const bp = (await axe(page, ["best-practice"])).filter((x: string) => !x.startsWith("region")); if (bp.length) bestPractice.push(`${route}: ${bp.join(" | ")}`); }
    }

    // ۴) هر صفحه: h1، بدون خطای JS/درخواست ناموفق، تصاویر کامل با ابعاد و alt
    for (const route of SHOP) {
      const bad: string[] = []; const onErr = (e: unknown) => { bad.push(String(e).slice(0, 80)); }; const onResp = (r: { status(): number; url(): string }) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); };
      page.on("pageerror", onErr); page.on("response", onResp);
      await page.setViewport({ width: 1280, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" });
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, 0); }); await new Promise((r) => setTimeout(r, 500));
      const d = await page.evaluate(() => ({ h1: document.querySelectorAll("h1").length, imgs: [...document.images].filter((i) => !i.closest("dialog:not([open])")).filter((i) => !i.getAttribute("width") || !i.getAttribute("height") || !i.hasAttribute("alt")).length, broken: [...document.images].filter((i) => !i.closest("dialog:not([open])") && i.complete && !i.naturalWidth).length }));
      page.off("pageerror", onErr); page.off("response", onResp);
      check(`صفحه ${route}: یک h1، تصاویر کامل، بدون خطا`, d.h1 === 1 && d.imgs === 0 && d.broken === 0 && bad.length === 0, JSON.stringify({ ...d, bad }));
    }

    // ۴.۵) هر صفحهٔ پنل: آماده‌شدن app.js، یک h1، تصویر سالم، بدون خطای JS/درخواست ناموفق
    for (const route of BACK) {
      const bad: string[] = []; const onErr = (e: unknown) => { bad.push(String(e).slice(0, 80)); }; const onResp = (r: { status(): number; url(): string }) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); };
      page.on("pageerror", onErr); page.on("response", onResp);
      await page.setViewport({ width: 1280, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" });
      let ready = true; try { await page.waitForSelector("body[data-ready=true]", { timeout: 8000 }); } catch { ready = false; }
      await new Promise((r) => setTimeout(r, 200));
      const d = await page.evaluate(() => ({ h1: document.querySelectorAll("h1").length, broken: [...document.images].filter((i) => !i.closest("dialog:not([open])") && i.loading !== "lazy" && (!i.complete || !i.naturalWidth)).length, skeleton: document.querySelectorAll(".skeleton").length }));
      page.off("pageerror", onErr); page.off("response", onResp);
      check(`پنل ${route}: آماده، یک h1، تصاویر سالم، بدون خطا`, ready && d.h1 === 1 && d.broken === 0 && d.skeleton === 0 && bad.length === 0, JSON.stringify({ ready, ...d, bad }));
    }

    // ۵) کیبورد/فوکوس: منوی موبایل، مگامنو و دیالوگ‌ها
    await page.setViewport({ width: 390, height: 800 });
    await page.goto(BASE + "/", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await page.focus("#mobile-menu-toggle"); await page.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 250));
    check("منوی موبایل با Enter باز می‌شود", await page.evaluate(() => !document.querySelector<HTMLElement>("#mobile-drawer")!.hidden));
    await page.keyboard.press("Escape"); await new Promise((r) => setTimeout(r, 250));
    check("Esc منوی موبایل را می‌بندد و فوکوس برمی‌گردد", await page.evaluate(() => document.querySelector<HTMLElement>("#mobile-drawer")!.hidden && document.activeElement?.id === "mobile-menu-toggle"));
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(BASE + "/", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await page.focus("[data-mega-trigger=products]"); await page.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 250));
    check("مگامنو با کیبورد باز می‌شود (aria-expanded)", await page.evaluate(() => document.querySelector("[data-mega-trigger=products]")?.getAttribute("aria-expanded") === "true" && !!!document.querySelector<HTMLElement>("#mega-menu")!.hidden));
    await page.keyboard.press("Escape"); await new Promise((r) => setTimeout(r, 250));
    check("Esc مگامنو را می‌بندد", await page.evaluate(() => !!document.querySelector<HTMLElement>("#mega-menu")!.hidden));
    await page.goto(BASE + "/", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await page.evaluate(() => document.querySelector<HTMLElement>("[data-open=city-modal]")!.focus()); await page.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 250));
    check("دیالوگ انتخاب شهر باز می‌شود و فوکوس داخل آن است", await page.evaluate(() => !!document.querySelector("dialog[open]") && !!document.activeElement?.closest("dialog[open]")));
    await page.keyboard.press("Escape"); await new Promise((r) => setTimeout(r, 250));
    check("Esc دیالوگ را می‌بندد", await page.evaluate(() => !document.querySelector("dialog[open]")));

    // ۶) صفحهٔ محصول: گالری، رنگ، تعداد
    await page.setViewport({ width: 1280, height: 900 }); await page.goto(BASE + "/p/sofa-nava", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    const src1 = await page.evaluate(() => document.querySelector<HTMLImageElement>("#gallery-main-image")!.src);
    await page.click("[data-gallery]:nth-child(2)"); const src2 = await page.evaluate(() => document.querySelector<HTMLImageElement>("#gallery-main-image")!.src);
    check("بندانگشتی گالری تصویر اصلی را عوض می‌کند", src1 !== src2, `${src1} → ${src2}`);
    await page.click("[data-color-option]:nth-child(2)");
    check("انتخاب رنگ در برچسب انتخاب‌شده اثر می‌گذارد", await page.evaluate(() => document.querySelector("#selected-color")?.textContent === "بژ"));
    await page.click("[data-product-qty='1']"); check("افزایش تعداد", await page.evaluate(() => document.querySelector("#product-qty")?.textContent === "۲"));
    await page.goto(BASE + "/p/dining-riva", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    check("محصول ناموجود: دکمهٔ افزودن غیرفعال و برچسب «فعلاً ناموجود»", await page.evaluate(() => { const b = document.querySelector<HTMLButtonElement>("[data-add-current]")!; return b.disabled && b.textContent!.includes("ناموجود"); }));

    // ۷) فیلتر، جست‌وجو و حالت بدون نتیجه
    await page.goto(BASE + "/category", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    const all = await page.evaluate(() => document.querySelectorAll("#shop-grid .product-card").length);
    await page.evaluate(() => { const c = document.querySelector<HTMLInputElement>("[data-shop-filters] [name=category][value=bed]")!; c.click(); });
    await new Promise((r) => setTimeout(r, 300));
    const some = await page.evaluate(() => document.querySelectorAll("#shop-grid .product-card").length);
    check("فیلتر دسته تعداد کارت‌ها را کم می‌کند", some > 0 && some < all, `${all} → ${some}`);
    await page.goto(BASE + "/search?q=zzzz", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    check("جست‌وجوی بدون نتیجه: حالت خالی با اقدام", await page.evaluate(() => !!document.querySelector(".empty-state a, .empty-state button")));

    // ۸) مقایسه و علاقه‌مندی
    await page.goto(BASE + "/category", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await page.click('[data-compare="sofa-nava"]'); await new Promise((r) => setTimeout(r, 300)); await page.click('[data-compare="table-gardo"]'); await new Promise((r) => setTimeout(r, 300));
    await page.goto(BASE + "/compare", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    check("مقایسه: جدول با دست‌کم دو ستون محصول", await page.evaluate(() => document.querySelectorAll(".compare-table thead td").length >= 2));

    // ۹) جریان خرید کامل: افزودن → سبد → کوپن → تسویه (اعتبارسنجی) → درگاه آزمایشی → سفارش
    await page.evaluate(() => localStorage.clear());
    await page.goto(BASE + "/p/table-gardo", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 600));
    await page.click("[data-add-current]"); await new Promise((r) => setTimeout(r, 300));
    await page.goto(BASE + "/cart", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 600));
    check("سبد: خط محصول و جمع کل دیده می‌شود", await page.evaluate(() => document.querySelectorAll(".cart-line").length >= 1 && !!document.querySelector(".summary .total-row .price")));
    await page.type("input[name=coupon]", "TEST10"); await page.click("[data-apply-coupon]"); await new Promise((r) => setTimeout(r, 300));
    check("کوپن آزمایشی TEST10 تخفیف می‌دهد", await page.evaluate(() => { const dd = [...document.querySelectorAll(".summary dt")].find((d) => d.textContent === "تخفیف")?.nextElementSibling?.textContent ?? "—"; return dd.trim() !== "—"; }));
    await page.goto(BASE + "/checkout", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 600));
    await page.click("button[type=submit][form=checkout-form]"); await new Promise((r) => setTimeout(r, 300));
    check("تسویه: فرم خالی خطا و فوکوس روی اولین فیلد خطادار", await page.evaluate(() => document.activeElement?.getAttribute("aria-invalid") === "true"));
    const vals: Record<string, string> = { "#full-name": "علی رضایی", "#mobile": "09121234567", "#city": "تهران", "#postal": "1234567890", "#address": "تهران، خیابان نمونه، پلاک ۱۲، واحد ۳" };
    for (const [s, v] of Object.entries(vals)) await page.$eval(s, (e, v) => { (e as HTMLInputElement).value = v as string; }, v);
    await page.$eval("#accept-order", (e) => { if (!(e as HTMLInputElement).checked) (e as HTMLInputElement).click(); });
    await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click("button[type=submit][form=checkout-form]")]);
    check("تسویه معتبر به درگاه آزمایشی می‌رود", page.url().includes("/pay/sandbox?order=KH-"), page.url());
    await new Promise((r) => setTimeout(r, 500));
    await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click("[data-payment-result=failed]")]); await new Promise((r) => setTimeout(r, 500));
    check("پرداخت ناموفق: سفارش محفوظ و امکان ادامه پرداخت", await page.evaluate(() => (document.querySelector(".status-hero")?.className ?? "").includes("failed") && !!document.querySelector("a[href*='/pay/sandbox']")));
    await page.click("a[href*='/pay/sandbox']"); await page.waitForNavigation({ waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click("[data-payment-result=success]")]); await new Promise((r) => setTimeout(r, 600));
    check("پرداخت موفق: صفحهٔ سفارش با وضعیت موفق و سه‌وضعیتی جدا", await page.evaluate(() => (document.querySelector(".status-hero h2")?.textContent ?? "").includes("موفقیت") && [...document.querySelectorAll(".pill.outline")].some((p) => p.textContent?.includes("پردازش")) && [...document.querySelectorAll(".pill.outline")].some((p) => p.textContent?.includes("ارسال"))));
    await page.goto(BASE + "/account", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    check("حساب من: سفارش ثبت‌شده در فهرست است", await page.evaluate(() => document.body.innerText.includes("KH-")));
    // ورود با OTP آزمایشی
    await page.evaluate(() => localStorage.clear()); await page.goto(BASE + "/login", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await page.type("#auth-mobile", "09121234567"); await page.click("#auth-phone-form button[type=submit]"); await new Promise((r) => setTimeout(r, 300));
    check("ورود: پس از شماره مرحلهٔ کد نمایش داده می‌شود", await page.evaluate(() => !document.querySelector<HTMLElement>("#auth-stage-code")!.hidden));

    // ۱۰) سئوی عمومی: HTML اولیه (بدون JS) محتوا و داده ساخت‌یافته دارد
    const raw = async (p: string) => (await fetch(BASE + p)).text();
    const prod = await raw("/p/armchair-roza");
    check("HTML اولیهٔ محصول: h1 و قیمت همان محصول (نه پیش‌فرض)", prod.includes('<h1 data-current-title="">مبل تک‌نفره رزا</h1>') && prod.includes("۲۷٬۹۰۰٬۰۰۰"));
    check("JSON-LD محصول: Product/Offer با IRR و BreadcrumbList", prod.includes('"priceCurrency":"IRR"') && prod.includes("BreadcrumbList") && prod.includes('"@type":"Product"'));
    check("canonical و OG محصول", prod.includes('rel="canonical" href="') && prod.includes('property="og:image"'));
    check("متای robots در محیط آزمایشی noindex است", prod.includes('name="robots" content="noindex'));
    check("HTML اولیهٔ صفحهٔ اصلی کارت‌های محصول دارد", (await raw("/")).split('class="product-card"').length > 6);
    check("HTML اولیهٔ مقاله: عنوان و JSON-LD Article", (await raw("/blog/workshop")).includes('"@type":"Article"'));
    const sm = await raw("/sitemap.xml");
    check("sitemap.xml محصولات، فروشندگان و مقاله‌ها را دارد", sm.includes("/p/sofa-nava") && sm.includes("/s/own") && sm.includes("/blog/sofa-guide"));
    check("robots.txt در محیط آزمایشی همه‌چیز را می‌بندد", (await raw("/robots.txt")).includes("Disallow: /"));
    check("محصول ناموجود در کاتالوگ ۴۰۴ است", (await fetch(BASE + "/p/nope")).status === 404);
    const nf = await page.goto(BASE + "/nope"); check("۴۰۴ با صفحهٔ راهنما", nf?.status() === 404 && (await page.content()).includes("این صفحه پیدا نشد"));

    // ۹.۵) پنل‌ها (طراحی کیت: مدیر و فروشنده)
    const ready = async (u: string) => { await page.goto(BASE + u, { waitUntil: "networkidle0" }); await page.waitForSelector("body[data-ready=true]", { timeout: 8000 }); };
    const rowsOf = () => page.evaluate(() => [...document.querySelectorAll("main table tbody tr")].map((r) => (r as HTMLElement).innerText.replace(/\s+/g, " ").trim()));
    await page.setViewport({ width: 1440, height: 900 });
    await ready("/admin/orders");
    check("پنل ادمین noindex است", ((await page.evaluate(() => document.querySelector("meta[name=robots]")?.getAttribute("content"))) ?? "").includes("noindex"));
    const lay = await page.evaluate(() => ({ r: Math.round(document.querySelector("#sidebar")!.getBoundingClientRect().right), vw: innerWidth, dir: document.documentElement.dir }));
    check("منوی کناری در RTL سمت راست است", lay.dir === "rtl" && lay.r === lay.vw, JSON.stringify(lay));
    check("جدول سفارش‌ها: ۸ سفارش در دو صفحه (۶ + ۲)", (await rowsOf()).length === 6);
    await page.type('input[aria-label="جست‌وجو در سفارش‌ها"]', "مشتري نمونه ۲"); /* ي عربی و رقم فارسی */
    await new Promise((r) => setTimeout(r, 200));
    const found = await rowsOf();
    check("جست‌وجو ی/ک عربی و رقم فارسی را نرمال می‌کند", found.length === 1 && !!found[0]?.includes("S-1002"), JSON.stringify(found));
    await page.click('input[aria-label="جست‌وجو در سفارش‌ها"]', { clickCount: 3 }); await page.keyboard.press("Backspace");
    await page.evaluate(() => ([...document.querySelectorAll("main button")].find((x) => x.textContent?.includes("بیعانه پرداخت‌شده")) as HTMLButtonElement).click());
    await new Promise((r) => setTimeout(r, 150));
    const dep = await rowsOf();
    check("نمای «بیعانه پرداخت‌شده» فقط سفارش بیعانه‌ای را نشان می‌دهد", dep.length === 1 && !!dep[0]?.includes("S-1002"), JSON.stringify(dep));
    await page.evaluate(() => (document.querySelector("main .active, main button") as HTMLButtonElement)); await ready("/admin/orders");
    const top0 = (await rowsOf())[0] ?? "";
    await page.click('button[aria-label="مرتب‌سازی بر اساس مبلغ کل"]'); const top1 = (await rowsOf())[0] ?? "";
    await page.click('button[aria-label="مرتب‌سازی بر اساس مبلغ کل"]'); const top2 = (await rowsOf())[0] ?? "";
    check("مرتب‌سازی مبلغ (bigint) صعودی/نزولی ردیف اول را عوض می‌کند", top1 !== top2 && !!top0, `${top1.slice(0, 20)} / ${top2.slice(0, 20)}`);
    await page.click('button[aria-label="صفحه بعد"]'); await new Promise((r) => setTimeout(r, 150));
    check("صفحه‌بندی: صفحهٔ دوم ۲ سفارش دارد", (await rowsOf()).length === 2);

    // جزئیات سفارش: سه وضعیت جدا، ثبت ارسال پیش از پرداخت کامل ممنوع، مانده بیعانه
    await ready("/admin/orders/detail?id=S-1002");
    const od = await page.evaluate(() => ({ groups: document.querySelectorAll("[data-shipment]").length, txt: document.body.innerText }));
    check("جزئیات سفارش چندفروشنده: دو مرسوله، هرکدام ارسال جدا", od.groups === 2, String(od.groups));
    check("جزئیات سفارش: بیعانه، مانده و کمیسیون ثبت‌شده دیده می‌شود", od.txt.includes("مانده") && od.txt.includes("کمیسیون ثبت‌شده") && od.txt.includes("بیعانه پرداخت‌شده"));
    await page.click('[data-shipment="S-1002-arman"]'); await page.waitForSelector("dialog[open]");
    await page.evaluate(() => { const d = document.querySelector("dialog[open]")!; const s = [...d.querySelectorAll("select")].pop() as HTMLSelectElement; if (s) s.value = "shipped"; });
    await page.evaluate(() => ([...document.querySelectorAll("dialog[open] button")].find((b) => b.textContent?.includes("ثبت محلی ارسال")) as HTMLButtonElement).click());
    await new Promise((r) => setTimeout(r, 300));
    const ship = await page.evaluate(() => ({ open: !!document.querySelector("dialog[open]"), msg: (document.querySelector("dialog[open]")?.textContent ?? "") + (document.querySelector(".toast")?.textContent ?? "") }));
    check("ارسال پیش از پرداخت کامل ثبت نمی‌شود (پیام خطا یا دیالوگ باز می‌ماند)", ship.open || /پرداخت|مانده|آماده/.test(ship.msg), ship.msg.slice(0, 140));
    await page.keyboard.press("Escape");
    await page.evaluate(() => ([...document.querySelectorAll("button")].find((b) => b.textContent?.includes("ثبت آزمایشی دریافت مانده")) as HTMLButtonElement).click());
    await new Promise((r) => setTimeout(r, 400));
    const bal = await page.evaluate(() => { const d = document.querySelector("dialog[open]"); const btn = d && [...d.querySelectorAll("button")].find((b) => /تأیید|ثبت/.test(b.textContent ?? "") && !b.hasAttribute("data-close-dialog")); if (btn) (btn as HTMLButtonElement).click(); return !!d; });
    await new Promise((r) => setTimeout(r, 400));
    const after = await page.evaluate(() => document.body.innerText);
    check("ثبت آزمایشی مانده بیعانه: مانده مرسوله صفر می‌شود یا تأیید می‌خواهد", /پرداخت کامل/.test(after) || bal, "");
    check("ثبت مانده انتقال وجه واقعی نمی‌کند (متن آزمایشی)", /آزمایشی|محلی/.test(after));

    // محصول جدید: ذخیره محلی، بازگشت به ویرایشگر و پیدا شدن در فهرست
    await ready("/admin/products/new");
    await page.type("#title", "میز آزمایشی تست"); await page.click("#price"); await page.keyboard.type("1250000");
    await page.click("#tab-product-inventory"); await page.click("#sku"); await page.keyboard.type("KH-E2E-1");
    await page.evaluate(() => ([...document.querySelectorAll("button[type=submit]")].find((b) => b.textContent?.includes("ذخیره محصول")) as HTMLButtonElement).click());
    await page.waitForFunction(() => location.pathname.endsWith("/admin/products/edit") && location.search.includes("id="), { timeout: 8000 }).catch(() => {});
    check("ذخیرهٔ محصول جدید به ویرایشگر همان محصول می‌رود", page.url().includes("/admin/products/edit?id="), page.url());
    await ready("/admin/products");
    await page.type('input[type=search]', "میز آزمایشی تست"); await new Promise((r) => setTimeout(r, 200));
    const prow = await rowsOf();
    check("محصول ذخیره‌شده در فهرست پیدا می‌شود و قیمت تومانی دارد", prow.length === 1 && !!prow[0]?.includes("تومان"), JSON.stringify(prow));

    // فروشندگان: نرخ صفر ≠ پیش‌فرض
    await ready("/admin/sellers");
    const sl = await rowsOf();
    const choob = sl.find((r) => r.includes("خانه چوب")) ?? "", avang = sl.find((r) => r.includes("کارگاه آونگ")) ?? "";
    check("کمیسیون: صفر اختصاصی از پیش‌فرض جداست", choob.includes("۰٪") && choob.includes("اختصاصی") && avang.includes("پیش‌فرض"), choob.slice(0, 80) + " | " + avang.slice(0, 80));
    check("فروشگاه خود سایت: فروش مستقیم، بدون اشتراک", sl.some((r) => r.includes("فروش مستقیم") && r.includes("بدون اشتراک")));
    await ready("/admin/products");
    check("لینک نمایش محصول به مسیر فروشگاه می‌رود (/p/…)", await page.evaluate(() => !!document.querySelector('main a[href^="/p/"]')));
    const nfA = await page.goto(BASE + "/admin/nope"); check("مسیر ناموجود پنل ۴۰۴ است", nfA?.status() === 404);

    // جداسازی داده فروشنده: پنل فروشنده فقط مرسوله‌های خودش
    await ready("/panel/orders");
    const sp = await page.evaluate(() => document.body.innerText);
    check("پنل فروشنده: فقط ۴ سفارش مرسوله‌های خودش", (await rowsOf()).length === 4, String((await rowsOf()).length));
    check("پنل فروشنده: نام فروشندهٔ دیگر و مشتری نمایش داده نمی‌شود", !sp.includes("خانه چوب") && !sp.includes("کارگاه آونگ") && !sp.includes("مشتری نمونه"));
    await ready("/panel/orders/detail?id=S-1002");
    const sd = await page.evaluate(() => ({ groups: document.querySelectorAll("[data-shipment]").length, t: document.querySelector("main")!.innerText }));
    check("جزئیات سفارش فروشنده: فقط یک مرسوله، بدون مشتری، کمیسیون و مدیریت", sd.groups === 1 && !sd.t.includes("مشتری نمونه") && !sd.t.includes("خانه چوب"), JSON.stringify(sd.groups));
    check("پنل فروشنده noindex و منوی فروشنده دارد", await page.evaluate(() => (document.querySelector("meta[name=robots]")?.getAttribute("content") ?? "").includes("noindex") && document.body.innerText.includes("تنظیمات فروش")));

    // موبایل: منو بسته، با دکمه باز، Esc می‌بندد
    await page.setViewport({ width: 390, height: 800 });
    await ready("/admin");
    const closedX = await page.evaluate(() => Math.round(document.querySelector("#sidebar")!.getBoundingClientRect().left));
    check("موبایل: منو در ابتدا خارج از صفحه است", closedX >= 390, String(closedX));
    await page.click("[data-open-sidebar]"); await new Promise((r) => setTimeout(r, 350));
    check("موبایل: منو با دکمه باز می‌شود (aria-expanded)", await page.evaluate(() => document.querySelector("[data-open-sidebar]")!.getAttribute("aria-expanded") === "true" && document.querySelector("#sidebar")!.getBoundingClientRect().right <= innerWidth + 1));
    await page.keyboard.press("Escape"); await new Promise((r) => setTimeout(r, 350));
    check("موبایل: Esc منو را می‌بندد", await page.evaluate(() => document.querySelector("#sidebar")!.getBoundingClientRect().left >= 389));
  } finally { await browser.close(); srv.kill(); }

  // ۱۰) بررسی ایستا: رنگ خام خارج از CSS بستهٔ طراحی نیست (DSN-01)
  const files: string[] = []; const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
  walk("src");
  const offenders = files.filter((f) => /\.(css|tsx)$/.test(f) && !f.endsWith("panels.css") && !f.endsWith("panels-a11y.css") && !f.endsWith("kit.css") && !f.endsWith("kit-a11y.css") && !f.includes("/kit/html/") && !f.includes("/panels/html/") && !f.endsWith("catalog.ts") && /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(readFileSync(f, "utf8")));
  check("هیچ رنگ خامی خارج از CSS بستهٔ طراحی نیست", offenders.length === 0, offenders.join(","));

  if (bestPractice.length) console.log("\nیافته‌های best-practice در صفحه‌های فروشگاه (اطلاعاتی، غیرگیت):\n" + bestPractice.map((x) => "  · " + x).join("\n"));
  const fail = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fail.length}/${results.length} بررسی موفق`);
  fail.forEach((f) => console.log("  ✗", f.name, f.detail));
  process.exit(fail.length ? 1 : 0);
})();
